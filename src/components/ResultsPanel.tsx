import { useState, useMemo, useEffect } from 'react'
import { invoke } from '@tauri-apps/api/core'
import {
  useSimStore,
  RISK_COLORS,
  type JointResult,
  type RiskLevel,
  type CreepNode,
  type FatigueData,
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
  const {
    creepNodes, simCases, activeResultSimId, setActiveResultSimId,
    setCreepNodes, setFatigueData, setPcColorMode, setPcVisible,
  } = useSimStore()

  const doneSims = useMemo(() => simCases.filter(c => c.status === 'done'), [simCases])
  const activeSim = useMemo(() =>
    doneSims.find(c => c.id === activeResultSimId) || doneSims[doneSims.length - 1]
  , [doneSims, activeResultSimId])

  // Auto-load data if selection changes
  useEffect(() => {
    if (!activeSim || !activeSim.resultPath || !activeSim.creepPcresPath) return

    const load = async () => {
      try {
        // 1. Fatigue JSON
        const jsonStr = await invoke<string>('read_json_file', { path: activeSim.resultPath })
        setFatigueData(JSON.parse(jsonStr) as FatigueData)

        // 2. Creep Nodes — PcresRecord uses rename_all = "camelCase"
        type CreepRec = {
          type: 'creep'; nodeId: number; bodyName: string
          x: number; y: number; z: number
          uxUm: number; uyUm: number; uzUm: number
          magUm: number; dwMpa: number
        }
        const recs = await invoke<CreepRec[]>('read_pcres', { path: activeSim.creepPcresPath })
        const nodes: CreepNode[] = recs
          .filter((r): r is CreepRec => (r as any).type === 'creep')
          .map((r) => ({
            node_id: r.nodeId, body_name: r.bodyName,
            x: r.x, y: r.y, z: r.z,
            ux_um: r.uxUm, uy_um: r.uyUm, uz_um: r.uzUm,
            mag_um: r.magUm, dw_mpa: r.dwMpa,
          }))
        setCreepNodes(nodes)
        setPcColorMode('displacement_mag')
        setPcVisible(true)
      } catch (e) {
        console.warn('Failed to load iteration results:', e)
      }
    }
    load()
  }, [activeSim, setCreepNodes, setFatigueData, setPcColorMode, setPcVisible])

  const { joints, maxDw, maxMag } = useMemo(() => {
    if (creepNodes.length === 0) return { joints: [], maxDw: 1, maxMag: 1, totalNodes: 0 }

    const map = new Map<string, JointCreepStats>()
    for (const n of creepNodes) {
      if (!n.body_name.startsWith('solder_')) continue
      let s = map.get(n.body_name)
      if (!s) {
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
    return { joints: sorted, maxDw: mDw, maxMag: mMag, totalNodes: creepNodes.length }
  }, [creepNodes])

  // Meaningful inferences based on data
  const inferences = useMemo(() => {
    if (joints.length === 0) return []
    const infs = []
    const top = joints[0]
    
    // 1. Viscoplastic driver
    infs.push({
      title: 'Creep Driver',
      text: `Max viscoplastic energy density is ${top.max_dw_mpa.toFixed(3)} MPa at ${top.ref_des}. Higher values indicate faster damage accumulation.`,
      icon: '🔥'
    })

    // 2. Corner Effect
    const avgMag = joints.reduce((a, b) => a + b.max_mag_um, 0) / joints.length
    if (top.max_mag_um > avgMag * 1.5) {
      infs.push({
        title: 'Geometric Mismatch',
        text: `Significant displacement gradient detected. Edge/corner joints show ${ (top.max_mag_um / avgMag).toFixed(1) }x higher strain than average.`,
        icon: '📐'
      })
    }

    // 3. Risk Assessment
    if (top.max_dw_mpa > 0.05) {
      infs.push({
        title: 'Fatigue Risk',
        text: 'High ΔW levels detected. Recommend checking solder alloy properties or increasing standoff height to reduce shear strain.',
        icon: '⚠️'
      })
    } else {
      infs.push({
        title: 'Thermal Margin',
        text: 'Anand energy density is within nominal range. CTE mismatch appears well-compensated by design geometry.',
        icon: '✅'
      })
    }
    
    return infs
  }, [joints])

  if (doneSims.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="text-3xl opacity-30">🔬</div>
        <p className="text-white/40 text-xs leading-relaxed">
          No non-linear analysis results available.
          Run a simulation to generate creep data.
        </p>
      </div>
    )
  }

  const topList = joints.slice(0, 15)

  return (
    <>
      {/* Iteration Selector */}
      <div className="px-4 py-3 bg-white/[0.02] border-b border-white/10 shrink-0">
        <label className="block text-white/40 text-[9px] uppercase tracking-wider mb-1.5">Simulation Run</label>
        <select
          value={activeSim?.id || ''}
          onChange={(e) => setActiveResultSimId(e.target.value)}
          className="w-full bg-[#0d0d1a] border border-white/15 rounded px-2 py-1.5
                     text-white/85 text-xs focus:outline-none focus:border-violet-500/60"
        >
          {doneSims.map(s => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </div>

      {/* Summary strip */}
      <div className="px-4 py-3 shrink-0 border-b border-white/10">
        <div className="grid grid-cols-2 gap-2 mb-3">
          <div className="bg-white/[0.04] rounded-lg px-3 py-2">
            <div className="text-white/40 text-[9px] uppercase tracking-wider mb-0.5">Max Displacement</div>
            <div className="text-white text-base font-bold">{maxMag.toFixed(2)} <span className="text-[10px] font-normal text-white/40">µm</span></div>
          </div>
          <div className="bg-white/[0.04] rounded-lg px-3 py-2">
            <div className="text-white/40 text-[9px] uppercase tracking-wider mb-0.5">Max ΔW</div>
            <div className="text-white text-base font-bold">{maxDw.toFixed(4)} <span className="text-[10px] font-normal text-white/40">MPa</span></div>
          </div>
        </div>

        {/* ΔW range bar */}
        <div className="mt-1 flex items-center gap-2">
          <span className="text-white/30 text-[9px] tabular-nums w-16 text-right">
            {maxDw < 0.01 ? maxDw.toExponential(1) : maxDw.toFixed(4)}
          </span>
          <div
            className="flex-1 h-1.5 rounded-full"
            style={{ background: 'linear-gradient(to right, #a855f7, #ec4899, #f97316, #eab308)' }}
          />
          <span className="text-white/30 text-[9px] tabular-nums w-8">max</span>
        </div>
        <div className="flex justify-between text-[9px] text-white/20 mt-0.5 px-16">
          <span>Low ΔW</span><span>High ΔW</span>
        </div>
      </div>

      {/* Inferences */}
      <div className="px-3 py-3 border-b border-white/10 bg-violet-500/[0.03]">
        <div className="text-white/40 text-[10px] uppercase tracking-wider px-1 mb-2">Automated Inferences</div>
        <div className="space-y-2">
          {inferences.map((inf, i) => (
            <div key={i} className="flex gap-2.5 p-2 rounded bg-white/[0.03] border border-white/5">
              <span className="text-sm shrink-0">{inf.icon}</span>
              <div className="min-w-0">
                <div className="text-white/90 text-[10px] font-bold leading-tight mb-0.5">{inf.title}</div>
                <div className="text-white/50 text-[10px] leading-snug">{inf.text}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Top joints list */}
      <div className="flex-1 overflow-y-auto p-3 space-y-1">
        <div className="text-white/40 text-[10px] uppercase tracking-wider px-1 mb-1.5">
          Critical Joint Energy Distribution
        </div>
        {topList.map((j, i) => {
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
                  {j.max_dw_mpa.toFixed(4)}
                </span>
              </div>
              <div className="mt-1.5 mb-1 h-1 rounded-full bg-white/10 overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${dwPct}%`, backgroundColor: color }} />
              </div>
              <div className="flex justify-between text-[10px] text-white/40 tabular-nums">
                <span>Disp: {j.max_mag_um.toFixed(2)} µm</span>
                <span>{j.node_count} nodes</span>
              </div>
            </div>
          )
        })}
        {joints.length === 0 && (
          <div className="py-8 text-center text-white/20 text-xs">No solder joints detected in result.</div>
        )}
      </div>
    </>
  )
}


// ─── Public component ─────────────────────────────────────────────────────────

type ResultSet = 'nonlinear' | 'fatigue'

export default function ResultsPanel() {
  // Default to 'fatigue' — the Solder Fatigue summary is the primary result.
  // 'nonlinear' (Creep) is secondary; the user can switch to it via the dropdown.
  const [activeResultSet, setActiveResultSet] = useState<ResultSet>('fatigue')

  // Available result sets depend on what data is loaded
  const fatigueData  = useSimStore((s) => s.fatigueData)
  const creepNodes   = useSimStore((s) => s.creepNodes)

  const availableSets: { id: ResultSet; label: string; icon: string }[] = [
    ...(creepNodes.length > 0    ? [{ id: 'nonlinear' as ResultSet, label: 'Non Linear (Creep)', icon: '🔬' }] : []),
    ...(fatigueData              ? [{ id: 'fatigue'   as ResultSet, label: 'Solder Fatigue',   icon: '⬡' }] : []),
  ]

  // Ensure active set stays valid
  const activeSet = availableSets.find((s) => s.id === activeResultSet)
    ? activeResultSet
    : (availableSets[0]?.id ?? 'nonlinear')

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
        {activeSet === 'nonlinear' && <CreepTab />}
        {activeSet === 'fatigue'   && <FatigueTab />}
      </div>
    </aside>
  )
}
