/**
 * parseThermalCsv.ts
 *
 * Parses thermal_summary.csv produced by the RPIM thermal solver.
 *
 * Expected header:
 *   node_id,body_name,face_tag,x_mm,y_mm,z_mm,T_min_c,T_max_c,delta_T_c
 */

export interface ThermalNode {
  node_id:   number
  body_name: string
  face_tag:  string
  x_mm:      number
  y_mm:      number
  z_mm:      number
  T_min_c:   number
  T_max_c:   number
  delta_T_c: number
}

export function parseThermalCsv(text: string): ThermalNode[] {
  const lines = text.split('\n')
  if (lines.length < 2) return []

  // Find column indices from header (robust to column order changes)
  const header = lines[0].trim().split(',')
  const idx = (name: string) => {
    const i = header.indexOf(name)
    if (i === -1) throw new Error(`thermal_summary.csv: missing column "${name}"`)
    return i
  }

  const iId      = idx('node_id')
  const iBody    = idx('body_name')
  const iFace    = idx('face_tag')
  const iX       = idx('x_mm')
  const iY       = idx('y_mm')
  const iZ       = idx('z_mm')
  const iTmin    = idx('T_min_c')
  const iTmax    = idx('T_max_c')
  const iDeltaT  = idx('delta_T_c')

  const nodes: ThermalNode[] = []

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue

    const cols = line.split(',')
    if (cols.length < header.length) continue

    nodes.push({
      node_id:   parseInt(cols[iId],  10),
      body_name: cols[iBody],
      face_tag:  cols[iFace],
      x_mm:      parseFloat(cols[iX]),
      y_mm:      parseFloat(cols[iY]),
      z_mm:      parseFloat(cols[iZ]),
      T_min_c:   parseFloat(cols[iTmin]),
      T_max_c:   parseFloat(cols[iTmax]),
      delta_T_c: parseFloat(cols[iDeltaT]),
    })
  }

  return nodes
}

/** Range statistics over a set of thermal nodes for a given scalar field. */
export function nodeRange(
  nodes: ThermalNode[],
  field: 'T_min_c' | 'T_max_c' | 'delta_T_c',
): { min: number; max: number } {
  if (nodes.length === 0) return { min: 0, max: 1 }
  let min =  Infinity
  let max = -Infinity
  for (const n of nodes) {
    const v = n[field]
    if (v < min) min = v
    if (v > max) max = v
  }
  return { min, max }
}

/**
 * Smart range for thermal colour mapping.
 *
 * PCB S_top / S_bot nodes are Dirichlet-prescribed (pinned to the chamber BC),
 * so they always span the full cycle range (-55 → +125 °C for TC-B) with zero
 * spatial variation. Including them would compress the entire interesting
 * component-level variation into a sliver of the colour ramp.
 *
 * Strategy:
 *  1. Try "free" nodes only: exclude PCB Dirichlet face nodes (S_top / S_bot)
 *     and adiabatic edge nodes (E_*) — these have no useful spatial signal.
 *  2. If no free nodes remain, fall back to percentile clamping on all nodes
 *     (2nd – 98th percentile) to at least reduce outlier dominance.
 *  3. If range is degenerate (max ≤ min + 0.1 °C), widen by ±1 °C so the
 *     ramp always renders something visible.
 */
export function smartNodeRange(
  nodes: ThermalNode[],
  field: 'T_min_c' | 'T_max_c' | 'delta_T_c',
): { min: number; max: number; note: string } {
  // Nodes that carry real spatial information (component bodies, interior PCB)
  const freeNodes = nodes.filter(
    (n) =>
      !n.face_tag.startsWith('S_top') &&
      !n.face_tag.startsWith('S_bot') &&
      !n.face_tag.startsWith('E_'),
  )

  const source = freeNodes.length > 0 ? freeNodes : nodes

  // Collect and sort values for percentile trimming
  const vals = source.map((n) => n[field]).sort((a, b) => a - b)
  const lo   = vals[Math.floor(0.02 * vals.length)]
  const hi   = vals[Math.floor(0.98 * vals.length)]

  const min = lo
  const max = hi > lo + 0.1 ? hi : lo + 1   // guard degenerate range

  const note = freeNodes.length > 0
    ? `${freeNodes.length.toLocaleString()} free nodes`
    : `all nodes (percentile)`

  return { min, max, note }
}

/** Stable deterministic hue [0,1] from a string (djb2 hash). */
export function bodyHue(name: string): number {
  let h = 5381
  for (let i = 0; i < name.length; i++) {
    h = (h * 33) ^ name.charCodeAt(i)
  }
  return (Math.abs(h) % 360) / 360
}
