/**
 * PointCloudLayer.tsx
 *
 * Renders RPIM thermal solver nodes as a THREE.Points cloud overlaid on the
 * 3D assembly.  Positions come from thermal_summary.csv (x_mm, y_mm, z_mm).
 *
 * Coordinate mapping (confirmed from gltf_convertor + rpim_pc source):
 *   thermal x_mm → Three.js X  (in-plane horizontal)
 *   thermal y_mm → Three.js Y  (in-plane depth)
 *   thermal z_mm → Three.js Z  (height: 0 = PCB top, + above, − below)
 *
 * Color modes:
 *   body     — unique hue per body_name (djb2 hash)
 *   delta_T  — smart-range blue→red ramp (excludes Dirichlet BC nodes)
 *   T_max    — smart-range blue→red ramp
 *   T_min    — smart-range blue→red ramp
 *   face_tag — fixed palette: V=grey, S_top=blue, S_bot=orange, side=green, E=purple
 *
 * Smart range: PCB S_top/S_bot nodes are Dirichlet-prescribed (always span
 * the full −55→+125 °C cycle) and would flatten any per-component gradient.
 * They are excluded from range calculation so the ramp reveals the real
 * spatial variation across freely-solved component and interior nodes.
 */

import { useRef, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useSimStore } from '../stores/simStore'
import { smartNodeRange, bodyHue } from '../utils/parseThermalCsv'
import type { ThermalNode, PcColorMode } from '../stores/simStore'

// ─── Colour helpers ───────────────────────────────────────────────────────────

/** Blue (cold) → red (hot) thermal ramp using HSL. */
function thermalRamp(value: number, min: number, max: number, out: THREE.Color) {
  const t = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0.5
  out.setHSL((1 - t) * 0.667, 1.0, 0.5)
}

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

/** Build a Float32Array of RGB colours for the given mode. */
function buildColors(
  nodes:  ThermalNode[],
  mode:   PcColorMode,
  rng:    { min: number; max: number },
): Float32Array {
  const colors = new Float32Array(nodes.length * 3)
  const c      = new THREE.Color()

  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]
    switch (mode) {
      case 'body':     c.setHSL(bodyHue(n.body_name), 0.72, 0.55); 
                       if (n.body_name.startsWith('PCB_')) c.setHex(0xffffff); // white for PCB
                       break
      case 'delta_T':  thermalRamp(n.delta_T_c, rng.min, rng.max, c);    break
      case 'T_max':    thermalRamp(n.T_max_c,   rng.min, rng.max, c);    break
      case 'T_min':    thermalRamp(n.T_min_c,   rng.min, rng.max, c);    break
      case 'face_tag': faceColor(n.face_tag, c);                          break
    }
    colors[i * 3]     = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
  }
  return colors
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function PointCloudLayer() {
  const {
    pcNodes, pcVisible, pcColorMode, pcPointSize,
    setPcThermalRange,
  } = useSimStore()

  const geoRef    = useRef<THREE.BufferGeometry>(null)
  const pointsRef = useRef<THREE.Points>(null)

  // Compute smart range for the active thermal mode (excludes Dirichlet BC nodes)
  const thermalRange = useMemo(() => {
    if (pcNodes.length === 0 || pcColorMode === 'body' || pcColorMode === 'face_tag') {
      return { min: 0, max: 1, note: '' }
    }
    const field =
      pcColorMode === 'delta_T' ? 'delta_T_c' :
      pcColorMode === 'T_max'   ? 'T_max_c'   : 'T_min_c'
    return smartNodeRange(pcNodes, field)
  }, [pcNodes, pcColorMode])

  // Publish active range to store so Toolbar legend can read it
  useEffect(() => {
    if (pcColorMode !== 'body' && pcColorMode !== 'face_tag') {
      setPcThermalRange(thermalRange)
    } else {
      setPcThermalRange(null)
    }
  }, [thermalRange, pcColorMode, setPcThermalRange])

  // Filter out adiabatic domain-edge nodes (E_*) — they carry no thermal
  // signal and their positions extend beyond the physical board outline,
  // producing stray blue dots in the viewport.
  // Temporarily disabled to check if PCB nodes have E_ face_tag
  const renderNodes = useMemo<ThermalNode[]>(
    () => pcNodes, // Show all thermal nodes
    [pcNodes],
  )

  // Build position buffer once (node positions never change)
  const positions = useMemo<Float32Array>(() => {
    const buf = new Float32Array(renderNodes.length * 3)
    for (let i = 0; i < renderNodes.length; i++) {
      const n    = renderNodes[i]
      buf[i * 3]   = n.x_mm   // Three.js X
      buf[i * 3+1] = n.y_mm   // Three.js Y
      buf[i * 3+2] = n.z_mm   // Three.js Z
    }
    return buf
  }, [renderNodes])

  // Upload positions when nodes change
  useEffect(() => {
    const geo = geoRef.current
    if (!geo || renderNodes.length === 0) return
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.computeBoundingSphere()
  }, [renderNodes, positions])

  // Recompute and upload colours when mode, range, or nodes change
  useEffect(() => {
    const geo = geoRef.current
    if (!geo || renderNodes.length === 0) return
    const colors = buildColors(renderNodes, pcColorMode, thermalRange)
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.attributes.color.needsUpdate = true
  }, [renderNodes, pcColorMode, thermalRange])

  // Visibility toggle
  useEffect(() => {
    if (pointsRef.current) pointsRef.current.visible = pcVisible
  }, [pcVisible])

  if (renderNodes.length === 0) return null

  return (
    // renderOrder={999} ensures points always composite on top of all scene
    // geometry (including the semi-transparent PCB X-ray mesh) regardless of
    // Three.js transparent-object sort order.
    <points ref={pointsRef} visible={pcVisible} renderOrder={999}>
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
  body:     'Body',
  delta_T:  'ΔT',
  T_max:    'T max',
  T_min:    'T min',
  face_tag: 'Face',
}
