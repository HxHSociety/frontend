import { Canvas } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { OrbitControls, useGLTF, Environment, GizmoHelper, GizmoViewport, Html } from '@react-three/drei'
import { Suspense, useEffect, useRef, useMemo } from 'react'
import * as THREE from 'three'
import {
  useSimStore,
  RISK_COLORS_HEX,
  RISK_COLORS,
  type JointResult,
  type FatigueData,
} from '../stores/simStore'

// ─── PCB model ────────────────────────────────────────────────────────────────
// Fix 1: traverse loaded scene and force DoubleSide on every material so no
//         face is ever clipped/invisible from inside the bounding volume.

function PcbModel() {
  const { scene } = useGLTF('/model.glb')

  useEffect(() => {
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mats: THREE.Material[] = Array.isArray(obj.material)
          ? obj.material
          : [obj.material]
        mats.forEach((m) => {
          m.side = THREE.DoubleSide
          m.depthWrite = true
          m.needsUpdate = true
        })
      }
    })
  }, [scene])

  return <primitive object={scene} />
}

function LoadingFallback() {
  return (
    <mesh>
      <boxGeometry args={[2, 2, 2]} />
      <meshStandardMaterial color="#334155" wireframe />
    </mesh>
  )
}

// ─── Solder joint instanced spheres ──────────────────────────────────────────

function SolderJoints({ joints }: { joints: JointResult[] }) {
  const meshRef = useRef<THREE.InstancedMesh>(null)
  const { selectedJoint, setSelectedJoint, colorMode } = useSimStore()

  // Compute thermal range for colour mapping when in thermal mode
  const { tMin, tMax } = useMemo(() => {
    if (joints.length === 0) return { tMin: 0, tMax: 1 }
    const vals = joints.map((j) => j.delta_T_c)
    return { tMin: Math.min(...vals), tMax: Math.max(...vals) }
  }, [joints])

  // Build instanced mesh matrices + colours
  useEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return

    const dummy = new THREE.Object3D()
    const colour = new THREE.Color()

    for (let i = 0; i < joints.length; i++) {
      const j = joints[i]

      // Dim non-selected joints when something is selected
      const isSelected = selectedJoint?.joint_id === j.joint_id
      const scale = isSelected ? 1.8 : selectedJoint ? 0.8 : 1.0

      dummy.position.set(j.x_mm, 1.5, j.y_mm)
      dummy.scale.setScalar(scale)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)

      // Colour
      if (isSelected) {
        colour.setHex(0xffffff) // bright white for selected
      } else if (colorMode === 'risk') {
        colour.setHex(RISK_COLORS_HEX[j.risk])
      } else {
        const t = tMax > tMin ? (j.delta_T_c - tMin) / (tMax - tMin) : 0.5
        colour.setHSL((1 - t) * 0.667, 1, 0.5)
      }
      mesh.setColorAt(i, colour)
    }

    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [joints, colorMode, selectedJoint, tMin, tMax])

  // Click handler
  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    const id = e.instanceId
    if (id === undefined || id >= joints.length) return
    const joint = joints[id]
    setSelectedJoint(
      selectedJoint?.joint_id === joint.joint_id ? null : joint
    )
  }

  if (joints.length === 0) return null

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, joints.length]}
      onClick={handleClick}
    >
      <sphereGeometry args={[1, 12, 12]} />
      <meshStandardMaterial vertexColors toneMapped={false} />
    </instancedMesh>
  )
}

// ─── Arrow marker for selected joint ─────────────────────────────────────────
//
// Layout (all in model-space mm):
//
//   [HTML label] ← top of shaft at  y = BASE_Y + SHAFT_H
//        │
//        │  shaft (thin cylinder)
//        │
//       ▼   arrowhead (cone)   at  y = BASE_Y + HEAD_H
//       ●   sphere (joint)     at  y = BASE_Y = 1.5

const BASE_Y   = 1.5   // sphere centre y  (matches SolderJoints)
const SHAFT_H  = 22    // shaft length  (mm)
const HEAD_H   = 5     // arrowhead height (mm)
const HEAD_R   = 1.8   // arrowhead base radius (mm)
const SHAFT_R  = 0.35  // shaft radius (mm)

function ArrowMarker({ joint }: { joint: JointResult }) {
  const color = RISK_COLORS[joint.risk]
  const threeColor = new THREE.Color(color)

  // Shaft runs from just above the sphere up to (BASE_Y + SHAFT_H)
  const shaftBottom = BASE_Y + HEAD_H               // shaft starts above cone
  const shaftCentre = BASE_Y + HEAD_H + SHAFT_H / 2
  const labelY      = BASE_Y + HEAD_H + SHAFT_H + 2 // a little above shaft top

  // Cone tip points downward: centre at BASE_Y + HEAD_H/2, open end up
  const coneY = BASE_Y + HEAD_H / 2

  return (
    <group position={[joint.x_mm, 0, joint.y_mm]}>
      {/* Arrowhead cone — tip points at sphere */}
      <mesh position={[0, coneY, 0]} rotation={[0, 0, Math.PI]}>
        <coneGeometry args={[HEAD_R, HEAD_H, 16]} />
        <meshStandardMaterial color={threeColor} toneMapped={false} />
      </mesh>

      {/* Shaft cylinder */}
      <mesh position={[0, shaftCentre, 0]}>
        <cylinderGeometry args={[SHAFT_R, SHAFT_R, SHAFT_H, 8]} />
        <meshStandardMaterial color={threeColor} toneMapped={false} />
      </mesh>

      {/* HTML label anchored to top of shaft */}
      <Html position={[0, labelY, 0]} center style={{ pointerEvents: 'none' }}>
        <div
          style={{ borderColor: color + 'aa' }}
          className="bg-[#0d0d1a]/95 border rounded-xl px-3 py-2 backdrop-blur-sm shadow-2xl whitespace-nowrap"
        >
          {/* Life headline */}
          <div className="flex items-baseline gap-1.5 mb-1">
            <span className="text-white font-bold text-base leading-none">
              {joint.Nf_cycles < 1000
                ? joint.Nf_cycles.toFixed(0)
                : `${(joint.Nf_cycles / 1000).toFixed(1)}k`}
            </span>
            <span className="text-white/50 text-[10px]">cycles to failure</span>
          </div>

          {/* Ref + risk badge on same row */}
          <div className="flex items-center gap-2">
            <span className="text-white/80 text-xs font-medium">
              {joint.ref_designator}
              <span className="text-white/40 font-normal"> p{joint.pin_number}</span>
            </span>
            <span
              className="text-[9px] font-bold px-1.5 py-0.5 rounded-full"
              style={{ color, backgroundColor: color + '28', border: `1px solid ${color}66` }}
            >
              {joint.risk.replace('_', ' ')}
            </span>
          </div>

          {/* Secondary metrics */}
          <div className="flex gap-3 mt-1.5 text-[10px] text-white/45">
            <span>ΔT <span className="text-white/70">{joint.delta_T_c.toFixed(1)}°C</span></span>
            <span>B1 <span className="text-white/70">{joint.B1_life.toFixed(0)}</span></span>
            <span>ΔW <span className="text-white/70">{joint.delta_W_mpa.toFixed(3)} MPa</span></span>
          </div>
        </div>
      </Html>
    </group>
  )
}

// ─── Data loader ──────────────────────────────────────────────────────────────

function FatigueLoader() {
  const { setFatigueData, setLoading, setError } = useSimStore()

  useEffect(() => {
    setLoading(true)
    fetch('/solder_fatigue.json')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status} — solder_fatigue.json not found`)
        return r.json() as Promise<FatigueData>
      })
      .then(setFatigueData)
      .catch((e: Error) => setError(e.message))
  }, [setFatigueData, setLoading, setError])

  return null
}

// ─── Scene ────────────────────────────────────────────────────────────────────

function Scene() {
  const { fatigueData, selectedJoint } = useSimStore()
  const joints = fatigueData?.top10_most_critical ?? []

  return (
    <>
      <ambientLight intensity={0.6} />
      <directionalLight position={[100, 100, 50]} intensity={1.2} />
      <directionalLight position={[-80, 60, -40]} intensity={0.4} />

      <Suspense fallback={<LoadingFallback />}>
        <PcbModel />
      </Suspense>

      <SolderJoints joints={joints} />

      {/* Arrow marker rendered on top of instanced spheres */}
      {selectedJoint && <ArrowMarker joint={selectedJoint} />}

      {/* Fix 2: allow full 360° polar rotation (min=0, max=π)
                 and full azimuth by not restricting azimuth angles */}
      <OrbitControls
        makeDefault
        minPolarAngle={0}
        maxPolarAngle={Math.PI}
        enableDamping
        dampingFactor={0.08}
      />

      <Environment preset="city" background={false} />
      <GizmoHelper alignment="bottom-right" margin={[80, 80]}>
        <GizmoViewport />
      </GizmoHelper>
    </>
  )
}

// ─── Public component ─────────────────────────────────────────────────────────

export default function Viewer3D() {
  const { setSelectedJoint } = useSimStore()

  return (
    <div className="flex-1 relative">
      <FatigueLoader />
      {/* Fix 1 (camera side): near=0.1 prevents geometry from being clipped
          when zoomed in close; far=10000 keeps large boards visible        */}
      <Canvas
        camera={{ position: [0, 50, 100], fov: 45, near: 0.1, far: 10000 }}
        onPointerMissed={() => setSelectedJoint(null)}
        gl={{ logarithmicDepthBuffer: true }}
        className="w-full h-full"
      >
        <Scene />
      </Canvas>
    </div>
  )
}
