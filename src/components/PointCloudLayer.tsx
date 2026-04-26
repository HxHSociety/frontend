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
import type { ThermalNode, TraceNode, CreepNode, PcColorMode } from '../stores/simStore'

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

/** Build a Float32Array of RGB colours for the given thermal mode. */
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
                       if (n.body_name.startsWith('PCB_')) c.setHex(0xffffff);
                       break
      case 'delta_T':  thermalRamp(n.delta_T_c, rng.min, rng.max, c);    break
      case 'T_max':    thermalRamp(n.T_max_c,   rng.min, rng.max, c);    break
      case 'T_min':    thermalRamp(n.T_min_c,   rng.min, rng.max, c);    break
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
    const mf = Math.max(0, Math.min(1, nodes[i].metal_fraction))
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
  const dwVals = nodes.map((n) => n.dw_mpa).filter((v) => v > 1e-11)
  const minDw = dwVals.length > 0 ? Math.min(...dwVals) : 0
  const maxDw = dwVals.length > 0 ? Math.max(...dwVals) : 1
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

// ─── Component ────────────────────────────────────────────────────────────────

export default function PointCloudLayer() {
  const {
    pcNodes, traceNodes, creepNodes, pcVisible, pcColorMode, pcPointSize,
    setPcThermalRange,
  } = useSimStore()

  const geoRef    = useRef<THREE.BufferGeometry>(null)
  const pointsRef = useRef<THREE.Points>(null)

  const isMetalMode = pcColorMode === 'metal_fraction'
  const isCreepMode = pcColorMode === 'creep_energy' || pcColorMode === 'displacement_mag'

  // ── Thermal range (only used for non-metal, non-creep thermal modes) ─────
  const thermalRange = useMemo(() => {
    if (isMetalMode || isCreepMode || pcNodes.length === 0 ||
        pcColorMode === 'body' || pcColorMode === 'face_tag') {
      return { min: 0, max: 1, note: '' }
    }
    const field =
      pcColorMode === 'delta_T' ? 'delta_T_c' :
      pcColorMode === 'T_max'   ? 'T_max_c'   : 'T_min_c'
    return smartNodeRange(pcNodes, field)
  }, [pcNodes, pcColorMode, isMetalMode, isCreepMode])

  // Publish range to Toolbar legend
  useEffect(() => {
    if (!isMetalMode && !isCreepMode &&
        pcColorMode !== 'body' && pcColorMode !== 'face_tag') {
      setPcThermalRange(thermalRange)
    } else {
      setPcThermalRange(null)
    }
  }, [thermalRange, pcColorMode, isMetalMode, isCreepMode, setPcThermalRange])

  // ── Active node set ───────────────────────────────────────────────────────
  const renderNodes = useMemo<ThermalNode[]>(() => pcNodes, [pcNodes])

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
    const buf = new Float32Array(renderNodes.length * 3)
    for (let i = 0; i < renderNodes.length; i++) {
      buf[i * 3] = renderNodes[i].x_mm; buf[i * 3+1] = renderNodes[i].y_mm; buf[i * 3+2] = renderNodes[i].z_mm
    }
    return buf
  }, [isMetalMode, isCreepMode, traceNodes, creepNodes, renderNodes])

  // ── Upload positions ──────────────────────────────────────────────────────
  useEffect(() => {
    const geo = geoRef.current
    const count = isMetalMode ? traceNodes.length
                : isCreepMode ? creepNodes.length
                : renderNodes.length
    if (!geo || count === 0) return
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.computeBoundingSphere()
  }, [isMetalMode, isCreepMode, traceNodes, creepNodes, renderNodes, positions])

  // ── Build and upload colours ──────────────────────────────────────────────
  useEffect(() => {
    const geo = geoRef.current
    const count = isMetalMode ? traceNodes.length
                : isCreepMode ? creepNodes.length
                : renderNodes.length
    if (!geo || count === 0) return

    let colors: Float32Array
    if (isMetalMode) {
      colors = buildMetalColors(traceNodes)
    } else if (pcColorMode === 'displacement_mag') {
      colors = buildDispColors(creepNodes).colors
    } else if (pcColorMode === 'creep_energy') {
      colors = buildCreepColors(creepNodes).colors
    } else {
      colors = buildColors(renderNodes, pcColorMode, thermalRange)
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.attributes.color.needsUpdate = true
  }, [isMetalMode, isCreepMode, traceNodes, creepNodes, renderNodes, pcColorMode, thermalRange])

  // ── Visibility ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (pointsRef.current) pointsRef.current.visible = pcVisible
  }, [pcVisible])

  const hasNodes = isMetalMode ? traceNodes.length > 0
                 : isCreepMode ? creepNodes.length > 0
                 : renderNodes.length > 0
  if (!hasNodes) return null

  return (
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
  body:             'Body',
  delta_T:          'ΔT',
  T_max:            'T max',
  T_min:            'T min',
  face_tag:         'Face',
  metal_fraction:   'Metal',
  creep_energy:     'ΔW',
  displacement_mag: 'Disp',
}
