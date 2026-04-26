/**
 * ViewportLegend.tsx
 *
 * Semi-transparent colour legend overlaid in the bottom-left corner of the 3D
 * viewport.  Rendered as plain HTML (absolute-positioned, outside <Canvas>) so
 * it is always crisp regardless of WebGL anti-aliasing.
 *
 * Shows 5 labelled ticks: min · 25% · 50% · 75% · max.
 * Only visible when a meaningful result dataset is active.
 */

import { useMemo } from 'react'
import { useSimStore, type PcColorMode } from '../stores/simStore'
import { PC_COLOR_MODE_LABELS } from './PointCloudLayer'

// ─── Legend configuration per colour mode ────────────────────────────────────

interface LegendConfig {
  label:    string                // e.g. "ΔT"
  unit:     string                // e.g. "°C"
  gradient: string                // CSS linear-gradient (left → right)
  min:      number
  max:      number
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtNum(v: number, unit: string): string {
  const abs = Math.abs(v)
  let s: string
  if (unit === 'MPa' && abs < 0.01) {
    s = v.toExponential(1)
  } else if (abs >= 1000) {
    s = `${(v / 1000).toFixed(1)}k`
  } else if (abs < 10) {
    s = v.toFixed(2)
  } else {
    s = v.toFixed(1)
  }
  return `${s} ${unit}`
}

/** Five evenly spaced tick values: min, 25%, 50%, 75%, max. */
function ticks(min: number, max: number): number[] {
  return [0, 0.25, 0.5, 0.75, 1].map((f) => min + f * (max - min))
}

// ─── Legend bar component ─────────────────────────────────────────────────────

function LegendBar({ cfg }: { cfg: LegendConfig }) {
  const tickVals = useMemo(() => ticks(cfg.min, cfg.max), [cfg.min, cfg.max])

  return (
    <div className="flex flex-col gap-1">
      {/* Label */}
      <div className="text-white/55 text-[10px] font-medium uppercase tracking-wider">
        {cfg.label}
      </div>

      {/* Gradient bar */}
      <div
        className="h-3 w-44 rounded"
        style={{ background: cfg.gradient }}
      />

      {/* Tick marks + labels */}
      <div className="relative w-44 h-3">
        {tickVals.map((v, i) => {
          const pct = i * 25   // 0, 25, 50, 75, 100
          return (
            <div
              key={i}
              className="absolute flex flex-col items-center"
              style={{ left: `${pct}%`, transform: 'translateX(-50%)' }}
            >
              {/* tick line */}
              <div className="w-px h-1.5 bg-white/40" />
              {/* tick value */}
              <span
                className="text-white/60 text-[9px] tabular-nums whitespace-nowrap mt-0.5"
                style={{
                  // Keep first and last ticks from clipping outside the bar
                  transform: i === 0 ? 'translateX(4px)' : i === 4 ? 'translateX(-4px)' : 'none',
                }}
              >
                {fmtNum(v, cfg.unit)}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function ViewportLegend() {
  const {
    pcVisible, pcColorMode,
    pcNodes, traceNodes, creepNodes,
    pcThermalRange,
  } = useSimStore()

  // Determine which legend to show
  const legendCfg = useMemo<LegendConfig | null>(() => {
    if (!pcVisible) return null

    const mode: PcColorMode = pcColorMode

    // Thermal modes — need computed range from PointCloudLayer
    if (mode === 'delta_T' || mode === 'T_max' || mode === 'T_min') {
      if (!pcThermalRange || pcNodes.length === 0) return null
      return {
        label:    PC_COLOR_MODE_LABELS[mode],
        unit:     '°C',
        gradient: 'linear-gradient(to right, #0000ff, #00ffff, #00ff00, #ffff00, #ff0000)',
        min:      pcThermalRange.min,
        max:      pcThermalRange.max,
      }
    }

    // Metal fraction
    if (mode === 'metal_fraction') {
      if (traceNodes.length === 0) return null
      return {
        label:    'Metal Fraction',
        unit:     '',
        gradient: 'linear-gradient(to right, #0000ff, #ff0000)',
        min:      0,
        max:      1,
      }
    }

    // Displacement magnitude
    if (mode === 'displacement_mag') {
      if (creepNodes.length === 0) return null
      const max = creepNodes.reduce((m, n) => Math.max(m, n.mag_um), 1e-9)
      return {
        label:    'Displacement',
        unit:     'µm',
        gradient: 'linear-gradient(to right, #0000ff, #00ffff, #00ff00, #ffff00, #ff0000)',
        min:      0,
        max,
      }
    }

    // Creep energy density (ΔW)
    if (mode === 'creep_energy') {
      if (creepNodes.length === 0) return null
      const dwVals = creepNodes.map((n) => n.dw_mpa).filter((v) => v > 1e-11)
      if (dwVals.length === 0) return null
      return {
        label:    'ΔW',
        unit:     'MPa',
        gradient: 'linear-gradient(to right, #a855f7, #ec4899, #f97316, #eab308)',
        min:      Math.min(...dwVals),
        max:      Math.max(...dwVals),
      }
    }

    // body / face_tag — no numeric legend
    return null
  }, [pcVisible, pcColorMode, pcThermalRange, pcNodes, traceNodes, creepNodes])

  if (!legendCfg) return null

  return (
    <div
      className="absolute bottom-10 left-4 z-20 pointer-events-none
                 bg-[#0d0d1a]/75 backdrop-blur-sm border border-white/10
                 rounded-lg px-3 py-2.5 shadow-xl"
      style={{ minWidth: 180 }}
    >
      <LegendBar cfg={legendCfg} />
    </div>
  )
}
