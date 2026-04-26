import { useState, useMemo } from 'react'
import {
  useSimStore,
  RISK_COLORS,
  type JointResult,
  type RiskLevel,
} from '../stores/simStore'

// ─── Shared helpers ───────────────────────────────────────────────────────────

function RiskBadge({ level }: { level: RiskLevel }) {
  const labels: Record<RiskLevel, string> = {
    CRITICAL: 'Critical',
    AT_RISK:  'At Risk',
    MARGINAL: 'Marginal',
    SAFE:     'Safe',
  }
  const classes: Record<RiskLevel, string> = {
    CRITICAL: 'bg-red-500/20 text-red-400 border-red-500/40',
    AT_RISK:  'bg-orange-500/20 text-orange-400 border-orange-500/40',
    MARGINAL: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/40',
    SAFE:     'bg-green-500/20 text-green-400 border-green-500/40',
  }
  return (
    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${classes[level]}`}>
      {labels[level]}
    </span>
  )
}

// ─── Fatigue tab ──────────────────────────────────────────────────────────────

function JointRow({ joint, rank }: { joint: JointResult; rank: number }) {
  const { selectedJoint, setSelectedJoint } = useSimStore()
  const isSelected = selectedJoint?.joint_id === joint.joint_id
  const color = RISK_COLORS[joint.risk]

  return (
    <button
      onClick={() => setSelectedJoint(isSelected ? null : joint)}
      className={`w-full text-left px-3 py-2.5 rounded-lg border transition-all ${
        isSelected
          ? 'bg-white/10 border-white/20'
          : 'bg-white/[0.03] border-transparent hover:bg-white/[0.06] hover:border-white/10'
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="text-white/30 text-[10px] w-4 shrink-0">#{rank}</span>
        <span
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: color }}
        />
        <span className="text-white/90 text-xs font-medium truncate flex-1">
          {joint.ref_designator}
          <span className="text-white/40 font-normal"> pin {joint.pin_number}</span>
        </span>
        <RiskBadge level={joint.risk} />
      </div>
      <div className="mt-1.5 ml-6 flex gap-4 text-[10px] text-white/50">
        <span>
          Nf <span className="text-white/80 font-medium">{joint.Nf_cycles.toFixed(0)}</span> cyc
        </span>
        <span>
          ΔT <span className="text-white/80 font-medium">{joint.delta_T_c.toFixed(1)}</span> °C
        </span>
        <span>
          B1 <span className="text-white/80 font-medium">{joint.B1_life.toFixed(0)}</span>
        </span>
      </div>
    </button>
  )
}

function FatigueTab() {
  const { fatigueData, isLoading, error } = useSimStore()

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-white/40 text-sm">Loading results…</div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="text-2xl">⚠️</div>
        <p className="text-white/60 text-xs leading-relaxed">{error}</p>
        <p className="text-white/30 text-[10px]">
          Copy <code className="bg-white/10 px-1 rounded">solder_fatigue.json</code> into{' '}
          <code className="bg-white/10 px-1 rounded">frontend/public/</code> and refresh.
        </p>
      </div>
    )
  }

  if (!fatigueData) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="text-3xl opacity-30">📊</div>
        <p className="text-white/40 text-xs leading-relaxed">No fatigue data loaded yet.</p>
      </div>
    )
  }

  const { summary, top10_most_critical, model, standard } = fatigueData

  return (
    <>
      {/* Summary grid */}
      <div className="grid grid-cols-2 gap-2 p-4 shrink-0 border-b border-white/10">
        <div className="bg-white/[0.04] rounded-lg p-3">
          <div className="text-white/40 text-[10px] uppercase tracking-wider mb-1">Total Joints</div>
          <div className="text-white text-xl font-bold">{summary.total_joints.toLocaleString()}</div>
        </div>
        <div className="bg-red-500/10 rounded-lg p-3 border border-red-500/20">
          <div className="text-red-400/70 text-[10px] uppercase tracking-wider mb-1">Critical</div>
          <div className="text-red-400 text-xl font-bold">{summary.critical}</div>
        </div>
        <div className="bg-white/[0.04] rounded-lg p-3">
          <div className="text-white/40 text-[10px] uppercase tracking-wider mb-0.5">Min Life</div>
          <div className="text-white text-sm font-semibold">{summary.min_Nf_cycles.toFixed(0)}</div>
          <div className="text-white/30 text-[10px]">cycles</div>
        </div>
        <div className="bg-white/[0.04] rounded-lg p-3">
          <div className="text-white/40 text-[10px] uppercase tracking-wider mb-0.5">Max Life</div>
          <div className="text-white text-sm font-semibold">
            {summary.max_Nf_cycles > 9999
              ? `${(summary.max_Nf_cycles / 1000).toFixed(0)}k`
              : summary.max_Nf_cycles.toFixed(0)}
          </div>
          <div className="text-white/30 text-[10px]">cycles</div>
        </div>
      </div>

      {/* Risk distribution bar */}
      <div className="px-4 py-3 shrink-0 border-b border-white/10">
        <div className="text-white/40 text-[10px] uppercase tracking-wider mb-2">Risk Distribution</div>
        <div className="flex h-2 rounded-full overflow-hidden gap-px">
          {(['critical', 'at_risk', 'marginal', 'safe'] as const).map((key) => {
            const count = summary[key]
            const pct   = summary.total_joints > 0 ? (count / summary.total_joints) * 100 : 0
            const colors: Record<string, string> = {
              critical: 'bg-red-500', at_risk: 'bg-orange-500',
              marginal: 'bg-yellow-500', safe: 'bg-green-500',
            }
            return pct > 0 ? (
              <div
                key={key}
                className={`${colors[key]} rounded-sm`}
                style={{ width: `${pct}%` }}
                title={`${key}: ${count}`}
              />
            ) : null
          })}
        </div>
        <div className="flex justify-between text-[10px] text-white/30 mt-1">
          <span>Critical ({summary.critical})</span>
          <span>Safe ({summary.safe})</span>
        </div>
      </div>

      {/* Joint list */}
      <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
        <div className="text-white/40 text-[10px] uppercase tracking-wider px-1 mb-2">
          Top {top10_most_critical.length} Most Critical Joints
        </div>
        {top10_most_critical.map((joint, i) => (
          <JointRow key={joint.joint_id} joint={joint} rank={i + 1} />
        ))}
      </div>

      {/* Footer */}
      <div className="px-4 py-2.5 border-t border-white/10 shrink-0">
        <p className="text-white/25 text-[10px] truncate">{model}</p>
        <p className="text-white/20 text-[10px] truncate">{standard}</p>
      </div>
    </>
  )
}

// ─── Thermal summary tab ──────────────────────────────────────────────────────

interface BodyStats {
  body_name:  string
  is_pcb:     boolean
  node_count: number
  T_min:      number   // min T_min_c across free nodes
  T_max:      number   // max T_max_c across free nodes
  delta_T:    number   // max delta_T_c across free nodes
}

/** Smooth blue→red HSL ramp (same formula as PointCloudLayer). */
function heatColor(value: number, min: number, max: number): string {
  const t   = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0.5
  const hue = (1 - t) * 240  // 240° = blue, 0° = red
  return `hsl(${hue.toFixed(0)},100%,55%)`
}

/** Strip common prefixes for display labels. */
function bodyLabel(name: string): string {
  if (name.startsWith('Component_')) return name.slice('Component_'.length)
  if (name.startsWith('PCB_'))       return name.slice('PCB_'.length)
  return name
}

function BodyRow({
  stats, dtMin, dtMax, selectBody,
}: {
  stats: BodyStats
  dtMin: number
  dtMax: number
  selectBody: (name: string) => void
}) {
  const fmt1 = (v: number) => v.toFixed(1)
  const color = heatColor(stats.delta_T, dtMin, dtMax)
  const barPct = dtMax > dtMin
    ? ((stats.delta_T - dtMin) / (dtMax - dtMin)) * 100
    : 50

  return (
    <button
      onClick={() => selectBody(stats.body_name)}
      className="w-full text-left px-3 py-2 rounded-lg border border-transparent
                 bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/10 transition-all"
    >
      {/* Name + ΔT pill */}
      <div className="flex items-center gap-2 min-w-0">
        {/* Heat dot */}
        <span
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: color }}
        />
        <span className="text-white/85 text-[11px] font-medium truncate flex-1">
          {bodyLabel(stats.body_name)}
        </span>
        <span
          className="text-[10px] font-semibold tabular-nums shrink-0"
          style={{ color }}
        >
          ΔT {fmt1(stats.delta_T)}°
        </span>
      </div>

      {/* Mini heat bar */}
      <div className="mt-1.5 mb-1 h-1 rounded-full bg-white/10 overflow-hidden">
        <div
          className="h-full rounded-full"
          style={{ width: `${barPct}%`, backgroundColor: color }}
        />
      </div>

      {/* T_min → T_max */}
      <div className="flex justify-between text-[10px] text-white/40 tabular-nums">
        <span>{fmt1(stats.T_min)} °C</span>
        <span className="text-white/25">T min → T max</span>
        <span>{fmt1(stats.T_max)} °C</span>
      </div>
    </button>
  )
}

function ThermalTab() {
  const { pcNodes, pcLoading, pcError, selectMesh } = useSimStore()
  const [showPcb, setShowPcb] = useState(false)

  // Aggregate per-body stats from thermal nodes.
  // Excludes adiabatic edge (E_*) and PCB Dirichlet surface (S_top/S_bot on PCB_ bodies)
  // nodes so the displayed range reflects real spatial variation.
  const { compStats, pcbStats, globalDtMin, globalDtMax, freeNodeCount } =
    useMemo(() => {
      if (pcNodes.length === 0)
        return { compStats: [], pcbStats: [], globalDtMin: 0, globalDtMax: 1, freeNodeCount: 0 }

      const bodyMap = new Map<string, BodyStats>()
      let freeCount = 0

      for (const n of pcNodes) {
        // Skip adiabatic edge nodes — no thermal signal
        if (n.face_tag.startsWith('E_')) continue
        // Skip PCB Dirichlet surface nodes (always prescribed = −55/+125) —
        // including them would make all ranges look the same
        if (n.body_name.startsWith('PCB_') &&
            (n.face_tag.startsWith('S_top') || n.face_tag.startsWith('S_bot'))) continue

        freeCount++
        const b = bodyMap.get(n.body_name)
        if (!b) {
          bodyMap.set(n.body_name, {
            body_name:  n.body_name,
            is_pcb:     n.body_name.startsWith('PCB_'),
            node_count: 1,
            T_min:      n.T_min_c,
            T_max:      n.T_max_c,
            delta_T:    n.delta_T_c,
          })
        } else {
          b.node_count++
          if (n.T_min_c  < b.T_min)   b.T_min   = n.T_min_c
          if (n.T_max_c  > b.T_max)   b.T_max   = n.T_max_c
          if (n.delta_T_c > b.delta_T) b.delta_T = n.delta_T_c
        }
      }

      const all  = [...bodyMap.values()]
      const comps = all.filter(b => !b.is_pcb).sort((a, b) => b.delta_T - a.delta_T)
      const pcbs  = all.filter(b =>  b.is_pcb).sort((a, b) => a.body_name.localeCompare(b.body_name))

      const dtVals = comps.map(b => b.delta_T)
      const dtMin  = dtVals.length ? Math.min(...dtVals) : 0
      const dtMax  = dtVals.length ? Math.max(...dtVals) : 1

      return {
        compStats:     comps,
        pcbStats:      pcbs,
        globalDtMin:   dtMin,
        globalDtMax:   dtMax,
        freeNodeCount: freeCount,
      }
    }, [pcNodes])

  if (pcLoading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-white/40 text-sm">Loading CSV…</div>
      </div>
    )
  }

  if (pcError) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="text-2xl">⚠️</div>
        <p className="text-white/60 text-xs leading-relaxed">{pcError}</p>
        <p className="text-white/30 text-[10px]">
          Copy <code className="bg-white/10 px-1 rounded">thermal_summary.csv</code> into{' '}
          <code className="bg-white/10 px-1 rounded">frontend/public/</code> and refresh.
        </p>
      </div>
    )
  }

  if (pcNodes.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="text-3xl opacity-30">🌡️</div>
        <p className="text-white/40 text-xs leading-relaxed">
          No thermal data loaded. Enable the point cloud to load thermal_summary.csv,
          or place it in <code className="bg-white/10 px-1 rounded">frontend/public/</code>.
        </p>
      </div>
    )
  }

  return (
    <>
      {/* Summary strip */}
      <div className="px-4 py-3 shrink-0 border-b border-white/10">
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-white/[0.04] rounded-lg px-3 py-2 text-center">
            <div className="text-white/40 text-[9px] uppercase tracking-wider mb-0.5">Bodies</div>
            <div className="text-white text-base font-bold">{compStats.length}</div>
          </div>
          <div className="bg-white/[0.04] rounded-lg px-3 py-2 text-center">
            <div className="text-white/40 text-[9px] uppercase tracking-wider mb-0.5">PCB Layers</div>
            <div className="text-white text-base font-bold">{pcbStats.length}</div>
          </div>
          <div className="bg-white/[0.04] rounded-lg px-3 py-2 text-center">
            <div className="text-white/40 text-[9px] uppercase tracking-wider mb-0.5">Free Nodes</div>
            <div className="text-white text-base font-bold">
              {freeNodeCount >= 1000
                ? `${(freeNodeCount / 1000).toFixed(0)}k`
                : freeNodeCount}
            </div>
          </div>
        </div>

        {/* Global ΔT legend */}
        <div className="mt-3 flex items-center gap-2">
          <span className="text-white/30 text-[9px] tabular-nums w-14 text-right">
            {globalDtMin.toFixed(1)}°
          </span>
          <div
            className="flex-1 h-1.5 rounded-full"
            style={{ background: 'linear-gradient(to right,#0000ff,#00ffff,#00ff00,#ffff00,#ff0000)' }}
            title={`ΔT range: ${globalDtMin.toFixed(1)} → ${globalDtMax.toFixed(1)} °C`}
          />
          <span className="text-white/30 text-[9px] tabular-nums w-14">
            {globalDtMax.toFixed(1)}°
          </span>
        </div>
        <div className="flex justify-between text-[9px] text-white/20 px-14 mt-0.5">
          <span>Low ΔT</span><span>High ΔT</span>
        </div>

        <p className="text-white/20 text-[9px] mt-1.5 leading-snug">
          ΔT = max temperature swing (T_max − T_min) per body across all solver nodes.
          Higher ΔT → more thermal fatigue drive.
          Click a row to highlight in 3D.
        </p>
      </div>

      {/* Component bodies list */}
      <div className="flex-1 overflow-y-auto p-3 space-y-1">
        {compStats.length > 0 && (
          <>
            <div className="text-white/40 text-[10px] uppercase tracking-wider px-1 mb-1.5">
              Component Bodies ({compStats.length})
            </div>
            {compStats.map((s) => (
              <BodyRow
                key={s.body_name}
                stats={s}
                dtMin={globalDtMin}
                dtMax={globalDtMax}
                selectBody={selectMesh}
              />
            ))}
          </>
        )}

        {/* PCB layers — collapsible */}
        {pcbStats.length > 0 && (
          <div className="mt-2">
            <button
              onClick={() => setShowPcb((v) => !v)}
              className="w-full flex items-center gap-1.5 px-1 py-1 text-white/30 hover:text-white/55 transition-colors"
            >
              <svg
                width="10" height="10" viewBox="0 0 10 10"
                className={`transition-transform ${showPcb ? 'rotate-90' : ''}`}
                fill="currentColor"
              >
                <path d="M3 2l4 3-4 3V2z" />
              </svg>
              <span className="text-[10px] uppercase tracking-wider">
                PCB Layers ({pcbStats.length}) — prescribed BC, no spatial gradient
              </span>
            </button>
            {showPcb && (
              <div className="space-y-1 mt-1">
                {pcbStats.map((s) => (
                  <BodyRow
                    key={s.body_name}
                    stats={s}
                    dtMin={globalDtMin}
                    dtMax={globalDtMax}
                    selectBody={selectMesh}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  )
}

// ─── Creep analysis tab ───────────────────────────────────────────────────────

interface JointCreepStats {
  body_name:   string
  ref_des:     string
  pin:         string
  max_dw_mpa:  number
  max_mag_um:  number
  node_count:  number
}

function CreepTab() {
  const creepNodes = useSimStore((s) => s.creepNodes)

  const { joints, maxDw, maxMag } = useMemo(() => {
    if (creepNodes.length === 0) return { joints: [], maxDw: 1, maxMag: 1 }

    const map = new Map<string, JointCreepStats>()
    for (const n of creepNodes) {
      if (!n.body_name.startsWith('solder_')) continue
      let s = map.get(n.body_name)
      if (!s) {
        // body_name is e.g. "solder_U3001_A1" → ref_des=U3001, pin=A1
        const parts = n.body_name.slice('solder_'.length).split('_')
        const pin  = parts.pop() ?? ''
        const ref  = parts.join('_')
        s = { body_name: n.body_name, ref_des: ref, pin, max_dw_mpa: 0, max_mag_um: 0, node_count: 0 }
        map.set(n.body_name, s)
      }
      s.node_count++
      if (n.dw_mpa  > s.max_dw_mpa) s.max_dw_mpa  = n.dw_mpa
      if (n.mag_um  > s.max_mag_um) s.max_mag_um  = n.mag_um
    }

    const sorted = [...map.values()].sort((a, b) => b.max_dw_mpa - a.max_dw_mpa)
    const mDw  = sorted.reduce((m, j) => Math.max(m, j.max_dw_mpa), 1e-9)
    const mMag = sorted.reduce((m, j) => Math.max(m, j.max_mag_um), 1e-9)
    return { joints: sorted, maxDw: mDw, maxMag: mMag }
  }, [creepNodes])

  if (creepNodes.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="text-3xl opacity-30">🔬</div>
        <p className="text-white/40 text-xs leading-relaxed">
          No non-linear analysis results loaded yet.
          Run a simulation to generate creep data.
        </p>
      </div>
    )
  }

  const top = joints.slice(0, 20)
  const solderCount = joints.length
  const nonSolderCount = new Set(
    creepNodes.filter((n) => !n.body_name.startsWith('solder_')).map((n) => n.body_name)
  ).size

  return (
    <>
      {/* Summary strip */}
      <div className="px-4 py-3 shrink-0 border-b border-white/10">
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-white/[0.04] rounded-lg px-3 py-2 text-center">
            <div className="text-white/40 text-[9px] uppercase tracking-wider mb-0.5">Solder Joints</div>
            <div className="text-white text-base font-bold">{solderCount}</div>
          </div>
          <div className="bg-white/[0.04] rounded-lg px-3 py-2 text-center">
            <div className="text-white/40 text-[9px] uppercase tracking-wider mb-0.5">Bodies</div>
            <div className="text-white text-base font-bold">{nonSolderCount}</div>
          </div>
          <div className="bg-white/[0.04] rounded-lg px-3 py-2 text-center">
            <div className="text-white/40 text-[9px] uppercase tracking-wider mb-0.5">Total Nodes</div>
            <div className="text-white text-base font-bold">
              {creepNodes.length >= 1000
                ? `${(creepNodes.length / 1000).toFixed(0)}k`
                : creepNodes.length}
            </div>
          </div>
        </div>

        {/* ΔW range bar */}
        <div className="mt-3 flex items-center gap-2">
          <span className="text-white/30 text-[9px] tabular-nums w-16 text-right">
            {maxDw < 0.01 ? maxDw.toExponential(1) : maxDw.toFixed(4)} MPa
          </span>
          <div
            className="flex-1 h-1.5 rounded-full"
            style={{ background: 'linear-gradient(to right, #a855f7, #ec4899, #f97316, #eab308)' }}
            title="Creep energy density range (ΔW)"
          />
          <span className="text-white/30 text-[9px] tabular-nums w-8">max</span>
        </div>
        <div className="flex justify-between text-[9px] text-white/20 mt-0.5 px-16">
          <span>Low ΔW (long life)</span><span>High ΔW (short life)</span>
        </div>

        <p className="text-white/20 text-[9px] mt-1.5 leading-snug">
          ΔW = Anand viscoplastic creep strain energy density [MPa] per solder joint.
          Higher ΔW → shorter fatigue life via Darveaux Nf model.
        </p>
      </div>

      {/* Top joints list */}
      <div className="flex-1 overflow-y-auto p-3 space-y-1">
        <div className="text-white/40 text-[10px] uppercase tracking-wider px-1 mb-1.5">
          Top {top.length} Critical Joints (by ΔW)
        </div>
        {top.map((j, i) => {
          const dwPct  = maxDw  > 0 ? (j.max_dw_mpa  / maxDw)  * 100 : 0
          const hue    = (1 - j.max_dw_mpa / maxDw) * 60   // yellow (60°) → red (0°)
          const color  = `hsl(${hue.toFixed(0)},100%,55%)`
          return (
            <div key={j.body_name}
              className="w-full text-left px-3 py-2 rounded-lg border border-transparent
                         bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/10 transition-all">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-white/30 text-[10px] w-4 shrink-0">#{i + 1}</span>
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                <span className="text-white/85 text-xs font-medium flex-1 truncate">
                  {j.ref_des}
                  <span className="text-white/40 font-normal"> pin {j.pin}</span>
                </span>
                <span className="text-[10px] font-semibold tabular-nums shrink-0" style={{ color }}>
                  {j.max_dw_mpa < 0.001
                    ? j.max_dw_mpa.toExponential(2)
                    : j.max_dw_mpa.toFixed(4)} MPa
                </span>
              </div>
              <div className="mt-1.5 mb-1 h-1 rounded-full bg-white/10 overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${dwPct}%`, backgroundColor: color }} />
              </div>
              <div className="flex justify-between text-[10px] text-white/40 tabular-nums">
                <span>|u| {j.max_mag_um.toFixed(2)} µm</span>
                <span>{j.node_count} nodes</span>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

// ─── Public component ─────────────────────────────────────────────────────────

type ResultSet = 'fatigue' | 'nonlinear' | 'thermal'

export default function ResultsPanel() {
  const [activeResultSet, setActiveResultSet] = useState<ResultSet>('fatigue')

  // Available result sets depend on what data is loaded
  const fatigueData  = useSimStore((s) => s.fatigueData)
  const creepNodes   = useSimStore((s) => s.creepNodes)
  const pcNodes      = useSimStore((s) => s.pcNodes)

  const availableSets: { id: ResultSet; label: string; icon: string }[] = [
    ...(fatigueData              ? [{ id: 'fatigue'   as ResultSet, label: 'Solder Fatigue',   icon: '⬡' }] : []),
    ...(creepNodes.length > 0    ? [{ id: 'nonlinear' as ResultSet, label: 'Non Linear (Creep)', icon: '🔬' }] : []),
    ...(pcNodes.length > 0       ? [{ id: 'thermal'   as ResultSet, label: 'Thermal',           icon: '🌡' }] : []),
  ]

  // Ensure active set stays valid
  const activeSet = availableSets.find((s) => s.id === activeResultSet)
    ? activeResultSet
    : (availableSets[0]?.id ?? 'fatigue')

  return (
    <aside className="w-72 shrink-0 bg-[#111122] border-l border-white/10 flex flex-col overflow-hidden">
      {/* Header + result-set selector */}
      <div className="px-4 pt-3 pb-0 border-b border-white/10 shrink-0">
        <div className="flex items-center justify-between mb-2.5">
          <h2 className="text-white/90 text-sm font-semibold">Results</h2>

          {/* Combobox — only when multiple sets available */}
          {availableSets.length > 1 && (
            <select
              value={activeSet}
              onChange={(e) => setActiveResultSet(e.target.value as ResultSet)}
              className="bg-[#0d0d1a] border border-white/15 rounded px-2 py-0.5
                         text-white/75 text-xs focus:outline-none focus:border-violet-500/60
                         cursor-pointer"
            >
              {availableSets.map((s) => (
                <option key={s.id} value={s.id}>{s.icon} {s.label}</option>
              ))}
            </select>
          )}
        </div>

        {/* Tab strip when only one result set available (simpler look) */}
        {availableSets.length <= 1 && availableSets[0] && (
          <div className="flex gap-0.5">
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-t-md text-xs font-medium
                            bg-white/8 border-b-2 border-violet-500 text-white">
              <span className="text-[11px]">{availableSets[0].icon}</span>
              {availableSets[0].label}
            </div>
          </div>
        )}
      </div>

      {/* Tab content */}
      <div className="flex flex-col flex-1 overflow-hidden">
        {activeSet === 'fatigue'   && <FatigueTab />}
        {activeSet === 'nonlinear' && <CreepTab />}
        {activeSet === 'thermal'   && <ThermalTab />}
      </div>
    </aside>
  )
}
