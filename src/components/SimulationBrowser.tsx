import { useState, useEffect, useCallback } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import {
  useSimStore,
  type SimulationCase,
  type ThermalProfilePoint,
} from '../stores/simStore'
import {
  STANDARDS_BY_CATEGORY,
  getStandard,
  buildProfile,
} from '../data/thermalStandards'
import { SOLDER_ALLOYS } from '../data/materialLibrary'

// ─── Inline SVG icons ─────────────────────────────────────────────────────────

const FlaskIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M9 3h6M9 3v6l-4 9a1 1 0 0 0 .9 1.4h12.2A1 1 0 0 0 22 18l-4-9V3" />
  </svg>
)
const ThermometerIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/>
  </svg>
)
const WaveIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M2 12s2-6 5-6 4 12 7 12 5-6 5-6"/>
  </svg>
)
const PlayIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
    <polygon points="5,3 19,12 5,21"/>
  </svg>
)
const TrashIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>
  </svg>
)
const ChevronIcon = ({ open }: { open: boolean }) => (
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
    style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }}>
    <polyline points="9 18 15 12 9 6"/>
  </svg>
)

// ─── Mini time-temperature chart ──────────────────────────────────────────────

function TempChart({ profile, width = 280, height = 120 }: {
  profile: ThermalProfilePoint[]; width?: number; height?: number
}) {
  if (profile.length < 2) return null

  const pad = { t: 18, r: 10, b: 30, l: 42 }
  const iw  = width  - pad.l - pad.r
  const ih  = height - pad.t - pad.b

  const tMax = profile.reduce((m, p) => Math.max(m, p.time_min), -Infinity)
  const yMin = profile.reduce((m, p) => Math.min(m, p.temp_c), Infinity)
  const yMax = profile.reduce((m, p) => Math.max(m, p.temp_c), -Infinity)
  const yRange = yMax - yMin || 1

  const px = (t: number) => pad.l + (t / tMax) * iw
  const py = (v: number) => pad.t + (1 - (v - yMin) / yRange) * ih

  const pts = profile.map(p => `${px(p.time_min).toFixed(1)},${py(p.temp_c).toFixed(1)}`).join(' ')
  const zero = py(0)
  const zeroInRange = zero >= pad.t && zero <= pad.t + ih

  // y-axis ticks
  const yTicks = [yMin, 0, yMax].filter((v, i, arr) =>
    arr.indexOf(v) === i && v >= yMin && v <= yMax
  )

  return (
    <svg width={width} height={height} className="font-mono">
      {/* Zero reference */}
      {zeroInRange && (
        <line x1={pad.l} y1={zero} x2={pad.l + iw} y2={zero}
          stroke="#ffffff18" strokeWidth="1" strokeDasharray="3,3" />
      )}
      {/* Area under curve */}
      <polygon
        points={`${px(0)},${pad.t + ih} ${pts} ${px(tMax)},${pad.t + ih}`}
        fill="url(#tc-grad)" opacity="0.2"
      />
      <defs>
        <linearGradient id="tc-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor="#a78bfa" />
          <stop offset="100%" stopColor="#1e1b4b" />
        </linearGradient>
      </defs>
      {/* Line */}
      <polyline points={pts} fill="none" stroke="#a78bfa" strokeWidth="1.5" strokeLinejoin="round" />
      {/* Data points */}
      {profile.map((p, i) => (
        <circle key={i} cx={px(p.time_min)} cy={py(p.temp_c)} r="2.5"
          fill="#a78bfa" stroke="#1e1b4b" strokeWidth="1" />
      ))}
      {/* Y-axis */}
      <line x1={pad.l} y1={pad.t} x2={pad.l} y2={pad.t + ih} stroke="#ffffff20" strokeWidth="1" />
      {yTicks.map((v) => (
        <g key={v}>
          <line x1={pad.l - 3} y1={py(v)} x2={pad.l} y2={py(v)} stroke="#ffffff40" strokeWidth="1" />
          <text x={pad.l - 6} y={py(v) + 4} textAnchor="end" fontSize="9" fill="#ffffff60">
            {v > 0 ? `+${v}` : v}°
          </text>
        </g>
      ))}
      {/* X-axis */}
      <line x1={pad.l} y1={pad.t + ih} x2={pad.l + iw} y2={pad.t + ih} stroke="#ffffff20" strokeWidth="1" />
      <text x={pad.l + iw / 2} y={height - 4} textAnchor="middle" fontSize="9" fill="#ffffff40">
        time (min) — total: {tMax.toFixed(0)} min / cycle
      </text>
    </svg>
  )
}

// ─── Create simulation dialog ─────────────────────────────────────────────────

function NewSimDialog({
  simType,
  onConfirm,
  onClose,
}: {
  simType: 'standard' | 'user-defined'
  onConfirm: (c: Omit<SimulationCase, 'id' | 'status'>) => void
  onClose:   () => void
}) {
  const existingCount  = useSimStore((s) => s.simCases.length)
  const [stdKey,       setStdKey]       = useState(simType === 'standard' ? 'JEDEC-B' : '')
  const [name,         setName]         = useState('')
  const [ambient,      setAmbient]      = useState(25)
  const [nCycles,      setNCycles]      = useState(5)
  const [solderAlloy,  setSolderAlloy]  = useState('SAC305')
  const [padDiam,      setPadDiam]      = useState(0.5)
  const [solderHeight, setSolderHeight] = useState(0.30)

  // User-defined tabular input
  const [udRows, setUdRows] = useState<ThermalProfilePoint[]>([
    { time_min: 0,  temp_c: 25  },
    { time_min: 6,  temp_c: -55 },
    { time_min: 21, temp_c: -55 },
    { time_min: 34, temp_c: 125 },
    { time_min: 49, temp_c: 125 },
    { time_min: 56, temp_c: 25  },
  ])

  const std     = simType === 'standard' ? getStandard(stdKey) : undefined
  const profile = std ? buildProfile(std) : udRows

  // Auto-generate name when standard changes
  useEffect(() => {
    if (simType === 'standard' && std) {
      setName(`Sim ${String(existingCount + 1).padStart(2, '0')} — ${std.label}`)
      setNCycles(std.n_cycles_default)
    } else if (simType === 'user-defined') {
      setName(`Sim ${String(existingCount + 1).padStart(2, '0')} — User Defined`)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stdKey, simType])

  function handleConfirm() {
    onConfirm({
      name,
      type:            simType,
      standardKey:     simType === 'standard' ? stdKey : undefined,
      ambientTemp_c:   ambient,
      profile,
      nCycles,
      solderMaterial:  solderAlloy,
      padDiameter_mm:  padDiam,
      solderHeight_mm: solderHeight,
    })
    onClose()
  }

  function updateUdRow(i: number, field: keyof ThermalProfilePoint, val: number) {
    setUdRows((rows) => rows.map((r, ri) => ri === i ? { ...r, [field]: val } : r))
  }
  function addUdRow() {
    const last = udRows[udRows.length - 1]
    setUdRows((r) => [...r, { time_min: last.time_min + 10, temp_c: last.temp_c }])
  }
  function removeUdRow(i: number) {
    if (udRows.length > 2) setUdRows((r) => r.filter((_, ri) => ri !== i))
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-[#1a1a2e] border border-white/20 rounded-lg p-5 w-[500px] max-h-[90vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}>

        <h2 className="text-white text-base font-semibold mb-4">
          {simType === 'standard' ? 'New Standardised Simulation' : 'New User-Defined Simulation'}
        </h2>

        {/* Standard selector */}
        {simType === 'standard' && (
          <div className="mb-4">
            <label className="block text-white/60 text-xs uppercase tracking-wider mb-2">
              Test Standard
            </label>
            <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {Object.entries(STANDARDS_BY_CATEGORY).map(([cat, stds]) => (
                <div key={cat}>
                  <div className="text-white/30 text-[10px] uppercase tracking-widest mb-1 px-1">{cat}</div>
                  {stds.map((s) => (
                    <button
                      key={s.key}
                      onClick={() => setStdKey(s.key)}
                      title={s.description}
                      className={`w-full text-left px-3 py-1.5 rounded text-sm mb-0.5 transition-colors ${
                        stdKey === s.key
                          ? 'bg-violet-600/40 text-violet-200 border border-violet-500/40'
                          : 'text-white/70 hover:bg-white/8 hover:text-white'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            {std && (
              <p className="mt-2 text-white/40 text-xs">{std.description}</p>
            )}
          </div>
        )}

        {/* Simulation name */}
        <div className="mb-4">
          <label className="block text-white/60 text-xs uppercase tracking-wider mb-1">Name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full bg-[#0f0f1a] border border-white/20 rounded px-3 py-1.5 text-white text-sm"
          />
        </div>

        {/* Ambient + cycles */}
        <div className="grid grid-cols-2 gap-3 mb-4">
          <div>
            <label className="block text-white/60 text-xs uppercase tracking-wider mb-1">
              Ambient temp (°C)
            </label>
            <input type="number" step="1" value={ambient}
              onChange={(e) => setAmbient(Number(e.target.value))}
              className="w-full bg-[#0f0f1a] border border-white/20 rounded px-3 py-1.5 text-white text-sm"
            />
          </div>
          <div>
            <label
              className="block text-white/60 text-xs uppercase tracking-wider mb-1"
              title="ODE integration cycles — ΔW/cycle stabilises after 3–5 cycles for SAC305 (Anand shakedown). 5 gives the same result as 1000 but ~200× faster."
            >
              ODE cycles
              <span className="ml-1 text-white/30 normal-case tracking-normal">(5 = fast &amp; accurate)</span>
            </label>
            <input type="number" step="1" min="1" value={nCycles}
              onChange={(e) => setNCycles(Number(e.target.value))}
              className="w-full bg-[#0f0f1a] border border-white/20 rounded px-3 py-1.5 text-white text-sm"
            />
          </div>
        </div>

        {/* Solder alloy + geometry */}
        <div className="mb-4">
          <label className="block text-white/60 text-xs uppercase tracking-wider mb-2">
            Solder Alloy &amp; Joint Geometry
          </label>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-3">
              <div className="flex gap-1.5 flex-wrap">
                {SOLDER_ALLOYS.map((a) => (
                  <button
                    key={a.name}
                    onClick={() => setSolderAlloy(a.name)}
                    title={`CTE ${a.cte_x_ppm_k} ppm/K · E ${a.ex_gpa} GPa`}
                    className={`px-3 py-1 rounded text-xs font-medium border transition-colors ${
                      solderAlloy === a.name
                        ? 'bg-yellow-500/30 border-yellow-400/60 text-yellow-200'
                        : 'bg-white/5 border-white/15 text-white/55 hover:bg-white/10 hover:text-white/80'
                    }`}
                  >
                    {a.name}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-white/45 text-[10px] uppercase tracking-wider mb-1">
                Pad ⌀ (mm)
              </label>
              <input type="number" step="0.01" min="0.1" value={padDiam}
                onChange={(e) => setPadDiam(Number(e.target.value))}
                className="w-full bg-[#0f0f1a] border border-white/20 rounded px-2 py-1.5 text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-white/45 text-[10px] uppercase tracking-wider mb-1">
                Joint height (mm)
              </label>
              <input type="number" step="0.01" min="0.05" value={solderHeight}
                onChange={(e) => setSolderHeight(Number(e.target.value))}
                className="w-full bg-[#0f0f1a] border border-white/20 rounded px-2 py-1.5 text-white text-sm"
              />
            </div>
            <div className="flex items-end pb-1.5">
              {(() => {
                const alloy = SOLDER_ALLOYS.find((a) => a.name === solderAlloy)
                return alloy ? (
                  <span className="text-white/30 text-[10px] leading-tight">
                    CTE {alloy.cte_x_ppm_k} ppm/K<br />
                    E {alloy.ex_gpa} GPa
                  </span>
                ) : null
              })()}
            </div>
          </div>
        </div>

        {/* User-defined table */}
        {simType === 'user-defined' && (
          <div className="mb-4">
            <label className="block text-white/60 text-xs uppercase tracking-wider mb-2">
              Time vs Temperature profile
            </label>
            <table className="w-full text-sm mb-2">
              <thead>
                <tr className="text-white/40 text-[10px] uppercase">
                  <th className="text-left pb-1 pl-1">Time (min)</th>
                  <th className="text-left pb-1">Temp (°C)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {udRows.map((r, i) => (
                  <tr key={i} className="border-t border-white/5">
                    <td className="py-0.5 pr-2">
                      <input type="number" step="0.5" value={r.time_min}
                        onChange={(e) => updateUdRow(i, 'time_min', Number(e.target.value))}
                        className="w-full bg-[#0f0f1a] border border-white/15 rounded px-2 py-0.5 text-white text-sm"
                      />
                    </td>
                    <td className="py-0.5 pr-2">
                      <input type="number" step="1" value={r.temp_c}
                        onChange={(e) => updateUdRow(i, 'temp_c', Number(e.target.value))}
                        className="w-full bg-[#0f0f1a] border border-white/15 rounded px-2 py-0.5 text-white text-sm"
                      />
                    </td>
                    <td className="py-0.5">
                      <button onClick={() => removeUdRow(i)}
                        className="text-white/30 hover:text-red-400 transition-colors px-1">×</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button onClick={addUdRow}
              className="text-xs text-violet-400 hover:text-violet-200 transition-colors">
              + Add row
            </button>
          </div>
        )}

        {/* Profile preview chart */}
        <div className="mb-5 bg-[#0f0f1a] rounded-lg p-3">
          <p className="text-white/40 text-[10px] uppercase tracking-wider mb-2">Profile preview (1 cycle)</p>
          <TempChart profile={profile} width={440} height={110} />
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-3 pt-2 border-t border-white/10">
          <button onClick={onClose}
            className="px-4 py-1.5 bg-white/10 hover:bg-white/20 text-white/80 rounded text-sm">
            Cancel
          </button>
          <button onClick={handleConfirm}
            className="px-4 py-1.5 bg-violet-600 hover:bg-violet-700 text-white rounded text-sm font-medium">
            Create
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Profile view dialog (read-only for standard, editable for user-defined) ──

function ProfileViewDialog({
  sim, onClose,
}: { sim: SimulationCase; onClose: () => void }) {
  const isStandard = sim.type === 'standard'
  const std        = sim.standardKey ? getStandard(sim.standardKey) : undefined

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-[#1a1a2e] border border-white/20 rounded-lg p-5 w-[520px] shadow-2xl"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-white text-sm font-semibold">Thermal Cycling Profile</h2>
            <p className="text-white/40 text-xs mt-0.5">
              {std ? `${std.category} — ${std.label}` : 'User-Defined'}
              {isStandard && ' (read-only)'}
            </p>
          </div>
          <button onClick={onClose} className="text-white/40 hover:text-white text-lg leading-none">×</button>
        </div>

        <div className="bg-[#0f0f1a] rounded-lg p-4 mb-4">
          <TempChart profile={sim.profile} width={460} height={140} />
        </div>

        {/* Tabular data */}
        <div className="max-h-52 overflow-y-auto mb-4">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-[#1a1a2e]">
              <tr className="text-white/40 text-[10px] uppercase border-b border-white/10">
                <th className="text-left py-1 pr-4">Time (min)</th>
                <th className="text-left py-1">Temperature (°C)</th>
              </tr>
            </thead>
            <tbody>
              {sim.profile.map((p, i) => (
                <tr key={i} className="border-b border-white/5 text-white/70">
                  <td className="py-1 pr-4 tabular-nums">{p.time_min.toFixed(1)}</td>
                  <td className="py-1 tabular-nums font-medium" style={{
                    color: p.temp_c > 50 ? '#f87171' : p.temp_c < 0 ? '#60a5fa' : '#a3e635'
                  }}>
                    {p.temp_c > 0 ? '+' : ''}{p.temp_c}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {std && (
          <div className="grid grid-cols-2 gap-3 text-xs text-white/50 bg-[#0f0f1a] rounded p-3 mb-4">
            <div>Ramp rate: <span className="text-white/80">{std.ramp_rate_c_per_min} °C/min</span></div>
            <div>Dwell: <span className="text-white/80">{std.dwell_min} min</span></div>
            <div>Cycle time: <span className="text-white/80">{sim.profile[sim.profile.length - 1]?.time_min.toFixed(0)} min</span></div>
            <div>ΔT: <span className="text-white/80">{std.t_max_c - std.t_min_c} °C</span></div>
          </div>
        )}

        <div className="flex justify-end">
          <button onClick={onClose} className="px-4 py-1.5 bg-white/10 hover:bg-white/20 text-white/80 rounded text-sm">
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Ambient temperature edit dialog ─────────────────────────────────────────

function AmbientEditDialog({ sim, onClose }: { sim: SimulationCase; onClose: () => void }) {
  const updateSimCase = useSimStore((s) => s.updateSimCase)
  const [val, setVal] = useState(sim.ambientTemp_c)

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-[#1a1a2e] border border-white/20 rounded-lg p-5 w-72 shadow-2xl"
        onClick={(e) => e.stopPropagation()}>
        <h2 className="text-white text-sm font-semibold mb-3">Ambient Temperature</h2>
        <p className="text-white/40 text-xs mb-4">
          Reference temperature used as the starting point of each thermal cycle.
        </p>
        <div className="flex items-center gap-3 mb-5">
          <input type="number" step="1" value={val}
            onChange={(e) => setVal(Number(e.target.value))}
            className="flex-1 bg-[#0f0f1a] border border-white/20 rounded px-3 py-2 text-white text-sm"
          />
          <span className="text-white/50 text-sm">°C</span>
        </div>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white/80 rounded text-sm">
            Cancel
          </button>
          <button
            onClick={() => { updateSimCase(sim.id, { ambientTemp_c: val }); onClose() }}
            className="px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white rounded text-sm font-medium">
            Apply
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Simulation tree item ─────────────────────────────────────────────────────

function SimTreeItem({ sim }: { sim: SimulationCase }) {
  const [expanded,      setExpanded]      = useState(true)
  const [ctxMenu,       setCtxMenu]       = useState<{ x: number; y: number } | null>(null)
  const [showProfile,   setShowProfile]   = useState(false)
  const [showAmbient,   setShowAmbient]   = useState(false)

  const updateSimCase = useSimStore((s) => s.updateSimCase)
  const removeSimCase = useSimStore((s) => s.removeSimCase)
  const setJobState   = useSimStore((s) => s.setJobState)

  useEffect(() => {
    if (!ctxMenu) return
    const close = () => setCtxMenu(null)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [ctxMenu])

  const statusColor: Record<string, string> = {
    pending: 'text-white/40',
    running: 'text-amber-400 animate-pulse',
    done:    'text-green-400',
    error:   'text-red-400',
  }
  const statusIcon: Record<string, string> = {
    pending: '', running: '⏳', done: '✔', error: '✖',
  }

  const importedCvgPath   = useSimStore((s) => s.importedCvgPath)
  const sessionId         = useSimStore((s) => s.sessionId)
  const materialOverrides = useSimStore((s) => s.materialOverrides)
  const setPcprepNodes  = useSimStore((s) => s.setPcprepNodes)
  const setPcColorMode  = useSimStore((s) => s.setPcColorMode)
  const setPcVisible    = useSimStore((s) => s.setPcVisible)

  // ── handleSolve ────────────────────────────────────────────────────────────
  // Kicks off the solver and exits immediately.
  // Result loading is handled by the permanent solver://done listener in App.tsx
  // which is always mounted and uses useSimStore.getState() (zero stale-closure risk).
  async function handleSolve() {
    setCtxMenu(null)
    updateSimCase(sim.id, { status: 'running' })

    const sid     = sessionId
    const simName = sim.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)
    const simId   = sim.id

    if (!sid) {
      updateSimCase(simId, { status: 'error' })
      setJobState({ status: 'error', message: 'No active session — import a board file first.' })
      return
    }

    const globalPcprep    = useSimStore.getState().pcprepPath
    const effectivePcprep = sim.pcprepPath ?? globalPcprep ?? undefined

    try {
      if (effectivePcprep) {
        if (!sim.pcprepPath) updateSimCase(simId, { pcprepPath: effectivePcprep })

        setJobState({ status: 'running', message: `Preparing .pcsim for "${sim.name}"…` })
        // Serialize material overrides: convert numeric keys to string IDs
        const matOverridesForPcsim: Record<string, Record<string, number>> = {}
        for (const [idNum, props] of Object.entries(materialOverrides)) {
          const flat: Record<string, number> = {}
          for (const [k, v] of Object.entries(props as Record<string, number>)) {
            flat[k.toUpperCase()] = v
          }
          if (Object.keys(flat).length > 0) matOverridesForPcsim[idNum] = flat
        }

        const pcsimPath = await invoke<string>('write_pcsim_file', {
          params: {
            session_id:          sid,
            sim_name:            simName,
            pcprep_path:         effectivePcprep,
            ambient_c:           sim.ambientTemp_c,
            curve_name:          sim.standardKey ?? 'user-profile',
            profile_pts:         sim.profile.map((p) => [p.time_min, p.temp_c]),
            n_cycles:            sim.nCycles,
            pad_d_mm:            sim.padDiameter_mm  ?? 0.5,
            solder_h_mm:         sim.solderHeight_mm ?? 0.30,
            solder_alloy:        sim.solderMaterial  ?? 'SAC305',
            material_overrides:  Object.keys(matOverridesForPcsim).length > 0
                                   ? matOverridesForPcsim : null,
          },
        })
        updateSimCase(simId, { pcsimPath })
        setJobState({ status: 'running', message: `"${sim.name}" solving in background…` })
        await invoke('run_solver', { simId, pcsimPath, sessionId: sid, simName })

      } else if (importedCvgPath) {
        setJobState({ status: 'running', message: `Auto-generating point cloud for "${sim.name}"…` })
        // run_solver_auto runs rpim_pc synchronously (fast), then solver in background.
        // It returns the pcprep path so we can show the body cloud right away.
        const pcprepPath = await invoke<string>('run_solver_auto', {
          simId,
          cvgPath:    importedCvgPath,
          sessionId:  sid,
          simName,
          ambientC:   sim.ambientTemp_c,
          curveName:  sim.standardKey ?? 'user-profile',
          profilePts: sim.profile.map((p) => [p.time_min, p.temp_c]),
          nCycles:    sim.nCycles,
        })
        // Immediately load the pcprep so the point cloud appears while solver runs
        if (pcprepPath) {
          updateSimCase(simId, { pcprepPath })
          useSimStore.getState().setPcprepPath(pcprepPath)
          setJobState({ status: 'running', message: `"${sim.name}" solving in background — loading point cloud…` })
          try {
            const allNodes = await invoke<Array<{ x: number; y: number; z: number; bodyName: string; faceTag: string }>>(
              'read_pcprep_all_nodes', { pcprepPath, maxNodes: 80000 }
            )
            if (allNodes?.length > 0) {
              setPcprepNodes(allNodes)
              setPcColorMode('body')
              setPcVisible(true)
            }
          } catch { /* non-fatal — App.tsx solver://done handler will load it */ }
          setJobState({ status: 'running', message: `"${sim.name}" solving in background…` })
        }

      } else {
        updateSimCase(simId, { status: 'error' })
        setJobState({ status: 'error', message: 'No board file — import an IPC-2581 file first.' })
      }
    } catch (err) {
      updateSimCase(simId, { status: 'error' })
      setJobState({ status: 'error', message: String(err) })
    }
  }

  // Can solve when we have a pcprep OR when we have a CVG to auto-generate from
  const canSolve = !!(sim.pcprepPath || importedCvgPath)

  return (
    <>
      {/* Root row */}
      <div
        className="flex items-center gap-1 px-2 py-1 hover:bg-white/5 rounded cursor-pointer group select-none"
        onContextMenu={(e) => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY }) }}
        onClick={() => setExpanded(!expanded)}
      >
        <span className="text-white/30"><ChevronIcon open={expanded} /></span>
        <span className="text-violet-400"><FlaskIcon /></span>
        <span className="flex-1 text-white/80 text-xs font-medium truncate ml-1">{sim.name}</span>
        {statusIcon[sim.status] && (
          <span className={`text-[10px] ${statusColor[sim.status]}`}>{statusIcon[sim.status]}</span>
        )}
        {/* Quick Solve button */}
        {canSolve && sim.status !== 'running' && (
          <button
            onClick={(e) => { e.stopPropagation(); void handleSolve() }}
            title="Solve this simulation"
            className="opacity-0 group-hover:opacity-100 text-green-400 hover:text-green-300 transition-all"
          >
            <PlayIcon />
          </button>
        )}
      </div>

      {/* Children */}
      {expanded && (
        <div className="ml-6 border-l border-white/8 pl-2 mb-1">
          {/* Ambient Temperature */}
          <div
            className="flex items-center gap-1.5 px-2 py-1 hover:bg-white/5 rounded cursor-pointer group"
            onDoubleClick={() => setShowAmbient(true)}
            title="Double-click to edit ambient temperature"
          >
            <span className="text-blue-400"><ThermometerIcon /></span>
            <span className="text-white/60 text-xs flex-1">Ambient Temperature</span>
            <span className="text-white/40 text-xs tabular-nums">{sim.ambientTemp_c}°C</span>
          </div>

          {/* Thermal Cycling */}
          <div
            className="flex items-center gap-1.5 px-2 py-1 hover:bg-white/5 rounded cursor-pointer group"
            onDoubleClick={() => setShowProfile(true)}
            title="Double-click to view thermal cycle profile"
          >
            <span className="text-violet-400"><WaveIcon /></span>
            <span className="text-white/60 text-xs flex-1">Thermal Cycling</span>
            <span className="text-white/40 text-xs tabular-nums">{sim.nCycles} cycles</span>
          </div>

          {/* Solder alloy + geometry */}
          <div className="flex items-center gap-1.5 px-2 py-1">
            {/* solder drop icon */}
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" className="text-yellow-500/70 shrink-0">
              <path d="M12 2C12 2 5 10 5 15a7 7 0 0014 0C19 10 12 2 12 2z"/>
            </svg>
            <span className="text-white/60 text-xs flex-1">
              {sim.solderMaterial ?? 'SAC305'}
            </span>
            <span className="text-white/30 text-[10px] tabular-nums">
              ⌀{(sim.padDiameter_mm ?? 0.5).toFixed(2)} mm
              &nbsp;·&nbsp;
              h {(sim.solderHeight_mm ?? 0.30).toFixed(2)} mm
            </span>
          </div>
        </div>
      )}

      {/* Context menu */}
      {ctxMenu && (
        <div
          className="fixed bg-[#1a1a2e] border border-white/20 rounded shadow-xl z-50 py-1 min-w-36"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <CtxItem icon={<PlayIcon />} label="Solve" disabled={!canSolve} onClick={handleSolve} />
          <div className="border-t border-white/10 my-1" />
          <CtxItem icon={<TrashIcon />} label="Delete" danger onClick={() => { removeSimCase(sim.id); setCtxMenu(null) }} />
        </div>
      )}

      {showProfile && <ProfileViewDialog sim={sim} onClose={() => setShowProfile(false)} />}
      {showAmbient && <AmbientEditDialog sim={sim}  onClose={() => setShowAmbient(false)} />}
    </>
  )
}

function CtxItem({ icon, label, onClick, disabled, danger }: {
  icon: React.ReactNode; label: string
  onClick: () => void; disabled?: boolean; danger?: boolean
}) {
  return (
    <button
      onClick={disabled ? undefined : onClick}
      className={`w-full text-left px-3 py-1.5 text-xs flex items-center gap-2 ${
        disabled ? 'text-white/25 cursor-not-allowed'
        : danger  ? 'text-red-400 hover:bg-red-500/10'
        : 'text-white/70 hover:bg-white/8 hover:text-white'
      }`}
    >
      {icon}{label}
    </button>
  )
}

// ─── Main SimulationBrowser ───────────────────────────────────────────────────

export default function SimulationBrowser() {
  const simCases    = useSimStore((s) => s.simCases)
  const addSimCase  = useSimStore((s) => s.addSimCase)

  const [newSimType, setNewSimType] = useState<'standard' | 'user-defined' | null>(null)

  // Listen for Physics menu dispatches
  const handleNewSim = useCallback((e: Event) => {
    const detail = (e as CustomEvent<string>).detail
    setNewSimType(detail as 'standard' | 'user-defined')
  }, [])

  useEffect(() => {
    window.addEventListener('new-sim', handleNewSim)
    return () => window.removeEventListener('new-sim', handleNewSim)
  }, [handleNewSim])

  // Listen for real-time solver progress lines emitted as job://progress events.
  // rpim_solver prints:  "  Progress : N/M joints (X%) — ETA Ys"
  // We forward these to the status pill for live feedback.
  //
  // NOTE: solver *completion* (status → done, result loading) is handled entirely
  // by the permanent solver://done listener in App.tsx — not here.
  useEffect(() => {
    const unlisten = listen<{ step: string; line: string; done: boolean; error?: string }>(
      'job://progress',
      (ev) => {
        const line = ev.payload.line ?? ''
        if (line.includes('joints') && (line.includes('%') || line.includes('ETA'))) {
          const msg = line.trim().replace(/^Progress\s*:\s*/i, '')
          useSimStore.getState().setJobState({ status: 'running', message: msg })
        }
      }
    ).then((fn) => fn)
    return () => { void unlisten.then((fn) => fn()) }
  }, [])

  function createSim(partial: Omit<SimulationCase, 'id' | 'status'>) {
    const id = `sim-${Date.now()}`
    addSimCase({ ...partial, id, status: 'pending' })
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/8 shrink-0">
        <span className="text-white/50 text-[10px] uppercase tracking-wider">Simulations</span>
        <div className="flex gap-1">
          <button
            onClick={() => setNewSimType('standard')}
            title="New standardised simulation"
            className="text-[10px] text-violet-300 hover:text-violet-100 px-2 py-0.5 rounded hover:bg-violet-600/20 transition-colors"
          >
            + Standard
          </button>
          <button
            onClick={() => setNewSimType('user-defined')}
            title="New user-defined simulation"
            className="text-[10px] text-violet-300 hover:text-violet-100 px-2 py-0.5 rounded hover:bg-violet-600/20 transition-colors"
          >
            + Custom
          </button>
        </div>
      </div>

      {/* Tree */}
      <div className="flex-1 overflow-y-auto py-1">
        {simCases.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <p className="text-white/20 text-xs">No simulations yet.</p>
            <p className="text-white/15 text-xs mt-1">
              Use Physics → Solder Fatigue or the buttons above.
            </p>
          </div>
        ) : (
          simCases.map((s) => <SimTreeItem key={s.id} sim={s} />)
        )}
      </div>

      {/* Create dialog */}
      {newSimType && (
        <NewSimDialog
          simType={newSimType}
          onConfirm={createSim}
          onClose={() => setNewSimType(null)}
        />
      )}
    </div>
  )
}
