import { useSimStore, type PcColorMode, type SelectionMode } from '../stores/simStore'
import { PC_COLOR_MODE_LABELS } from './PointCloudLayer'

// ─── Selection mode icons (inline SVG) ───────────────────────────────────────

const SEL_MODES: { mode: SelectionMode; label: string; tip: string; icon: React.ReactNode }[] = [
  {
    mode: 'body', label: 'Body', tip: 'Body selection — click a component in the 3D view to select it',
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
      </svg>
    ),
  },
  {
    mode: 'face', label: 'Face', tip: 'Face selection — click a surface face',
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="none">
        <path d="M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z" opacity="0.6"/>
        <rect x="7" y="7" width="10" height="10" fill="#a78bfa" opacity="0.5"/>
      </svg>
    ),
  },
  {
    mode: 'edge', label: 'Edge', tip: 'Edge selection — click a body edge',
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
        <line x1="3" y1="21" x2="21" y2="3"/>
      </svg>
    ),
  },
  {
    mode: 'vertex', label: 'Vertex', tip: 'Vertex selection — click a corner point',
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="4" fill="currentColor"/>
        <circle cx="4"  cy="4"  r="2.5" fill="currentColor" opacity="0.4"/>
        <circle cx="20" cy="4"  r="2.5" fill="currentColor" opacity="0.4"/>
        <circle cx="4"  cy="20" r="2.5" fill="currentColor" opacity="0.4"/>
        <circle cx="20" cy="20" r="2.5" fill="currentColor" opacity="0.4"/>
      </svg>
    ),
  },
]

/** Blue→red gradient legend bar with labelled endpoints. */
function ThermalLegend({ min, max, label }: { min: number; max: number; label: string }) {
  const fmt = (v: number) =>
    Math.abs(v) < 10 ? v.toFixed(2) : v.toFixed(1)
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-white/35 text-[9px] tabular-nums w-10 text-right">{fmt(min)}°</span>
      <div
        className="h-2.5 w-20 rounded-sm shrink-0"
        style={{ background: 'linear-gradient(to right, #0000ff, #00ffff, #00ff00, #ffff00, #ff0000)' }}
        title={`${label}: ${fmt(min)} → ${fmt(max)} °C`}
      />
      <span className="text-white/35 text-[9px] tabular-nums w-10">{fmt(max)}°</span>
    </div>
  )
}

/** Tooltip descriptions for each point-cloud colour mode. */
const PC_MODE_TIPS: Record<PcColorMode, string> = {
  body:
    'Body — unique hue per component body name (for spatial identification).',
  delta_T:
    'ΔT — temperature swing at each node: T_max − T_min (°C). ' +
    'This is the primary thermal driver of solder fatigue. ' +
    'Higher ΔT → more viscoplastic strain → shorter joint life. ' +
    'Blue = low swing, Red = high swing.',
  T_max:
    'T max — peak temperature at each node during the hot dwell (+125 °C chamber for TC-B). ' +
    'Components with poor thermal conduction run hotter than the prescribed BC. ' +
    'Blue = cooler, Red = hotter.',
  T_min:
    'T min — minimum temperature at each node during the cold dwell (−55 °C chamber for TC-B). ' +
    'Interior nodes thermally lag the chamber; they never reach as cold as the PCB surface. ' +
    'Blue = coldest, Red = warmest.',
  face_tag:
    'Face — surface classification of each solver node: ' +
    'Grey=Volume interior, Blue=Top surface, Orange=Bottom surface, ' +
    'Green=Side wall, Purple=Edge node.',
  metal_fraction:
    'Metal — copper (red) vs FR4 dielectric (blue) distribution at each PCB point-cloud node. ' +
    'metal_fraction=1 → pure copper trace, metal_fraction=0 → pure FR4 substrate. ' +
    'Available after point cloud generation (rpim_pc).',
  creep_energy:
    'ΔW — Anand viscoplastic creep strain energy density per solder joint [MPa]. ' +
    'Purple = low ΔW (long life), yellow = high ΔW (short life). ' +
    'Non-solder nodes shown as grey. Load _creep_contour.csv to enable.',
  displacement_mag:
    'Disp — free-thermal-expansion displacement magnitude |u| [µm] at the hot extreme. ' +
    'Blue = small displacement (near board centre), red = large (corners and mismatched materials). ' +
    'Captures CTE mismatch deformation. Load _creep_contour.csv to enable.',
}

const BASE_PC_MODES: PcColorMode[] = ['body', 'delta_T', 'T_max', 'T_min', 'face_tag']

export default function Toolbar() {
  const {
    fatigueData, colorMode, setColorMode,
    pcVisible, setPcVisible,
    pcColorMode, setPcColorMode,
    pcPointSize, setPcPointSize,
    pcNodes, traceNodes, creepNodes, pcLoading, pcError,
    pcThermalRange,
    selectionMode, setSelectionMode,
  } = useSimStore()

  const summary = fatigueData?.summary
  const isMetalMode = pcColorMode === 'metal_fraction'
  const isCreepMode = pcColorMode === 'creep_energy' || pcColorMode === 'displacement_mag'

  const activeNodeCount = isMetalMode ? traceNodes.length
                        : isCreepMode ? creepNodes.length
                        : pcNodes.length

  // Build available modes: always show base; append extras when data loaded
  const pcModes: PcColorMode[] = [
    ...BASE_PC_MODES,
    ...(traceNodes.length > 0  ? ['metal_fraction' as PcColorMode] : []),
    ...(creepNodes.length > 0  ? ['creep_energy', 'displacement_mag'] as PcColorMode[] : []),
  ]

  // Creep range for legend
  const creepRange = (() => {
    if (!isCreepMode || creepNodes.length === 0) return null
    if (pcColorMode === 'displacement_mag') {
      const max = creepNodes.reduce((m, n) => Math.max(m, n.mag_um), 0)
      return { min: 0, max, unit: 'µm', label: 'Displacement' }
    }
    const dwVals = creepNodes.map((n) => n.dw_mpa).filter((v) => v > 1e-11)
    if (dwVals.length === 0) return null
    return {
      min: Math.min(...dwVals),
      max: Math.max(...dwVals),
      unit: 'MPa',
      label: 'ΔW',
    }
  })()

  // Solder-joint ΔT range (for legend + uniformity warning)
  const solderDeltaTRange = (() => {
    const joints = fatigueData?.top10_most_critical ?? []
    if (joints.length === 0) return null
    const vals = joints.map((j) => j.delta_T_c)
    const min = Math.min(...vals)
    const max = Math.max(...vals)
    return { min, max, uniform: max - min < 0.5 }
  })()

  return (
    <header className="flex items-center gap-3 px-4 py-2.5 bg-[#0f0f1a] border-b border-white/10 select-none shrink-0">

      {/* Brand */}
      <div className="flex items-center gap-2 mr-3">
        <div className="w-7 h-7 rounded-md bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center text-white text-xs font-bold">
          EX
        </div>
        <span className="font-semibold text-white text-sm tracking-wide">ElectroniX</span>
        <span className="text-white/30 text-sm">|</span>
        <span className="text-white/50 text-xs">Reliability Workbench</span>
      </div>

      <div className="w-px h-5 bg-white/10 shrink-0" />

      {/* ── Selection mode ──────────────────────────────────────────────────── */}
      <div className="flex items-center gap-0.5 bg-white/5 rounded-lg p-0.5">
        {SEL_MODES.map(({ mode, label, tip, icon }) => (
          <button
            key={mode}
            onClick={() => setSelectionMode(selectionMode === mode ? null : mode)}
            title={tip}
            className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors ${
              selectionMode === mode
                ? 'bg-violet-600 text-white'
                : 'text-white/45 hover:text-white/75'
            }`}
          >
            {icon}
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>

      <div className="w-px h-5 bg-white/10 shrink-0" />

      {/* ── Point cloud section ─────────────────────────────────────────────── */}
      <div className="flex items-center gap-2">
        {/* Toggle button */}
        <button
          onClick={() => setPcVisible(!pcVisible)}
          disabled={activeNodeCount === 0 && !pcLoading}
          title={
            pcError
              ? `Error: ${pcError}`
              : activeNodeCount === 0
              ? isMetalMode
                ? 'Load a .pcprep file via Point Clouds → Generate to enable metal mapping'
                : 'Copy thermal_summary.csv to frontend/public/ to enable'
              : pcVisible
              ? 'Hide point cloud'
              : `Show ${activeNodeCount.toLocaleString()} ${isMetalMode ? 'trace' : 'mesh'} nodes`
          }
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-all
            ${pcVisible
              ? 'bg-violet-600/30 border-violet-500/50 text-violet-300'
              : activeNodeCount > 0
              ? 'bg-white/5 border-white/10 text-white/60 hover:text-white/90 hover:bg-white/8'
              : 'bg-white/[0.03] border-white/5 text-white/25 cursor-not-allowed'
            }`}
        >
          {/* Point cloud icon */}
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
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
          {pcLoading
            ? 'Loading…'
            : activeNodeCount > 0
            ? `Points ${activeNodeCount >= 1000 ? `${(activeNodeCount / 1000).toFixed(0)}k` : activeNodeCount}`
            : isMetalMode ? 'No pcprep' : 'No CSV'}
        </button>

        {/* Color mode selector — only when visible and at least one node set is loaded */}
        {pcVisible && (pcNodes.length > 0 || traceNodes.length > 0 || creepNodes.length > 0) && (
          <div className="flex items-center gap-0.5 bg-white/5 rounded-lg p-0.5">
            {pcModes.map((mode) => (
              <button
                key={mode}
                onClick={() => setPcColorMode(mode)}
                title={PC_MODE_TIPS[mode]}
                className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition-colors ${
                  pcColorMode === mode
                    ? 'bg-violet-600 text-white'
                    : 'text-white/45 hover:text-white/75'
                }`}
              >
                {PC_COLOR_MODE_LABELS[mode]}
              </button>
            ))}
          </div>
        )}

        {/* Point size control — only when visible */}
        {pcVisible && (pcNodes.length > 0 || traceNodes.length > 0 || creepNodes.length > 0) && (
          <div className="flex items-center gap-1.5">
            <span className="text-white/35 text-[10px]">pt</span>
            <input
              type="range"
              min={1}
              max={6}
              step={0.5}
              value={pcPointSize}
              onChange={(e) => setPcPointSize(parseFloat(e.target.value))}
              className="w-16 accent-violet-500 cursor-pointer"
              title={`Point size: ${pcPointSize}px`}
            />
            <span className="text-white/45 text-[10px] w-5">{pcPointSize}</span>
          </div>
        )}

        {/* Metal mapping legend — blue (FR4) → red (Cu) */}
        {pcVisible && isMetalMode && traceNodes.length > 0 && (
          <>
            <div className="w-px h-4 bg-white/10" />
            <div className="flex items-center gap-1.5">
              <span className="text-white/35 text-[9px]">FR4</span>
              <div
                className="h-2.5 w-20 rounded-sm shrink-0"
                style={{ background: 'linear-gradient(to right, #0000ff, #ff0000)' }}
                title="Blue = FR4 dielectric (metal_fraction=0) → Red = copper conductor (metal_fraction=1)"
              />
              <span className="text-white/35 text-[9px]">Cu</span>
            </div>
          </>
        )}

        {/* Thermal legend — only when a thermal mode is active and range is computed */}
        {pcVisible && !isMetalMode && !isCreepMode && pcThermalRange && (
          <>
            <div className="w-px h-4 bg-white/10" />
            <ThermalLegend
              min={pcThermalRange.min}
              max={pcThermalRange.max}
              label={PC_COLOR_MODE_LABELS[pcColorMode]}
            />
            <span
              className="text-white/25 text-[9px]"
              title={`Range source: ${pcThermalRange.note}`}
            >
              ⓘ
            </span>
          </>
        )}

        {/* Creep / displacement legend */}
        {pcVisible && isCreepMode && creepRange && (
          <>
            <div className="w-px h-4 bg-white/10" />
            <div className="flex items-center gap-1.5">
              <span className="text-white/35 text-[9px] tabular-nums">
                {creepRange.min < 0.01
                  ? creepRange.min.toExponential(1)
                  : creepRange.min.toFixed(2)}
              </span>
              <div
                className="h-2.5 w-20 rounded-sm shrink-0"
                style={{
                  background: pcColorMode === 'displacement_mag'
                    ? 'linear-gradient(to right, #0000ff, #00ffff, #00ff00, #ffff00, #ff0000)'
                    : 'linear-gradient(to right, #a855f7, #ec4899, #f97316, #eab308)',
                }}
                title={`${creepRange.label}: ${creepRange.min.toExponential(2)} → ${creepRange.max.toExponential(2)} ${creepRange.unit}`}
              />
              <span className="text-white/35 text-[9px] tabular-nums">
                {creepRange.max < 0.01
                  ? creepRange.max.toExponential(1)
                  : creepRange.max.toFixed(2)}
                {' '}{creepRange.unit}
              </span>
            </div>
          </>
        )}
      </div>

      {/* ── Spacer ──────────────────────────────────────────────────────────── */}
      <div className="flex-1" />

      {/* Risk pill counts */}
      {summary && (
        <div className="flex items-center gap-2 text-xs">
          {summary.critical > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 border border-red-500/30 font-medium">
              {summary.critical} Critical
            </span>
          )}
          {summary.at_risk > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-400 border border-orange-500/30 font-medium">
              {summary.at_risk} At Risk
            </span>
          )}
          {summary.marginal > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-yellow-500/20 text-yellow-400 border border-yellow-500/30 font-medium">
              {summary.marginal} Marginal
            </span>
          )}
          {summary.safe > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-green-500/20 text-green-400 border border-green-500/30 font-medium">
              {summary.safe} Safe
            </span>
          )}
        </div>
      )}

      {summary && <div className="w-px h-5 bg-white/10" />}

      {/* Fatigue colour mode toggle (for solder joint spheres) */}
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1 bg-white/5 rounded-lg p-1">
          <button
            onClick={() => setColorMode('risk')}
            title="Risk — sphere colour shows failure risk category: Critical (red) / At Risk (orange) / Marginal (yellow) / Safe (green). Based on Darveaux Nf cycles-to-failure."
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              colorMode === 'risk'
                ? 'bg-blue-600 text-white'
                : 'text-white/50 hover:text-white/80'
            }`}
          >
            Risk
          </button>
          <button
            onClick={() => setColorMode('thermal')}
            title="ΔT — sphere colour shows local temperature excursion at each joint (T_max − T_min). Blue = small swing, Red = large swing. Joints with higher ΔT experience more viscoplastic creep strain and fail sooner."
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              colorMode === 'thermal'
                ? 'bg-blue-600 text-white'
                : 'text-white/50 hover:text-white/80'
            }`}
          >
            ΔT
          </button>
        </div>
        {/* Warn if all joints have the same ΔT — color change will look uniform */}
        {colorMode === 'thermal' && solderDeltaTRange?.uniform && (
          <span
            className="text-yellow-400/70 text-[9px] max-w-[90px] leading-tight"
            title={`All shown joints share ΔT ≈ ${solderDeltaTRange.min.toFixed(0)} °C (full prescribed BC range). No spatial gradient to display.`}
          >
            ⚠ Uniform ΔT — no gradient
          </span>
        )}
      </div>
    </header>
  )
}
