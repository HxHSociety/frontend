import { Canvas, useThree, useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { OrbitControls, useGLTF, GizmoHelper, GizmoViewport, Html } from '@react-three/drei'
import { Suspense, useEffect, useRef, useMemo } from 'react'
import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import * as THREE from 'three'
import {
  useSimStore,
  RISK_COLORS_HEX,
  RISK_COLORS,
  type AssemblyNode,
  type JointResult,
  type FatigueData,
} from '../stores/simStore'
import type { RpimBodyEntry, RpimConfig } from '../data/materialLibrary'
import { parseThermalCsv } from '../utils/parseThermalCsv'
import PointCloudLayer from './PointCloudLayer'
import ViewportLegend from './ViewportLegend'
import AnimationControls from './AnimationControls'

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Strip one or more known prefixes from a mesh name to make a display label. */
function stripPrefixes(name: string, ...prefixes: string[]): string {
  for (const p of prefixes) {
    if (name.startsWith(p)) return name.slice(p.length)
  }
  return name
}

/** Build an AssemblyNode leaf for a single mesh. */
function leafNode(mesh: THREE.Mesh, ...prefixes: string[]): AssemblyNode {
  return {
    id:        mesh.name,
    label:     stripPrefixes(mesh.name, ...prefixes),
    type:      'mesh',
    meshNames: [mesh.name],
    children:  [],
  }
}

// ─── PCB model ────────────────────────────────────────────────────────────────

function PcbModel() {
  const modelPath = useSimStore((s) => s.modelPath)
  const url = useMemo(() => modelPath ? convertFileSrc(modelPath) : '/model.glb', [modelPath])
  const { scene, nodes } = useGLTF(url)
  const { camera, controls } = useThree()

  const {
    setAssemblyTree,
    setRpimConfig,
    hiddenMeshes,
    selectedMeshId,
    isolatedMeshNames,
    selectMesh,
    pcVisible,
  } = useSimStore()

  // Refs: track cloned materials, original emissive, and original opacity per mesh
  const originalEmissive = useRef<Map<string, { color: THREE.Color; intensity: number }>>(new Map())
  const originalOpacity  = useRef<Map<string, { opacity: number; transparent: boolean }>>(new Map())
  const materialCloned   = useRef<Set<string>>(new Set())
  const didFit           = useRef(false)

  // ── Effect 1: DoubleSide pass (runs once per scene load) ─────────────────
  useEffect(() => {
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mats: THREE.Material[] = Array.isArray(obj.material)
          ? obj.material
          : [obj.material]
        mats.forEach((m) => {
          m.side      = THREE.DoubleSide
          m.depthWrite = true
          m.needsUpdate = true
        })
      }
    })
  }, [scene])

  // ── Effect 2: Build assembly tree + auto-fit camera (runs once after load) ──
  useEffect(() => {
    // Collect all named mesh objects
    const allMeshes: THREE.Mesh[] = []
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.name && obj.name !== 'Scene') {
        allMeshes.push(obj)
      }
    })

    // Coordinate system (confirmed from gltf_convertor/src/export_gltf.rs):
    //   vertex = [x_mm, y_mm, z_mm] written directly → Three.js XYZ
    //   board extends in the XY plane (x and y are in-plane board coordinates)
    //   Z = 0 → PCB top surface;  Z > 0 → above PCB (top components);
    //   Z < 0 → inside / below PCB  (−total_thickness → bottom surface)
    const substrateMesh = allMeshes.find((m) => /^FR4_|^PCB_/.test(m.name))
    let boardMidZ = 0
    if (substrateMesh) {
      const box = new THREE.Box3().setFromObject(substrateMesh)
      boardMidZ = (box.min.z + box.max.z) / 2  // ≈ −pcbThickness/2
    }

    // Categorise
    const pcbMeshes    = allMeshes.filter((m) => /^FR4_|^PCB_/.test(m.name))
    const compMeshes   = allMeshes.filter((m) => m.name.startsWith('Component_'))
    const solderMeshes = allMeshes.filter((m) => m.name.startsWith('Solder_'))

    // Top vs Bottom: Z centroid above board mid-Z → top-side (Z > 0 region)
    const topComps: THREE.Mesh[] = []
    const botComps: THREE.Mesh[] = []
    compMeshes.forEach((m) => {
      const box = new THREE.Box3().setFromObject(m)
      const cz  = (box.min.z + box.max.z) / 2
      ;(cz > boardMidZ ? topComps : botComps).push(m)
    })

    const allMeshNames = allMeshes.map((m) => m.name)

    const tree: AssemblyNode = {
      id:        'root',
      label:     'model.glb',
      type:      'root',
      meshNames: allMeshNames,
      children: [
        {
          id:        'group-pcb',
          label:     'PCB',
          type:      'group',
          meshNames: pcbMeshes.map((m) => m.name),
          children:  pcbMeshes.map((m) => leafNode(m, 'FR4_', 'PCB_')),
        },
        {
          id:        'group-top',
          label:     'Top Components',
          type:      'group',
          meshNames: topComps.map((m) => m.name),
          children:  topComps.map((m) => leafNode(m, 'Component_')),
        },
        {
          id:        'group-bot',
          label:     'Bottom Components',
          type:      'group',
          meshNames: botComps.map((m) => m.name),
          children:  botComps.map((m) => leafNode(m, 'Component_')),
        },
        {
          id:        'group-solder',
          label:     'Solders',
          type:      'group',
          meshNames: solderMeshes.map((m) => m.name),
          children:  solderMeshes.map((m) => leafNode(m, 'Solder_')),
        },
      ],
    }
    setAssemblyTree(tree)

    // ── Default material assignments from mesh-name prefixes ─────────────────
    // Populates the Material Browser immediately after import without needing
    // to generate a point cloud.  rpim_pc overwrites this with actual node
    // counts once "Generate Point Cloud" has run.
    if (!useSimStore.getState().rpimConfig) {
      const stub = (name: string, material_id: number, material: string): RpimBodyEntry => ({
        name, material_id, material,
        nx: 0, ny: 0, nz: 0,
        z_bot_mm: 0, z_top_mm: 0,
        node_id_start: 0, node_id_end: 0,
        total_nodes: 0,
        face_tags: [],
      })
      const bodies: RpimBodyEntry[] = allMeshes.map((m) => {
        if (/^FR4_|^PCB_/.test(m.name))      return stub(m.name, 1, 'FR4')
        if (m.name.startsWith('Solder_'))    return stub(m.name, 4, 'SAC305')
        if (m.name.startsWith('Component_')) return stub(m.name, 5, 'EpoxyMoldCompound')
        return stub(m.name, 1, 'FR4')
      })
      const defaultCfg: RpimConfig = {
        total_nodes: 0, alpha_c: 4.0, q: 1.03,
        support_radius_multiplier: 2.5, rbf_type: 'MQ',
        bodies,
      }
      setRpimConfig(defaultCfg)
    }

    // ── Auto-fit camera to board bounding box (first load only) ─────────────
    if (!didFit.current && allMeshes.length > 0) {
      const bbox = new THREE.Box3()
      allMeshes.forEach((m) => bbox.expandByObject(m))
      if (!bbox.isEmpty()) {
        const center = new THREE.Vector3()
        const size   = new THREE.Vector3()
        bbox.getCenter(center)
        bbox.getSize(size)

        // Board lies in XY; fit by the larger of X/Y extents
        const maxXY  = Math.max(size.x, size.y)
        const fovRad = (camera as THREE.PerspectiveCamera).fov * (Math.PI / 180)
        const dist   = (maxXY / 2) / Math.tan(fovRad / 2) * 1.3

        // Position: above the board center, slightly in front (negative Y = forward for this board)
        camera.position.set(center.x, center.y - maxXY * 0.25, center.z + dist)
        camera.lookAt(center)
        camera.updateMatrixWorld()

        if (controls) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const ctrl = controls as any
          ctrl.target.copy(center)
          ctrl.update()
        }
        didFit.current = true
      }
    }
  }, [scene, nodes, setAssemblyTree, setRpimConfig, camera, controls])

  // ── Effect 3: Apply visibility + highlight + X-ray reactively ───────────
  useEffect(() => {
    const isolating   = isolatedMeshNames.length > 0
    const isolatedSet = new Set(isolatedMeshNames)

    // PCB mesh names — these go semi-transparent when point cloud is active
    // so nodes inside the board (copper trace positions) show through
    const isPcbMesh = (name: string) => /^FR4_|^PCB_/.test(name)

    Object.entries(nodes).forEach(([name, obj]) => {
      if (!(obj instanceof THREE.Mesh)) return
      const mesh = obj as THREE.Mesh

      // Clone material on first modification to avoid shared-material mutation
      if (!materialCloned.current.has(name)) {
        const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
        if (rawMat instanceof THREE.MeshStandardMaterial) {
          mesh.material = rawMat.clone() as THREE.MeshStandardMaterial
          const cloned = mesh.material as THREE.MeshStandardMaterial
          originalEmissive.current.set(name, {
            color:     cloned.emissive.clone(),
            intensity: cloned.emissiveIntensity,
          })
          originalOpacity.current.set(name, {
            opacity:     cloned.opacity,
            transparent: cloned.transparent,
          })
          materialCloned.current.add(name)
        }
      }

      const mat = (Array.isArray(mesh.material)
        ? mesh.material[0]
        : mesh.material) as THREE.MeshStandardMaterial

      // Visibility
      mesh.visible = isolating ? isolatedSet.has(name) : !hiddenMeshes.has(name)

      // Emissive highlight
      if (name === selectedMeshId && mesh.visible) {
        mat.emissive.setHex(0x00ccff)
        mat.emissiveIntensity = 0.7
      } else {
        const orig = originalEmissive.current.get(name)
        if (orig) {
          mat.emissive.copy(orig.color)
          mat.emissiveIntensity = orig.intensity
        }
      }

      // X-ray mode: make PCB meshes nearly invisible when point cloud is on.
      // The thermal nodes sit at z = 0 (top surface) down to −total_thickness
      // and need to be clearly visible against the dark background.
      // renderOrder=999 on the PointCloud ensures it composites on top even of
      // this semi-transparent mesh, so 0.05 opacity is enough to hint at
      // the board outline without obscuring the thermal data.
      if (isPcbMesh(name)) {
        if (pcVisible) {
          mat.transparent = true
          mat.opacity     = 0.05
        } else {
          const origOp = originalOpacity.current.get(name)
          mat.transparent = origOp?.transparent ?? false
          mat.opacity     = origOp?.opacity     ?? 1.0
        }
      }

      mat.needsUpdate = true
    })
  }, [nodes, hiddenMeshes, selectedMeshId, isolatedMeshNames, pcVisible])

  // 3D mesh click → select (two-way sync with tree)
  const handleMeshClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    const obj = e.object
    if (obj instanceof THREE.Mesh && obj.name) {
      selectMesh(obj.name)
    }
  }

  return <primitive object={scene} onClick={handleMeshClick} />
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

  const { tMin, tMax } = useMemo(() => {
    if (joints.length === 0) return { tMin: 0, tMax: 1 }
    let min = Infinity
    let max = -Infinity
    for (let i = 0; i < joints.length; i++) {
      const v = joints[i].delta_T_c
      if (v < min) min = v
      if (v > max) max = v
    }
    return { tMin: min, tMax: max }
  }, [joints])

  useEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return

    const dummy  = new THREE.Object3D()
    const colour = new THREE.Color()

    for (let i = 0; i < joints.length; i++) {
      const j          = joints[i]
      const isSelected = selectedJoint?.joint_id === j.joint_id
      const scale      = isSelected ? 1.8 : selectedJoint ? 0.8 : 1.0

      // Board is in the XY plane; Z is height. Solder joint sits at z ≈ 1.5mm above PCB top.
      dummy.position.set(j.x_mm, j.y_mm, 1.5)
      dummy.scale.setScalar(scale)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)

      if (isSelected) {
        colour.setHex(0xffffff)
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

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    const id = e.instanceId
    if (id === undefined || id >= joints.length) return
    const joint = joints[id]
    setSelectedJoint(selectedJoint?.joint_id === joint.joint_id ? null : joint)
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

// ─── Arrow marker ─────────────────────────────────────────────────────────────
//
// Board is XY-plane, Z = height (0 = PCB top, +Z = above board).
// Arrow tip touches the joint at z≈1.5mm; shaft + label extend upward in +Z.
//
const BASE_Z  = 2.0      // mm above PCB top (just above solder sphere)
const SHAFT_H = 22
const HEAD_H  = 5
const HEAD_R  = 1.8
const SHAFT_R = 0.35

function ArrowMarker({ joint }: { joint: JointResult }) {
  const color      = RISK_COLORS[joint.risk]
  const threeColor = new THREE.Color(color)

  // Z positions along the vertical arrow (tip→base→shaft→label)
  const tipZ        = BASE_Z                          // arrow tip (pointing down to joint)
  const coneBaseZ   = BASE_Z + HEAD_H                // top of cone / bottom of shaft
  const shaftCentreZ = coneBaseZ + SHAFT_H / 2
  const labelZ      = coneBaseZ + SHAFT_H + 2

  // ConeGeometry default axis is local +Y.
  // Rotation [+π/2, 0, 0] maps local +Y → world −Z, so tip points in −Z (downward).
  // The cone is centred between tipZ and coneBaseZ:
  const coneCentreZ = (tipZ + coneBaseZ) / 2

  return (
    <group position={[joint.x_mm, joint.y_mm, 0]}>
      {/* Cone — tip points down toward the joint (−Z) */}
      <mesh position={[0, 0, coneCentreZ]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[HEAD_R, HEAD_H, 16]} />
        <meshStandardMaterial color={threeColor} toneMapped={false} />
      </mesh>
      {/* Shaft — cylinder default axis is local +Y; rotate to align with +Z */}
      <mesh position={[0, 0, shaftCentreZ]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[SHAFT_R, SHAFT_R, SHAFT_H, 8]} />
        <meshStandardMaterial color={threeColor} toneMapped={false} />
      </mesh>
      <Html position={[0, 0, labelZ]} center style={{ pointerEvents: 'none' }}>
        <div
          style={{ borderColor: color + 'aa' }}
          className="bg-[#0d0d1a]/95 border rounded-xl px-3 py-2 backdrop-blur-sm shadow-2xl whitespace-nowrap"
        >
          <div className="flex items-baseline gap-1.5 mb-1">
            <span className="text-white font-bold text-base leading-none">
              {joint.Nf_cycles < 1000
                ? joint.Nf_cycles.toFixed(0)
                : `${(joint.Nf_cycles / 1000).toFixed(1)}k`}
            </span>
            <span className="text-white/50 text-[10px]">cycles to failure</span>
          </div>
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

// ─── Data loaders ─────────────────────────────────────────────────────────────

// FatigueLoader: reads fatiguePath from store on startup (set by App.tsx session restore)
function FatigueLoader() {
  const { setFatigueData, setLoading, setError, fatiguePath } = useSimStore()

  useEffect(() => {
    if (!fatiguePath) return   // no path = no stale data loaded
    setLoading(true)
    invoke<string>('read_json_file', { path: fatiguePath })
      .then((jsonStr) => setFatigueData(JSON.parse(jsonStr) as FatigueData))
      .catch((e: Error) => setError(e.message))
  }, [fatiguePath, setFatigueData, setLoading, setError])

  return null
}

// ThermalCsvLoader: loads thermal CSV if explicitly available (thermal analysis results)
function ThermalCsvLoader() {
  const { setPcNodes, setPcLoading, setPcError, thermalCsvPath } = useSimStore()

  useEffect(() => {
    if (!thermalCsvPath) return  // no path = no stale data loaded
    setPcLoading(true)
    invoke<string>('read_json_file', { path: thermalCsvPath })
      .then((text) => setPcNodes(parseThermalCsv(text)))
      .catch((e: Error) => setPcError(e.message))
  }, [thermalCsvPath, setPcNodes, setPcLoading, setPcError])

  return null
}

function CreepLoader() {
  const { setCreepNodes, creepPcresPath, setPcColorMode, setPcVisible } = useSimStore()

  useEffect(() => {
    if (!creepPcresPath) return

    // PcresRecord::Creep is serialized with rename_all = "camelCase"
    type CreepRec = { type: 'creep'; nodeId: number; bodyName: string
                      x: number; y: number; z: number
                      uxUm: number; uyUm: number; uzUm: number
                      magUm: number; dwMpa: number }

    invoke<CreepRec[]>('read_pcres', { path: creepPcresPath })
      .then((recs) => {
        // Filter to Creep records only (file may also contain Thermal records)
        const creepRecs = recs.filter((r): r is CreepRec => (r as any).type === 'creep')
        const nodes = creepRecs.map((r) => ({
          node_id: r.nodeId, body_name: r.bodyName,
          x: r.x, y: r.y, z: r.z,
          ux_um: r.uxUm, uy_um: r.uyUm, uz_um: r.uzUm,
          mag_um: r.magUm, dw_mpa: r.dwMpa,
        }))

        // ── CRITICAL: only update state when we actually have creep data ───────
        // If we switch to 'displacement_mag' while creepNodes is empty,
        // PointCloudLayer returns null (activeCount = 0) and the entire
        // point cloud disappears — including any previously-visible body cloud.
        if (nodes.length > 0) {
          setCreepNodes(nodes)
          setPcColorMode('displacement_mag')
          setPcVisible(true)
        } else {
          console.warn(
            '[CreepLoader] read_pcres succeeded but yielded 0 creep records.',
            `Total records: ${recs.length}. Types present:`,
            [...new Set(recs.map((r) => (r as any).type))],
            'Path:', creepPcresPath,
          )
          // Leave pcColorMode and pcVisible as-is so the body cloud stays visible
        }
      })
      .catch((e) => console.warn('[CreepLoader] Cannot load creep pcres:', e))
  }, [creepPcresPath, setCreepNodes, setPcColorMode, setPcVisible])

  return null
}

function TraceLoader() {
  const { pcprepPath, setTraceNodes, setPcColorMode, setPcVisible } = useSimStore()

  useEffect(() => {
    if (!pcprepPath) return
    invoke<Array<{ x: number; y: number; z: number; metalFraction: number; faceTag: string }>>(
      'read_trace_map', { pcprepPath }
    )
      .then((raw) => {
        if (raw && raw.length > 0) {
          setTraceNodes(raw)
          // Only auto-enable if we don't have results yet
          const store = useSimStore.getState()
          if (!store.fatigueData && store.creepNodes.length === 0) {
            setPcColorMode('metal_fraction')
            setPcVisible(true)
          }
        }
      })
      .catch((e) => console.warn('Could not load trace nodes on startup:', e))
  }, [pcprepPath, setTraceNodes, setPcColorMode, setPcVisible])

  return null
}

// ─── Camera fly-to ────────────────────────────────────────────────────────────
//
// When the user selects a solder joint (either by clicking in the 3D view or
// from the ResultsPanel list), this component smoothly lerps the OrbitControls
// target and the camera position toward the joint.
//
// Lives inside <Scene> so it has access to the R3F canvas context (camera,
// controls) and can use useFrame.

function CameraFlyTo() {
  const selectedJoint = useSimStore((s) => s.selectedJoint)
  const { camera, controls } = useThree()

  const targetCamPos = useRef<THREE.Vector3 | null>(null)
  const targetOrbit  = useRef<THREE.Vector3 | null>(null)

  useEffect(() => {
    if (!selectedJoint) return

    const jx = selectedJoint.x_mm
    const jy = selectedJoint.y_mm
    const jz = 1.5   // solder sphere height above PCB top

    // Orbit target = joint centre on the board surface
    targetOrbit.current = new THREE.Vector3(jx, jy, jz)

    // Camera: pull back ~40 mm above the joint and ~20 mm in the -Y direction
    // so the joint appears in the lower-centre of the viewport.
    targetCamPos.current = new THREE.Vector3(jx, jy - 20, jz + 42)
  }, [selectedJoint])

  useFrame(() => {
    if (!targetCamPos.current || !targetOrbit.current) return

    // Smooth exponential decay: ~0.07 per frame → reaches target in ~0.5 s at 60 fps
    camera.position.lerp(targetCamPos.current, 0.07)

    const ctrl = controls as any
    if (ctrl?.target) {
      ctrl.target.lerp(targetOrbit.current, 0.07)
      ctrl.update()
    }

    // Snap when close enough (avoids jitter at rest)
    if (camera.position.distanceTo(targetCamPos.current) < 0.8) {
      camera.position.copy(targetCamPos.current)
      if (ctrl?.target) {
        ctrl.target.copy(targetOrbit.current)
        ctrl.update()
      }
      targetCamPos.current = null
      targetOrbit.current  = null
    }
  })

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

      {selectedJoint && <ArrowMarker joint={selectedJoint} />}

      {/* Smooth camera fly-to when a joint is selected from ResultsPanel */}
      <CameraFlyTo />

      <OrbitControls
        makeDefault
        minPolarAngle={0}
        maxPolarAngle={Math.PI}
        enableDamping
        dampingFactor={0.08}
      />

      <PointCloudLayer />

      {/* Studio-style lighting — replaces drei's <Environment preset="city" />
          which fetches potsdamer_platz_1k.hdr from raw.githubusercontent.com,
          blocked by the production CSP. These lights give clean illumination
          for FR4/copper/solder materials without any external asset fetch. */}
      <ambientLight intensity={0.45} />
      <directionalLight position={[10, 12, 8]} intensity={0.85} castShadow={false} />
      <directionalLight position={[-8, -6, -4]} intensity={0.35} />
      <directionalLight position={[0, -10, 4]} intensity={0.25} />
      <hemisphereLight args={['#dce3ee', '#1a2030', 0.4]} />

      <GizmoHelper alignment="bottom-right" margin={[80, 80]}>
        <GizmoViewport />
      </GizmoHelper>
    </>
  )
}

// ─── Public component ─────────────────────────────────────────────────────────

export default function Viewer3D() {
  const { setSelectedJoint, selectMesh } = useSimStore()

  return (
    <div className="flex-1 relative">
      <FatigueLoader />
      <ThermalCsvLoader />
      <CreepLoader />
      <TraceLoader />
      <Canvas
        camera={{ position: [0, 50, 100], fov: 45, near: 0.1, far: 10000 }}
        onPointerMissed={() => { setSelectedJoint(null); selectMesh(null) }}
        gl={{ logarithmicDepthBuffer: true }}
        className="w-full h-full"
      >
        <Scene />
      </Canvas>

      {/* HTML overlays — rendered outside Canvas so they stay crisp */}
      <ViewportLegend />
      <AnimationControls />
    </div>
  )
}
