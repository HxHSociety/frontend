import { useSimStore, RISK_COLORS, type JointResult, type RiskLevel } from '../stores/simStore'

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
        {/* Rank + colour dot */}
        <span className="text-white/30 text-[10px] w-4 shrink-0">#{rank}</span>
        <span
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: color }}
        />
        {/* Ref + pin */}
        <span className="text-white/90 text-xs font-medium truncate flex-1">
          {joint.ref_designator}
          <span className="text-white/40 font-normal"> pin {joint.pin_number}</span>
        </span>
        <RiskBadge level={joint.risk} />
      </div>

      {/* Metrics */}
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

export default function ResultsPanel() {
  const { fatigueData, isLoading, error } = useSimStore()

  if (isLoading) {
    return (
      <aside className="w-72 shrink-0 bg-[#111122] border-l border-white/10 flex items-center justify-center">
        <div className="text-white/40 text-sm">Loading results…</div>
      </aside>
    )
  }

  if (error) {
    return (
      <aside className="w-72 shrink-0 bg-[#111122] border-l border-white/10 flex flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="text-2xl">⚠️</div>
        <p className="text-white/60 text-xs leading-relaxed">{error}</p>
        <p className="text-white/30 text-[10px]">
          Copy <code className="bg-white/10 px-1 rounded">solder_fatigue.json</code> from
          the solver output into <code className="bg-white/10 px-1 rounded">frontend/public/</code>
          and refresh.
        </p>
      </aside>
    )
  }

  if (!fatigueData) {
    return (
      <aside className="w-72 shrink-0 bg-[#111122] border-l border-white/10 flex flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="text-3xl opacity-30">📊</div>
        <p className="text-white/40 text-xs leading-relaxed">
          No fatigue data loaded yet.
        </p>
      </aside>
    )
  }

  const { summary, top10_most_critical, model, standard } = fatigueData

  return (
    <aside className="w-72 shrink-0 bg-[#111122] border-l border-white/10 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/10 shrink-0">
        <h2 className="text-white/90 text-sm font-semibold">Solder Fatigue Results</h2>
        <p className="text-white/35 text-[10px] mt-0.5 truncate">{standard}</p>
      </div>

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

      {/* Risk bar */}
      <div className="px-4 py-3 shrink-0 border-b border-white/10">
        <div className="text-white/40 text-[10px] uppercase tracking-wider mb-2">Risk Distribution</div>
        <div className="flex h-2 rounded-full overflow-hidden gap-px">
          {(['critical', 'at_risk', 'marginal', 'safe'] as const).map((key) => {
            const count = summary[key]
            const pct = summary.total_joints > 0 ? (count / summary.total_joints) * 100 : 0
            const colors: Record<string, string> = {
              critical: 'bg-red-500',
              at_risk:  'bg-orange-500',
              marginal: 'bg-yellow-500',
              safe:     'bg-green-500',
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
      </div>
    </aside>
  )
}
