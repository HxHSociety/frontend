/**
 * PointCloudLayer.tsx
 *
 * Renders RPIM thermal solver nodes as a THREE.Points cloud overlaid on the
 * 3D assembly.  Positions come from thermal_summary.csv (x_mm, y_mm, z_mm).
 *
 * Coordinate mapping (thermal → Three.js):
 *   thermal x_mm → Three.js X
 *   thermal z_mm → Three.js Y  (vertical / height axis)
 *   thermal y_mm → Three.js Z  (depth / board-plane axis)
 *
 * Color modes:
 *   body     — unique hue per body_name (djb2 hash)
 *   delta_T  — blue → red ramp over delta_T_c range
 *   T_max    — blue → red ramp over T_max_c range
 *   T_min    — blue → red ramp over T_min_c range
 *   face_tag — fixed palette: V=grey, S_top=blue, S_bot=orange, side=green, E=purple
 */

import { useRef, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useSimStore } from '../stores/simStore'
import { nodeRange, bodyHue } from '../utils/parseThermalCsv'
import type { ThermalNode, PcColorMode } from '../stores/simStore'

// ─── Colour helpers ───────────────────────────────────────────────────────────

/** Blue → red thermal ramp (HSL 240° → 0°). */
function thermalRamp(value: number, min: number, max: number, out: THREE.Color) {
  const t = max > min ? (value - min) / (max - min) : 0.5
  out.setHSL((1 - t) * 0.667, 1.0, 0.5)
}

const FACE_PALETTE: Record<string, THREE.Color> = {
  V:     new THREE.Color(0x8899aa),   // grey   — interior volume
  S_top: new THREE.Color(0x3399ff),   // blue   — top surface
  S_bot: new THREE.Color(0xff7733),   // orange — bottom surface
}

function faceColor(tag: string, out: THREE.Color) {
  if (tag in FACE_PALETTE) {
    out.copy(FACE_PALETTE[tag])
  } else if (tag.startsWith('S_side')) {
    out.setHex(0x44cc88)   // green — side surfaces
  } else if (tag.startsWith('E_')) {
    out.setHex(0xbb55ff)   // purple — edges
  } else {
    out.setHex(0xaaaaaa)
  }
}

/** Build a Float32Array of RGB colours for the given mode. */
function buildColors(
  nodes:     ThermalNode[],
  mode:      PcColorMode,
): Float32Array {
  const colors = new Float32Array(nodes.length * 3)
  const c      = new THREE.Color()

  let rng: { min: number; max: number } | undefined
  if (mode === 'delta_T') rng = nodeRange(nodes, 'delta_T_c')
  if (mode === 'T_max')   rng = nodeRange(nodes, 'T_max_c')
  if (mode === 'T_min')   rng = nodeRange(nodes, 'T_min_c')

  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]
    switch (mode) {
      case 'body':    c.setHSL(bodyHue(n.body_name), 0.72, 0.55);                 break
      case 'delta_T': thermalRamp(n.delta_T_c, rng!.min, rng!.max, c);            break
      case 'T_max':   thermalRamp(n.T_max_c,   rng!.min, rng!.max, c);            break
      case 'T_min':   thermalRamp(n.T_min_c,   rng!.min, rng!.max, c);            break
      case 'face_tag':faceColor(n.face_tag, c);                                   break
    }
    colors[i * 3]     = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
  }
  return colors
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function PointCloudLayer() {
  const { pcNodes, pcVisible, pcColorMode, pcPointSize } = useSimStore()

  const geoRef    = useRef<THREE.BufferGeometry>(null)
  const pointsRef = useRef<THREE.Points>(null)

  // Build position buffer once (node positions never change).
  // Coordinate convention (confirmed from gltf_convertor and rpim_pc source):
  //   thermal x_mm → Three.js X  (in-plane horizontal)
  //   thermal y_mm → Three.js Y  (in-plane depth)
  //   thermal z_mm → Three.js Z  (height: 0 = PCB top, + = above, − = below)
  // Direct 1-to-1 mapping — no axis swap required.
  const positions = useMemo<Float32Array>(() => {
    const buf = new Float32Array(pcNodes.length * 3)
    for (let i = 0; i < pcNodes.length; i++) {
      const n      = pcNodes[i]
      buf[i * 3]   = n.x_mm   // Three.js X
      buf[i * 3+1] = n.y_mm   // Three.js Y
      buf[i * 3+2] = n.z_mm   // Three.js Z
    }
    return buf
  }, [pcNodes])

  // Upload positions to geometry when nodes change
  useEffect(() => {
    const geo = geoRef.current
    if (!geo || pcNodes.length === 0) return
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.computeBoundingSphere()
  }, [pcNodes, positions])

  // Recompute and upload colours when mode or nodes change
  useEffect(() => {
    const geo = geoRef.current
    if (!geo || pcNodes.length === 0) return
    const colors = buildColors(pcNodes, pcColorMode)
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.attributes.color.needsUpdate = true
  }, [pcNodes, pcColorMode])

  // Visibility toggle
  useEffect(() => {
    if (pointsRef.current) pointsRef.current.visible = pcVisible
  }, [pcVisible])

  if (pcNodes.length === 0) return null

  return (
    <points ref={pointsRef} visible={pcVisible}>
      <bufferGeometry ref={geoRef} />
      <pointsMaterial
        vertexColors
        size={pcPointSize}
        sizeAttenuation={false}
        depthWrite={false}
        depthTest={false}   // always render on top — nodes inside PCB geometry are visible
        transparent
        opacity={0.9}
      />
    </points>
  )
}

// ─── Legend data (exported for Toolbar use) ───────────────────────────────────

export const PC_COLOR_MODE_LABELS: Record<PcColorMode, string> = {
  body:     'Body',
  delta_T:  'ΔT',
  T_max:    'T max',
  T_min:    'T min',
  face_tag: 'Face',
}
