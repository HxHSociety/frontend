import { useState, useRef, useEffect, useCallback } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { useSimStore } from '../stores/simStore'
import {
  MATERIAL_LIBRARY,
  MAT_CATEGORY_BG,
  MAT_CATEGORY_COLOR,
  groupBodiesByMaterial,
  type MaterialProps,
  type RpimBodyEntry,
} from '../data/materialLibrary'

// ─── Inline icons ─────────────────────────────────────────────────────────────

const LayersIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <polygon points="12 2 2 7 12 12 22 7 12 2"/>
    <polyline points="2 17 12 22 22 17"/>
    <polyline points="2 12 12 17 22 12"/>
  </svg>
)
const ChipIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <rect x="7" y="7" width="10" height="10" rx="1"/>
    <path d="M9 7V4M12 7V4M15 7V4M9 17v3M12 17v3M15 17v3M7 9H4M7 12H4M7 15H4M17 9h3M17 12h3M17 15h3"/>
  </svg>
)
const MapIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/>
    <line x1="8" y1="2" x2="8" y2="18"/>
    <line x1="16" y1="6" x2="16" y2="22"/>
  </svg>
)
const ChevronDownIcon = ({ open }: { open: boolean }) => (
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
    style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}>
    <polyline points="6 9 12 15 18 9"/>
  </svg>
)

// ─── Prop row ─────────────────────────────────────────────────────────────────

function PropRow({ label, value, unit }: { label: string; value: string | number; unit?: string }) {
  const v = typeof value === 'number'
    ? (Math.abs(value) >= 1e4 || (Math.abs(value) < 0.001 && value !== 0))
      ? value.toExponential(3)
      : value.toLocaleString(undefined, { maximumSignificantDigits: 5 })
    : value
  return (
    <div className="flex justify-between items-baseline py-0.5 border-b border-white/5 last:border-0">
      <span className="text-white/45 text-[10px] leading-snug">{label}</span>
      <span className="text-white/80 text-[10px] tabular-nums ml-2">
        {v}{unit && <span className="text-white/35 ml-0.5">{unit}</span>}
      </span>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true)
  return (
    <div className="mb-2">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 w-full px-3 py-1 text-[10px] uppercase tracking-wider text-white/40 hover:text-white/60 transition-colors"
      >
        <ChevronDownIcon open={open} />
        {title}
      </button>
      {open && <div className="px-3">{children}</div>}
    </div>
  )
}

// ─── Trace map canvas ─────────────────────────────────────────────────────────

interface TraceNode { x: number; y: number; z: number; metal_fraction: number }

function TraceMapCanvas({ nodes }: { nodes: TraceNode[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || nodes.length === 0) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const W = canvas.width
    const H = canvas.height

    // Compute XY extents
    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity
    for (const n of nodes) {
      if (n.x < xMin) xMin = n.x
      if (n.x > xMax) xMax = n.x
      if (n.y < yMin) yMin = n.y
      if (n.y > yMax) yMax = n.y
    }
    const xRange = xMax - xMin || 1
    const yRange = yMax - yMin || 1
    const pad = 8
    const scale = Math.min((W - pad * 2) / xRange, (H - pad * 2) / yRange)

    ctx.fillStyle = '#0d0d1a'
    ctx.fillRect(0, 0, W, H)

    for (const n of nodes) {
      const px = pad + (n.x - xMin) * scale
      const py = H - pad - (n.y - yMin) * scale   // flip Y
      const mf = Math.max(0, Math.min(1, n.metal_fraction))

      // Colour: FR4 = dark blue/grey, Copper = warm orange
      const r = Math.round(251 * mf + 30 * (1 - mf))
      const g = Math.round(146 * mf + 40 * (1 - mf))
      const b = Math.round(12  * mf + 80 * (1 - mf))
      ctx.fillStyle = `rgba(${r},${g},${b},0.85)`
      ctx.fillRect(px - 0.5, py - 0.5, 1.5, 1.5)
    }

    // Legend
    const lgW = 60, lgH = 8
    const lgX = W - lgW - 6, lgY = H - lgH - 4
    const grad = ctx.createLinearGradient(lgX, 0, lgX + lgW, 0)
    grad.addColorStop(0, 'rgb(30,40,80)')
    grad.addColorStop(1, 'rgb(251,146,12)')
    ctx.fillStyle = grad
    ctx.fillRect(lgX, lgY, lgW, lgH)
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.font = '7px monospace'
    ctx.fillText('FR4', lgX, lgY - 2)
    ctx.fillText('Cu', lgX + lgW - 12, lgY - 2)
  }, [nodes])

  if (nodes.length === 0) return null

  return (
    <canvas
      ref={canvasRef}
      width={220}
      height={160}
      className="rounded border border-white/10 w-full"
      style={{ imageRendering: 'pixelated' }}
    />
  )
}

// ─── Material detail panel ────────────────────────────────────────────────────

function MaterialDetail({
  mat,
  bodies,
  pcprepPath,
}: {
  mat: MaterialProps
  bodies: RpimBodyEntry[]
  pcprepPath: string | null
}) {
  const [traceNodes, setTraceNodes]   = useState<TraceNode[]>([])
  const [traceLoading, setTraceLoading] = useState(false)
  const [traceError, setTraceError]   = useState<string | null>(null)
  const [showTrace, setShowTrace]     = useState(false)

  const loadTraceMap = useCallback(async () => {
    if (!pcprepPath) return
    setTraceLoading(true)
    setTraceError(null)
    try {
      const data = await invoke<TraceNode[]>('read_trace_map', { pcprepPath })
      setTraceNodes(data)
      setShowTrace(true)
    } catch (err) {
      setTraceError(String(err))
    } finally {
      setTraceLoading(false)
    }
  }, [pcprepPath])

  const isSolder    = mat.category === 'solder'
  // FR4 (id 1) is the PCB base material — it owns the trace map because
  // PCB bodies are assigned material_id 1 in both default and rpim_pc configs.
  const isPcbMat    = mat.id === 1

  // Auto-load the trace map whenever pcprepPath becomes available for FR4
  useEffect(() => {
    if (isPcbMat && pcprepPath && traceNodes.length === 0 && !traceLoading) {
      void loadTraceMap()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPcbMat, pcprepPath])

  return (
    <div className="flex-1 overflow-y-auto text-xs">
      {/* Header */}
      <div className="px-3 pt-3 pb-2 border-b border-white/10">
        <div className="flex items-center gap-2 mb-1">
          <span className="font-semibold text-white text-sm">{mat.name}</span>
          <span
            className={`text-[9px] px-1.5 py-0.5 rounded border font-medium uppercase tracking-wide ${MAT_CATEGORY_BG[mat.category]}`}
          >
            {mat.category}
          </span>
        </div>
        <div className="text-white/35 text-[10px]">Material ID: {mat.id}</div>
      </div>

      {/* Bodies assigned to this material */}
      <Section title={`Bodies (${bodies.length})`}>
        {bodies.length === 0 ? (
          <p className="text-white/30 text-[10px] py-1">No bodies assigned.</p>
        ) : (
          <div className="flex flex-col gap-0.5">
            {bodies.map((b) => (
              <div key={b.name} className="flex items-center justify-between py-0.5">
                <span className="text-white/70 truncate max-w-[120px]" title={b.name}>{b.name}</span>
                {b.total_nodes > 0 && (
                  <span className="text-white/30 text-[9px] tabular-nums shrink-0">
                    {b.total_nodes.toLocaleString()} nodes
                  </span>
                )}
              </div>
            ))}
            {bodies.every((b) => b.total_nodes === 0) && (
              <p className="text-white/25 text-[9px] mt-0.5">
                Node counts shown after point cloud generation.
              </p>
            )}
          </div>
        )}
      </Section>

      {/* Structural properties */}
      <Section title="Structural">
        <PropRow label="Density"  value={mat.density_kg_m3}  unit="kg/m³" />
        <PropRow label="E_x"      value={mat.ex_gpa}          unit="GPa" />
        {(mat.ey_gpa !== mat.ex_gpa || mat.ez_gpa !== mat.ex_gpa) && (
          <>
            <PropRow label="E_y"  value={mat.ey_gpa}          unit="GPa" />
            <PropRow label="E_z"  value={mat.ez_gpa}          unit="GPa" />
          </>
        )}
        <PropRow label="ν_xy"     value={mat.nu_xy} />
        <PropRow label="G"        value={mat.g_gpa}            unit="GPa" />
        <PropRow label="CTE_x"    value={mat.cte_x_ppm_k}     unit="ppm/K" />
        {mat.cte_z_ppm_k !== mat.cte_x_ppm_k && (
          <PropRow label="CTE_z"  value={mat.cte_z_ppm_k}     unit="ppm/K" />
        )}
      </Section>

      {/* Thermal properties */}
      <Section title="Thermal">
        <PropRow label="Conductivity k" value={mat.k_w_mk}    unit="W/m·K" />
        <PropRow label="Heat capacity"  value={mat.cp_j_kgk}  unit="J/kg·K" />
      </Section>

      {/* Electrical */}
      {(mat.conductivity_s_m > 0 || mat.er !== 1 || mat.loss_tangent > 0) && (
        <Section title="Electrical">
          {mat.conductivity_s_m > 0 && (
            <PropRow label="Conductivity σ" value={mat.conductivity_s_m} unit="S/m" />
          )}
          {mat.er !== 1 && <PropRow label="Rel. permittivity εᵣ" value={mat.er} />}
          {mat.loss_tangent > 0 && <PropRow label="Loss tangent" value={mat.loss_tangent} />}
        </Section>
      )}

      {/* Anand / Darveaux — solder only */}
      {isSolder && mat.anand_s0_mpa > 0 && (
        <Section title="Anand Viscoplasticity">
          <PropRow label="s₀"   value={mat.anand_s0_mpa}   unit="MPa" />
          <PropRow label="Q/R"  value={mat.anand_q_r_k}    unit="K" />
          <PropRow label="A"    value={mat.anand_a_s}       unit="s⁻¹" />
          <PropRow label="ξ"    value={mat.anand_xi} />
          <PropRow label="m"    value={mat.anand_m} />
          <PropRow label="h₀"   value={mat.anand_h0_mpa}   unit="MPa" />
          <PropRow label="ŝ"    value={mat.anand_shat_mpa} unit="MPa" />
          <PropRow label="n"    value={mat.anand_n} />
          <PropRow label="a"    value={mat.anand_a} />
        </Section>
      )}
      {isSolder && mat.darveaux_k1 > 0 && (
        <Section title="Darveaux (Nf model)">
          <PropRow label="K₁"   value={mat.darveaux_k1} />
          <PropRow label="K₂"   value={mat.darveaux_k2} />
          <PropRow label="K₃"   value={mat.darveaux_k3} />
          <PropRow label="K₄"   value={mat.darveaux_k4} />
          <p className="text-white/25 text-[9px] mt-1 leading-relaxed">
            N_a = K₁ · ΔW^K₂ · e^(K₃/kT)<br />
            N_f = N_a + K₄ · (Ā/da_dn)
          </p>
        </Section>
      )}

      {/* PCB trace map — shown on FR4 (material_id 1) because PCB bodies are
          assigned FR4 as their base material.  Each node has a metal_fraction
          (0 = pure FR4 substrate, 1 = pure copper trace) read from the .pcprep
          file written by rpim_pc. */}
      {isPcbMat && (
        <Section title="PCB Trace Map  (Cu / FR4 distribution)">
          {!pcprepPath ? (
            <p className="text-white/25 text-[9px] py-1 leading-relaxed">
              Run <span className="text-white/45">Point Clouds → Generate…</span> to
              plot the copper / FR4 fraction at every PCB node.
            </p>
          ) : traceLoading ? (
            <div className="flex items-center gap-1.5 py-1 text-white/40 text-[9px]">
              <MapIcon />
              Loading trace map…
            </div>
          ) : traceError ? (
            <div className="py-1">
              <p className="text-red-400/70 text-[9px]">{traceError}</p>
              <button
                onClick={() => void loadTraceMap()}
                className="mt-1 text-white/40 hover:text-white/70 text-[9px] transition-colors"
              >
                ↺ Retry
              </button>
            </div>
          ) : traceNodes.length > 0 ? (
            <div className="py-1">
              <div className="flex justify-between items-center mb-1.5">
                <span className="text-white/40 text-[9px]">
                  {traceNodes.length.toLocaleString()} nodes
                </span>
                <button
                  onClick={() => void loadTraceMap()}
                  className="text-white/30 hover:text-white/60 text-[9px] transition-colors"
                  title="Reload trace map"
                >
                  ↺ Reload
                </button>
              </div>
              <TraceMapCanvas nodes={traceNodes} />
            </div>
          ) : null}
        </Section>
      )}
    </div>
  )
}

// ─── Material Browser (main panel) ────────────────────────────────────────────

export default function MaterialBrowser() {
  const rpimConfig  = useSimStore((s) => s.rpimConfig)
  const pcprepPath  = useSimStore((s) => s.pcprepPath)

  const [selectedId, setSelectedId] = useState<number>(1)

  const byMaterial  = rpimConfig ? groupBodiesByMaterial(rpimConfig.bodies) : {}
  const selectedMat = MATERIAL_LIBRARY.find((m) => m.id === selectedId)!
  const assignedBodies: RpimBodyEntry[] = byMaterial[selectedId] ?? []

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-white/10 shrink-0">
        <ChipIcon />
        <span className="text-white/60 text-xs font-medium">Materials</span>
        {rpimConfig && (
          <span className="ml-auto text-white/25 text-[9px]">
            {rpimConfig.bodies.length} bodies
          </span>
        )}
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Left: material list */}
        <div className="w-28 shrink-0 border-r border-white/10 flex flex-col overflow-y-auto">
          {MATERIAL_LIBRARY.map((mat) => {
            const count = (byMaterial[mat.id] ?? []).length
            const isSelected = mat.id === selectedId
            return (
              <button
                key={mat.id}
                onClick={() => setSelectedId(mat.id)}
                className={`text-left px-2 py-2 border-b border-white/5 transition-colors flex flex-col gap-0.5 ${
                  isSelected
                    ? 'bg-white/10 border-l-2 border-l-violet-400'
                    : 'hover:bg-white/5'
                }`}
              >
                {/* Color strip */}
                <div className="flex items-center gap-1.5">
                  <div
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: MAT_CATEGORY_COLOR[mat.category] }}
                  />
                  <span className={`text-[11px] font-medium truncate ${isSelected ? 'text-white' : 'text-white/65'}`}>
                    {mat.name}
                  </span>
                </div>
                {/* Category + body count */}
                <div className="flex items-center justify-between pl-3.5">
                  <span className="text-[9px] text-white/30 capitalize">{mat.category}</span>
                  {count > 0 && (
                    <span className="text-[9px] text-white/40 tabular-nums">{count}</span>
                  )}
                </div>
              </button>
            )
          })}

          {/* Info footer */}
          <div className="mt-auto px-2 py-2 border-t border-white/5">
            <div className="flex items-center gap-1 mb-1">
              <LayersIcon />
              <span className="text-white/25 text-[9px]">Legend</span>
            </div>
            {(['dielectric', 'conductor', 'solder', 'component'] as const).map((cat) => (
              <div key={cat} className="flex items-center gap-1 py-0.5">
                <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: MAT_CATEGORY_COLOR[cat] }} />
                <span className="text-white/25 text-[9px] capitalize">{cat}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right: detail */}
        <MaterialDetail
          key={selectedId}
          mat={selectedMat}
          bodies={assignedBodies}
          pcprepPath={pcprepPath}
        />
      </div>
    </div>
  )
}
