import { useState, useRef, useEffect, useCallback } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { useSimStore, type TraceNode } from '../stores/simStore'
import {
  MATERIAL_LIBRARY,
  MAT_CATEGORY_BG,
  MAT_CATEGORY_COLOR,
  groupBodiesByMaterial,
  type MaterialProps,
  type RpimBodyEntry,
} from '../data/materialLibrary'

// ─── Editable prop row ────────────────────────────────────────────────────────
// Shows a numeric value; switches to an <input> in edit mode.

function EditablePropRow({
  label, value, unit, editMode, field,
  onChange,
}: {
  label: string; value: number; unit?: string
  editMode: boolean; field: string
  onChange: (field: string, v: number) => void
}) {
  const formatted = (Math.abs(value) >= 1e4 || (Math.abs(value) < 0.001 && value !== 0))
    ? value.toExponential(3)
    : value.toLocaleString(undefined, { maximumSignificantDigits: 5 })

  return (
    <div className="flex justify-between items-baseline py-0.5 border-b border-white/5 last:border-0">
      <span className="text-white/45 text-[10px] leading-snug">{label}</span>
      {editMode ? (
        <input
          type="number"
          defaultValue={value}
          step="any"
          onBlur={(e) => { const n = parseFloat(e.target.value); if (!isNaN(n)) onChange(field, n) }}
          className="w-28 bg-[#0f0f1a] border border-violet-500/40 rounded px-1.5 py-0 text-[10px]
                     text-white tabular-nums text-right focus:outline-none focus:border-violet-400"
        />
      ) : (
        <span className="text-white/80 text-[10px] tabular-nums ml-2">
          {formatted}{unit && <span className="text-white/35 ml-0.5">{unit}</span>}
        </span>
      )}
    </div>
  )
}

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
// (Reserved for future read-only display; currently superseded by epr())
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function _PropRow({ label, value, unit }: { label: string; value: string | number; unit?: string }) {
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

function TraceMapCanvas({ nodes }: { nodes: TraceNode[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || nodes.length === 0) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const W = canvas.width
    const H = canvas.height

    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity
    for (const n of nodes) {
      if (n.x < xMin) xMin = n.x; if (n.x > xMax) xMax = n.x
      if (n.y < yMin) yMin = n.y; if (n.y > yMax) yMax = n.y
    }
    const pad   = 8
    const scale = Math.min((W - pad * 2) / (xMax - xMin || 1), (H - pad * 2) / (yMax - yMin || 1))

    ctx.fillStyle = '#0d0d1a'
    ctx.fillRect(0, 0, W, H)

    for (const n of nodes) {
      const px = pad + (n.x - xMin) * scale
      const py = H - pad - (n.y - yMin) * scale
      const mf = Math.max(0, Math.min(1, n.metalFraction))
      const r  = Math.round(251 * mf + 30  * (1 - mf))
      const g  = Math.round(146 * mf + 40  * (1 - mf))
      const b  = Math.round( 12 * mf + 80  * (1 - mf))
      ctx.fillStyle = `rgba(${r},${g},${b},0.85)`
      ctx.fillRect(px - 0.5, py - 0.5, 1.5, 1.5)
    }

    // Legend bar
    const lgW = 60, lgH = 8, lgX = W - lgW - 6, lgY = H - lgH - 4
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
    <canvas ref={canvasRef} width={220} height={160}
      className="rounded border border-white/10 w-full"
      style={{ imageRendering: 'pixelated' }}
    />
  )
}

// ─── Metal mapping panel (dynamic entry created post rpim_pc) ─────────────────
//
// Appears in the sidebar as  PCB_<cvgFileStem>_metalMapping  once a .pcprep
// file is available.  Shows every PCB point-cloud node coloured by
// metal_fraction (0 = FR4, 1 = copper) from the *PCB_POINT_CLOUD section.

function MetalMappingPanel({ name, pcprepPath }: { name: string; pcprepPath: string }) {
  const [nodes,   setNodes]   = useState<TraceNode[]>([])
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState<string | null>(null)

  const setTraceNodes  = useSimStore((s) => s.setTraceNodes)
  const setPcColorMode = useSimStore((s) => s.setPcColorMode)
  const setPcVisible   = useSimStore((s) => s.setPcVisible)
  const pcColorMode    = useSimStore((s) => s.pcColorMode)
  const pcVisible      = useSimStore((s) => s.pcVisible)

  const isPlottedIn3D  = pcColorMode === 'metal_fraction' && pcVisible

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      const loaded = await invoke<TraceNode[]>('read_trace_map', { pcprepPath })
      setNodes(loaded)
      setTraceNodes(loaded)       // push into store so PointCloudLayer can access
    } catch (e) { setError(String(e)) }
    finally   { setLoading(false) }
  }, [pcprepPath, setTraceNodes])

  // Auto-load on mount and whenever the pcprep file changes
  useEffect(() => { void load() }, [load])

  return (
    <div className="flex-1 overflow-y-auto text-xs">
      {/* Header */}
      <div className="px-3 pt-3 pb-2 border-b border-white/10">
        <div className="flex items-start gap-2 mb-1">
          <MapIcon />
          <span className="font-semibold text-white text-[11px] break-all leading-snug">{name}</span>
        </div>
        <div className="text-white/35 text-[10px]">
          Cu / FR4 distribution · auto-generated by rpim_pc
        </div>
      </div>

      <div className="px-3 pt-2 pb-3">
        {loading && (
          <div className="flex items-center gap-1.5 py-2 text-white/40 text-[10px]">
            <MapIcon /> Loading trace map…
          </div>
        )}
        {error && !loading && (
          <div>
            <p className="text-red-400/70 text-[10px] py-1 leading-relaxed">{error}</p>
            <button
              onClick={() => void load()}
              className="text-white/40 hover:text-white/70 text-[9px] transition-colors"
            >↺ Retry</button>
          </div>
        )}
        {!loading && !error && nodes.length > 0 && (
          <>
            <div className="flex justify-between items-center mb-1.5 text-[9px]">
              <span className="text-white/40">{nodes.length.toLocaleString()} PCB nodes</span>
              <button
                onClick={() => void load()}
                className="text-white/30 hover:text-white/60 transition-colors"
                title="Reload"
              >↺ Reload</button>
            </div>
            <TraceMapCanvas nodes={nodes} />
            <p className="mt-2 text-[9px] text-white/25 leading-relaxed">
              Orange = copper trace &nbsp;·&nbsp; Blue = FR4 substrate<br />
              Colour = metal_fraction at each rpim_pc node
            </p>
            {/* Plot in 3D button */}
            <button
              onClick={() => {
                setPcColorMode('metal_fraction')
                setPcVisible(true)
              }}
              className={`mt-3 w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-[10px] font-medium border transition-all ${
                isPlottedIn3D
                  ? 'bg-violet-600/30 border-violet-500/50 text-violet-300'
                  : 'bg-white/5 border-white/15 text-white/60 hover:bg-white/10 hover:text-white/90'
              }`}
              title={isPlottedIn3D
                ? 'Metal mapping is currently shown in the 3D viewport'
                : 'Overlay metal mapping colours on the PCB point cloud in the 3D viewport'}
            >
              {/* 3D scatter icon */}
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" stroke="none">
                <circle cx="4"  cy="4"  r="2.2"/>
                <circle cx="12" cy="3"  r="2.2"/>
                <circle cx="20" cy="5"  r="2.2"/>
                <circle cx="2"  cy="12" r="2.2"/>
                <circle cx="10" cy="11" r="2.2"/>
                <circle cx="18" cy="12" r="2.2"/>
                <circle cx="6"  cy="20" r="2.2"/>
                <circle cx="14" cy="19" r="2.2"/>
                <circle cx="21" cy="20" r="2.2"/>
              </svg>
              {isPlottedIn3D ? '✔ Shown in 3D' : 'Plot in 3D'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}

// ─── Material detail panel ────────────────────────────────────────────────────

function MaterialDetail({
  mat,
  bodies,
}: {
  mat: MaterialProps
  bodies: RpimBodyEntry[]
}) {
  const isSolder = mat.category === 'solder'
  const [editMode, setEditMode] = useState(false)

  // Return undefined (stable primitive) rather than {} (new object every render)
  // to avoid the Zustand getSnapshot infinite-loop warning.
  const overrides     = useSimStore((s) => s.materialOverrides[mat.id])
  const setOverride   = useSimStore((s) => s.setMaterialOverride)
  const clearOverride = useSimStore((s) => s.clearMaterialOverride)
  const isModified    = overrides != null && Object.keys(overrides).length > 0

  // Effective values: base library values merged with user overrides (if any)
  const eff = (overrides ? { ...mat, ...overrides } : mat) as MaterialProps

  function handleChange(field: string, value: number) {
    setOverride(mat.id, { [field]: value } as Partial<MaterialProps>)
  }

  function epr(label: string, value: number, field: keyof MaterialProps, unit?: string) {
    return (
      <EditablePropRow
        key={field}
        label={label} value={value} unit={unit}
        editMode={editMode}
        field={field}
        onChange={(f, v) => handleChange(f, v)}
      />
    )
  }

  function pr(label: string, value: number, unit?: string) {
    const v = (Math.abs(value) >= 1e4 || (Math.abs(value) < 0.001 && value !== 0))
      ? value.toExponential(3)
      : value.toLocaleString(undefined, { maximumSignificantDigits: 5 })
    return (
      <div key={label} className="flex justify-between items-baseline py-0.5 border-b border-white/5 last:border-0">
        <span className="text-white/45 text-[10px] leading-snug">{label}</span>
        <span className="text-white/80 text-[10px] tabular-nums ml-2">
          {v}{unit && <span className="text-white/35 ml-0.5">{unit}</span>}
        </span>
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-y-auto text-xs">
      {/* Header */}
      <div className="px-3 pt-3 pb-2 border-b border-white/10">
        <div className="flex items-center gap-2 mb-1">
          <span className="font-semibold text-white text-sm">{mat.name}</span>
          <span className={`text-[9px] px-1.5 py-0.5 rounded border font-medium uppercase tracking-wide ${MAT_CATEGORY_BG[mat.category]}`}>
            {mat.category}
          </span>
          {isModified && (
            <span className="text-[9px] px-1.5 py-0.5 rounded border font-medium text-amber-300 bg-amber-500/15 border-amber-500/30">
              modified
            </span>
          )}
        </div>
        <div className="flex items-center justify-between">
          <span className="text-white/35 text-[10px]">Material ID: {mat.id}</span>
          <div className="flex items-center gap-1.5">
            {isModified && (
              <button
                onClick={() => { clearOverride(mat.id); setEditMode(false) }}
                className="text-[9px] text-white/30 hover:text-red-400 transition-colors"
                title="Reset to library defaults"
              >
                ↺ Reset
              </button>
            )}
            <button
              onClick={() => setEditMode(!editMode)}
              className={`text-[9px] px-2 py-0.5 rounded transition-colors ${
                editMode
                  ? 'bg-violet-600/30 text-violet-300 border border-violet-500/40'
                  : 'text-white/40 hover:text-white/70 border border-white/15 hover:border-white/30'
              }`}
            >
              {editMode ? '✔ Done' : '✎ Edit'}
            </button>
          </div>
        </div>
        {editMode && (
          <p className="text-amber-400/60 text-[9px] mt-1.5 leading-relaxed">
            Property overrides apply to new simulations.
            {isSolder && ' Darveaux/Anand changes require a solver rebuild.'}
          </p>
        )}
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

      {/* Structural */}
      <Section title="Structural">
        {epr('Density', eff.density_kg_m3, 'density_kg_m3', 'kg/m³')}
        {epr('E_x',     eff.ex_gpa,         'ex_gpa',        'GPa')}
        {(eff.ey_gpa !== eff.ex_gpa || eff.ez_gpa !== eff.ex_gpa || editMode) && (<>
          {epr('E_y',   eff.ey_gpa,         'ey_gpa',        'GPa')}
          {epr('E_z',   eff.ez_gpa,         'ez_gpa',        'GPa')}
        </>)}
        {epr('ν_xy',    eff.nu_xy,          'nu_xy')}
        {epr('G',       eff.g_gpa,          'g_gpa',         'GPa')}
        {epr('CTE_x',   eff.cte_x_ppm_k,   'cte_x_ppm_k',   'ppm/K')}
        {(eff.cte_z_ppm_k !== eff.cte_x_ppm_k || editMode) &&
          epr('CTE_z',  eff.cte_z_ppm_k,   'cte_z_ppm_k',   'ppm/K')}
      </Section>

      {/* Thermal */}
      <Section title="Thermal">
        {epr('Conductivity k', eff.k_w_mk,   'k_w_mk',   'W/m·K')}
        {epr('Heat capacity',  eff.cp_j_kgk, 'cp_j_kgk', 'J/kg·K')}
      </Section>

      {/* Electrical */}
      {(eff.conductivity_s_m > 0 || eff.er !== 1 || eff.loss_tangent > 0) && (
        <Section title="Electrical">
          {eff.conductivity_s_m > 0 && pr('Conductivity σ', eff.conductivity_s_m, 'S/m')}
          {eff.er !== 1           && pr('Rel. permittivity εᵣ', eff.er)}
          {eff.loss_tangent > 0   && pr('Loss tangent', eff.loss_tangent)}
        </Section>
      )}

      {/* Anand / Darveaux — solder only */}
      {isSolder && eff.anand_s0_mpa > 0 && (
        <Section title="Anand Viscoplasticity">
          {epr('s₀',  eff.anand_s0_mpa,   'anand_s0_mpa',   'MPa')}
          {epr('Q/R', eff.anand_q_r_k,    'anand_q_r_k',    'K')}
          {epr('A',   eff.anand_a_s,       'anand_a_s',       's⁻¹')}
          {epr('ξ',   eff.anand_xi,        'anand_xi')}
          {epr('m',   eff.anand_m,         'anand_m')}
          {epr('h₀',  eff.anand_h0_mpa,   'anand_h0_mpa',   'MPa')}
          {epr('ŝ',   eff.anand_shat_mpa, 'anand_shat_mpa', 'MPa')}
          {epr('n',   eff.anand_n,         'anand_n')}
          {epr('a',   eff.anand_a,         'anand_a')}
        </Section>
      )}
      {isSolder && eff.darveaux_k1 !== 0 && (
        <Section title="Darveaux (Nf model)">
          {epr('K₁', eff.darveaux_k1, 'darveaux_k1')}
          {epr('K₂', eff.darveaux_k2, 'darveaux_k2')}
          {epr('K₃', eff.darveaux_k3, 'darveaux_k3')}
          {epr('K₄', eff.darveaux_k4, 'darveaux_k4')}
          <p className="text-white/25 text-[9px] mt-1 leading-relaxed">
            N₀ = K₁ · ΔW^K₂ &nbsp;(crack initiation cycles)<br />
            da/dN = K₃ · ΔW^K₄ [mm/cycle]
          </p>
        </Section>
      )}
    </div>
  )
}

// ─── Material Browser (main panel) ────────────────────────────────────────────

// selectedId is either a numeric MATERIAL_LIBRARY id or the sentinel 'metal-mapping'
type SelectedId = number | 'metal-mapping'

export default function MaterialBrowser() {
  const rpimConfig     = useSimStore((s) => s.rpimConfig)
  const pcprepPath     = useSimStore((s) => s.pcprepPath)
  const importedCvgName = useSimStore((s) => s.importedCvgName)

  const [selectedId, setSelectedId] = useState<SelectedId>(1)

  // Name shown in the sidebar and detail header, e.g. "PCB_boardX_metalMapping"
  const metalMappingName = importedCvgName
    ? `PCB_${importedCvgName.replace(/\.[^.]+$/, '')}_metalMapping`
    : 'PCB_metalMapping'

  const byMaterial     = rpimConfig ? groupBodiesByMaterial(rpimConfig.bodies) : {}
  const selectedMat    = typeof selectedId === 'number'
    ? MATERIAL_LIBRARY.find((m) => m.id === selectedId)
    : undefined
  const assignedBodies: RpimBodyEntry[] = (typeof selectedId === 'number' ? byMaterial[selectedId] : undefined) ?? []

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

          {/* Standard library materials */}
          {MATERIAL_LIBRARY.map((mat) => {
            const count      = (byMaterial[mat.id] ?? []).length
            const isSelected = selectedId === mat.id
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
                <div className="flex items-center gap-1.5">
                  <div className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: MAT_CATEGORY_COLOR[mat.category] }} />
                  <span className={`text-[11px] font-medium truncate ${isSelected ? 'text-white' : 'text-white/65'}`}>
                    {mat.name}
                  </span>
                </div>
                <div className="flex items-center justify-between pl-3.5">
                  <span className="text-[9px] text-white/30 capitalize">{mat.category}</span>
                  {count > 0 && (
                    <span className="text-[9px] text-white/40 tabular-nums">{count}</span>
                  )}
                </div>
              </button>
            )
          })}

          {/* ── Metal mapping entry — appears after rpim_pc writes a .pcprep ── */}
          {pcprepPath && (
            <>
              <div className="px-2 pt-2 pb-0.5 text-[9px] text-white/25 uppercase tracking-wider">
                Derived
              </div>
              <button
                onClick={() => setSelectedId('metal-mapping')}
                className={`text-left px-2 py-2 border-b border-white/5 transition-colors flex flex-col gap-0.5 ${
                  selectedId === 'metal-mapping'
                    ? 'bg-white/10 border-l-2 border-l-violet-400'
                    : 'hover:bg-white/5'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  {/* Purple dot to distinguish from base library materials */}
                  <div className="w-2 h-2 rounded-full shrink-0 bg-violet-400" />
                  <span className={`text-[10px] font-medium truncate leading-tight ${
                    selectedId === 'metal-mapping' ? 'text-white' : 'text-white/65'
                  }`}>
                    {metalMappingName}
                  </span>
                </div>
                <div className="pl-3.5 text-[9px] text-white/30">trace map</div>
              </button>
            </>
          )}

          {/* Legend footer */}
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
            <div className="flex items-center gap-1 py-0.5">
              <div className="w-1.5 h-1.5 rounded-full bg-violet-400" />
              <span className="text-white/25 text-[9px]">derived</span>
            </div>
          </div>
        </div>

        {/* Right: detail panel */}
        {selectedId === 'metal-mapping' && pcprepPath ? (
          <MetalMappingPanel
            key={pcprepPath}
            name={metalMappingName}
            pcprepPath={pcprepPath}
          />
        ) : selectedMat ? (
          <MaterialDetail
            key={selectedId as number}
            mat={selectedMat}
            bodies={assignedBodies}
          />
        ) : null}
      </div>
    </div>
  )
}
