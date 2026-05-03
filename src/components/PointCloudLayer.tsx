/**
 * PointCloudLayer.tsx
 *
 * Renders RPIM point-cloud nodes as a THREE.Points overlay on the 3D assembly.
 *
 * Data sources (separated by concern):
 *   traceNodes   — PCB-layer nodes from .pcprep (*PCB_POINT_CLOUD section)
 *                  used by: metal_fraction mode  (structural / trace density)
 *   creepNodes   — all-body nodes from _creep.pcres (PCB + solder + components)
 *                  used by: displacement_mag, creep_energy, AND body modes
 *                  (body mode falls back to pcNodes if creepNodes is empty)
 *   pcNodes      — legacy: all nodes from thermal_summary.csv
 *                  used by: body / face_tag modes only when creepNodes absent
 *
 * Coordinate mapping (confirmed from gltf_convertor + rpim_pc source):
 *   x_mm → Three.js X  (in-plane horizontal)
 *   y_mm → Three.js Y  (in-plane depth)
 *   z_mm → Three.js Z  (height: 0 = PCB top, + above, − below)
 */

import { useRef, useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useSimStore } from '../stores/simStore'
import { bodyHue } from '../utils/parseThermalCsv'
import type { ThermalNode, TraceNode, PcprepNode, CreepNode, PcColorMode } from '../stores/simStore'

// ─── Colour helpers ───────────────────────────────────────────────────────────

const FACE_PALETTE: Record<string, THREE.Color> = {
  V:     new THREE.Color(0xffffff),   // white  — interior volume
  S_top: new THREE.Color(0x3399ff),   // blue   — top surface
  S_bot: new THREE.Color(0xff7733),   // orange — bottom surface
}

function faceColor(tag: string, out: THREE.Color) {
  if (tag in FACE_PALETTE) {
    out.copy(FACE_PALETTE[tag])
  } else if (tag.startsWith('S_side')) {
    out.setHex(0x44cc88)   // green  — side surfaces
  } else if (tag.startsWith('E_')) {
    out.setHex(0xffffff)   // white — edge nodes
  } else {
    out.setHex(0xaaaaaa)
  }
}

/** Build a Float32Array of RGB colours for the given thermal mode. */
function buildColors(
  nodes:  ThermalNode[],
  mode:   PcColorMode,
): Float32Array {
  const colors = new Float32Array(nodes.length * 3)
  const c      = new THREE.Color()

  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]
    switch (mode) {
      case 'body':     c.setHSL(bodyHue(n.body_name), 0.72, 0.55);
                       if (n.body_name.startsWith('PCB_')) c.setHex(0xffffff);
                       break
      case 'face_tag': faceColor(n.face_tag, c);                          break
      default:         c.setHex(0xaaaaaa);                                break
    }
    colors[i * 3]     = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
  }
  return colors
}


/** Build metal-fraction colours: blue (FR4, mf=0) → red (copper, mf=1). */
function buildMetalColors(nodes: TraceNode[]): Float32Array {
  const colors = new Float32Array(nodes.length * 3)
  for (let i = 0; i < nodes.length; i++) {
    const mf = Math.max(0, Math.min(1, nodes[i].metalFraction))
    colors[i * 3]     = mf        // R: 0 → 1
    colors[i * 3 + 1] = 0         // G: always 0
    colors[i * 3 + 2] = 1 - mf   // B: 1 → 0
  }
  return colors
}

/**
 * Build displacement-magnitude colours: cool blue (0) → yellow → red (max).
 * Uses a 5-stop rainbow ramp: blue→cyan→green→yellow→red.
 */
function buildDispColors(nodes: CreepNode[]): { colors: Float32Array; max: number } {
  const mags = nodes.map((n) => n.mag_um)
  const maxVal = mags.reduce((a, b) => Math.max(a, b), 1e-9)
  const colors = new Float32Array(nodes.length * 3)
  const c = new THREE.Color()
  for (let i = 0; i < nodes.length; i++) {
    const t = Math.max(0, Math.min(1, nodes[i].mag_um / maxVal))
    // Blue→cyan→green→yellow→red via HSL: hue goes 240→0 (2/3 → 0)
    c.setHSL((1 - t) * 0.667, 1.0, 0.5)
    colors[i * 3]     = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
  }
  return { colors, max: maxVal }
}

/**
 * Build creep strain energy density colours.
 * Non-solder nodes (dw_mpa = 0) shown as dim grey.
 * Solder nodes: purple (low ΔW) → orange → yellow (high ΔW).
 */
function buildCreepColors(nodes: CreepNode[]): { colors: Float32Array; min: number; max: number } {
  // Range over non-zero ΔW only
  let minDw = Infinity
  let maxDw = -Infinity
  let found = false

  for (let i = 0; i < nodes.length; i++) {
    const v = nodes[i].dw_mpa
    if (v > 1e-11) {
      if (v < minDw) minDw = v
      if (v > maxDw) maxDw = v
      found = true
    }
  }

  if (!found) {
    minDw = 0
    maxDw = 1
  }

  const colors = new Float32Array(nodes.length * 3)
  const c = new THREE.Color()
  for (let i = 0; i < nodes.length; i++) {
    const dw = nodes[i].dw_mpa
    if (dw < 1e-11) {
      // Non-solder: neutral dark grey
      c.setRGB(0.15, 0.15, 0.18)
    } else {
      // Map to purple(0.85)→magenta→red→orange→yellow(0.15) — danger heatmap
      const t = maxDw > minDw ? Math.max(0, Math.min(1, (dw - minDw) / (maxDw - minDw))) : 0.5
      c.setHSL(0.85 - t * 0.70, 1.0, 0.5)
    }
    colors[i * 3]     = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
  }
  return { colors, min: minDw, max: maxDw }
}

/** Body coloring for PcprepNode[] — full-assembly view directly from .pcprep. */
function buildPcprepBodyColors(nodes: PcprepNode[]): Float32Array {
  const colors = new Float32Array(nodes.length * 3)
  const c = new THREE.Color()
  for (let i = 0; i < nodes.length; i++) {
    c.setHSL(bodyHue(nodes[i].bodyName), 0.72, 0.55)
    colors[i * 3]     = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
  }
  return colors
}

/** Face-tag coloring for PcprepNode[]. */
function buildPcprepFaceColors(nodes: PcprepNode[]): Float32Array {
  const colors = new Float32Array(nodes.length * 3)
  const c = new THREE.Color()
  for (let i = 0; i < nodes.length; i++) {
    faceColor(nodes[i].faceTag, c)
    colors[i * 3]     = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
  }
  return colors
}

/** Body coloring for CreepNode[] — full-assembly view from .pcres after solve. */
function buildCreepBodyColors(nodes: CreepNode[]): Float32Array {
  const colors = new Float32Array(nodes.length * 3)
  const c = new THREE.Color()
  for (let i = 0; i < nodes.length; i++) {
    c.setHSL(bodyHue(nodes[i].body_name), 0.72, 0.55)
    colors[i * 3]     = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
  }
  return colors
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function PointCloudLayer() {
  const {
    pcNodes, traceNodes, pcprepNodes, creepNodes,
    pcVisible, pcColorMode, pcPointSize,
    animationT, animationPlaying, dispAmplification,
    setAnimationT,
  } = useSimStore()

  const geoRef    = useRef<THREE.BufferGeometry>(null)
  const pointsRef = useRef<THREE.Points>(null)

  const isMetalMode = pcColorMode === 'metal_fraction'
  const isCreepMode = pcColorMode === 'creep_energy' || pcColorMode === 'displacement_mag'
  const isBodyMode  = !isMetalMode && !isCreepMode   // 'body' or 'face_tag'

  // ── Data source priority for body / face_tag modes ────────────────────────
  // 1. pcprepNodes  — all bodies from .pcprep (available after "Generate")
  // 2. creepNodes   — all bodies from _creep.pcres (available after "Solve")
  // 3. pcNodes      — legacy: all nodes from thermal_summary.csv
  const bodyUsePcprep  = isBodyMode && pcprepNodes.length > 0
  const bodyUseCreep   = isBodyMode && !bodyUsePcprep && creepNodes.length > 0

  // ── Active legacy-thermal node set ────────────────────────────────────────
  const renderNodes = useMemo<ThermalNode[]>(() => pcNodes, [pcNodes])

  // ── Active body-mode node set (avoids repeating the priority logic) ───────
  const bodyNodes = bodyUsePcprep ? pcprepNodes : (bodyUseCreep ? creepNodes : null)

  // ── Positions ─────────────────────────────────────────────────────────────
  const positions = useMemo<Float32Array>(() => {
    if (isMetalMode) {
      const buf = new Float32Array(traceNodes.length * 3)
      for (let i = 0; i < traceNodes.length; i++) {
        buf[i * 3] = traceNodes[i].x; buf[i * 3+1] = traceNodes[i].y; buf[i * 3+2] = traceNodes[i].z
      }
      return buf
    }
    if (isCreepMode) {
      const buf = new Float32Array(creepNodes.length * 3)
      for (let i = 0; i < creepNodes.length; i++) {
        buf[i * 3] = creepNodes[i].x; buf[i * 3+1] = creepNodes[i].y; buf[i * 3+2] = creepNodes[i].z
      }
      return buf
    }
    if (bodyNodes) {
      const buf = new Float32Array(bodyNodes.length * 3)
      for (let i = 0; i < bodyNodes.length; i++) {
        buf[i * 3] = bodyNodes[i].x; buf[i * 3+1] = bodyNodes[i].y; buf[i * 3+2] = bodyNodes[i].z
      }
      return buf
    }
    // Legacy: thermal_summary.csv nodes (x_mm / y_mm / z_mm field names)
    const buf = new Float32Array(renderNodes.length * 3)
    for (let i = 0; i < renderNodes.length; i++) {
      buf[i * 3] = renderNodes[i].x_mm; buf[i * 3+1] = renderNodes[i].y_mm; buf[i * 3+2] = renderNodes[i].z_mm
    }
    return buf
  }, [isMetalMode, isCreepMode, bodyNodes, traceNodes, creepNodes, renderNodes])

  // ── Active node count ─────────────────────────────────────────────────────
  const activeCount = isMetalMode  ? traceNodes.length
                    : isCreepMode   ? creepNodes.length
                    : bodyNodes     ? bodyNodes.length
                    : renderNodes.length

  // ── Upload positions ──────────────────────────────────────────────────────
  useEffect(() => {
    const geo = geoRef.current
    if (!geo || activeCount === 0) return
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.computeBoundingSphere()
  }, [activeCount, positions])

  // ── Build and upload colours ──────────────────────────────────────────────
  useEffect(() => {
    const geo = geoRef.current
    if (!geo || activeCount === 0) return

    let colors: Float32Array
    if (isMetalMode) {
      colors = buildMetalColors(traceNodes)
    } else if (pcColorMode === 'displacement_mag') {
      colors = buildDispColors(creepNodes).colors
    } else if (pcColorMode === 'creep_energy') {
      colors = buildCreepColors(creepNodes).colors
    } else if (bodyUsePcprep) {
      // body / face_tag from pcprep — full-assembly structural view from .pcprep
      colors = pcColorMode === 'face_tag'
        ? buildPcprepFaceColors(pcprepNodes)
        : buildPcprepBodyColors(pcprepNodes)
    } else if (bodyUseCreep) {
      // body from creep pcres — full-assembly view from solver results
      colors = buildCreepBodyColors(creepNodes)
    } else {
      // Legacy fallback: thermal_summary.csv data
      colors = buildColors(renderNodes, pcColorMode)
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.attributes.color.needsUpdate = true
  }, [isMetalMode, isCreepMode, bodyUsePcprep, bodyUseCreep,
      traceNodes, pcprepNodes, creepNodes, renderNodes, pcColorMode, activeCount])

  // ── Visibility ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (pointsRef.current) pointsRef.current.visible = pcVisible
  }, [pcVisible])

  // ══════════════════════════════════════════════════════════════════════════
  // ── Displacement animation engine ─────────────────────────────────────────
  //
  // Strategy: pre-compute REST positions and DISPLACEMENT vectors in refs
  // (separate Float32Arrays).  useFrame updates the live position buffer each
  // frame by blending  pos = rest + animVal * disp * scale, where animVal
  // follows a smooth sin(t·π) 0→1→0 envelope over the playback cycle.
  //
  // ALL hot-path state lives in refs to avoid causing React re-renders on
  // every animation frame.  Zustand animationT is updated at ~10 fps
  // (every 6 frames) purely for the scrubber UI in AnimationControls.
  // ══════════════════════════════════════════════════════════════════════════

  // Hot-path refs (never cause re-renders)
  const localTRef        = useRef(0)        // current cycle position 0–1
  const localPlayRef     = useRef(false)    // is the animation running?
  const localScaleRef    = useRef(200)      // amplification factor
  const restPosRef       = useRef<Float32Array | null>(null)   // node rest positions
  const dispVecRef       = useRef<Float32Array | null>(null)   // displacement vectors (mm)
  const frameCountRef    = useRef(0)        // frame counter for throttled store sync
  const isCreepModeRef   = useRef(isCreepMode)
  const pcVisibleRef     = useRef(pcVisible)

  // Sync render-time values → refs (so useFrame closure always has latest values)
  useEffect(() => { isCreepModeRef.current   = isCreepMode   }, [isCreepMode])
  useEffect(() => { pcVisibleRef.current     = pcVisible     }, [pcVisible])
  useEffect(() => { localPlayRef.current     = animationPlaying }, [animationPlaying])
  useEffect(() => { localScaleRef.current    = dispAmplification }, [dispAmplification])

  // Sync external scrubber → local ref.
  // Guard: skip this when playing (the store updates come from useFrame itself,
  // not from the user, so we must NOT feed them back to localT).
  useEffect(() => {
    if (!animationPlaying) {
      localTRef.current = animationT
    }
  }, [animationT, animationPlaying])

  // Pre-compute REST positions + DISPLACEMENT vectors from creepNodes.
  // Positions in the .pcres file are in mm; displacements are in µm → convert to mm.
  useEffect(() => {
    if (creepNodes.length === 0) {
      restPosRef.current = null
      dispVecRef.current = null
      return
    }
    const n    = creepNodes.length
    const rest = new Float32Array(n * 3)
    const disp = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      rest[i * 3]     = creepNodes[i].x
      rest[i * 3 + 1] = creepNodes[i].y
      rest[i * 3 + 2] = creepNodes[i].z
      disp[i * 3]     = creepNodes[i].ux_um * 0.001   // µm → mm
      disp[i * 3 + 1] = creepNodes[i].uy_um * 0.001
      disp[i * 3 + 2] = creepNodes[i].uz_um * 0.001
    }
    restPosRef.current = rest
    dispVecRef.current = disp
  }, [creepNodes])

  // Animation loop — runs every frame inside the R3F render loop.
  // Only modifies the GPU buffer; never touches React/Zustand state in the
  // hot path (except a throttled animationT write for the scrubber).
  useFrame((_, delta) => {
    const geo  = geoRef.current
    const rest = restPosRef.current
    const disp = dispVecRef.current
    // Only active for creep/displacement modes with loaded data
    if (!geo || !rest || !disp || !pcVisibleRef.current || !isCreepModeRef.current) return

    // Advance cycle position when playing (speed: 1 full cycle / 2.5 s)
    if (localPlayRef.current) {
      localTRef.current = (localTRef.current + delta * 0.4) % 1.0
      // Sync back to store at ~10 fps for the scrubber UI (not every frame)
      frameCountRef.current++
      if (frameCountRef.current % 6 === 0) {
        setAnimationT(localTRef.current)
      }
    }

    // Smooth envelope: sin(t·π) gives 0 → peak → 0 over one cycle,
    // mimicking the board going from ambient → hot peak → back to ambient.
    const animVal = Math.sin(localTRef.current * Math.PI)
    const scale   = localScaleRef.current

    // Write displaced positions directly into the live GPU buffer
    const posAttr = geo.attributes.position as THREE.BufferAttribute | undefined
    if (!posAttr) return
    const arr = posAttr.array as Float32Array
    const n   = rest.length / 3
    for (let i = 0; i < n; i++) {
      arr[i * 3]     = rest[i * 3]     + animVal * disp[i * 3]     * scale
      arr[i * 3 + 1] = rest[i * 3 + 1] + animVal * disp[i * 3 + 1] * scale
      arr[i * 3 + 2] = rest[i * 3 + 2] + animVal * disp[i * 3 + 2] * scale
    }
    posAttr.needsUpdate = true
    // Note: computeBoundingSphere() is intentionally skipped here for performance.
    // frustumCulled={false} on the <points> element ensures the cloud is always
    // rendered regardless of the (possibly stale) bounding sphere.
  })

  if (activeCount === 0) return null

  return (
    <points ref={pointsRef} visible={pcVisible} renderOrder={999} frustumCulled={false}>
      <bufferGeometry ref={geoRef} />
      <pointsMaterial
        vertexColors
        size={pcPointSize}
        sizeAttenuation={false}
        depthWrite={false}
        depthTest={false}
        transparent
        opacity={1.0}
      />
    </points>
  )
}

// ─── Legend data (exported for Toolbar) ──────────────────────────────────────

export const PC_COLOR_MODE_LABELS: Record<PcColorMode, string> = {
  body:             'All Bodies',
  face_tag:         'Faces',
  metal_fraction:   'Metal Fraction',
  creep_energy:     'ΔW',
  displacement_mag: 'Displacement',
}

