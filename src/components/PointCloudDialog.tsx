import { useState } from 'react'
import {
  useSimStore,
  type PointCloudSettings,
  type NodeRes,
} from '../stores/simStore'

// ── tiny helpers ─────────────────────────────────────────────────────────────

function NumInput({
  label, value, step = 1, min = 1,
  onChange,
}: {
  label: string; value: number; step?: number; min?: number
  onChange: (v: number) => void
}) {
  return (
    <div>
      <label className="block text-white/60 text-xs mb-1">{label}</label>
      <input
        type="number"
        step={step}
        min={min}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value) || min)}
        className="w-full bg-[#0f0f1a] border border-white/20 rounded px-2 py-1 text-white text-sm"
      />
    </div>
  )
}

function ResRow({
  label, res,
  onChange,
}: {
  label: string; res: NodeRes
  onChange: (r: NodeRes) => void
}) {
  return (
    <div>
      <h4 className="text-white/70 text-xs font-medium mb-1">{label}</h4>
      <div className="grid grid-cols-3 gap-2">
        <NumInput label="NX" value={res.nx} onChange={(v) => onChange({ ...res, nx: v })} />
        <NumInput label="NY" value={res.ny} onChange={(v) => onChange({ ...res, ny: v })} />
        <NumInput label="NZ" value={res.nz} onChange={(v) => onChange({ ...res, nz: v })} />
      </div>
    </div>
  )
}

// ── main dialog ───────────────────────────────────────────────────────────────

interface Props {
  onClose:    () => void
  /** Called with the serialised rpim_input.json when the user clicks Generate */
  onGenerate: (configJson: string) => void
}

export default function PointCloudDialog({ onClose, onGenerate }: Props) {
  const storedSettings = useSimStore((s) => s.pcSettings)
  const setPcSettings  = useSimStore((s) => s.setPcSettings)

  // local copy — only committed to store on OK
  const [s, setS] = useState<PointCloudSettings>(storedSettings)
  const [controlType, setControlType] = useState<'global' | 'local'>(
    'global'   // local mode lets you override per-body; global uses "default" for all
  )

  function updDefault(r: NodeRes) {
    setS((prev) => ({ ...prev, default: r }))
  }
  function updBody(key: keyof PointCloudSettings['bodies'], r: NodeRes) {
    setS((prev) => ({ ...prev, bodies: { ...prev.bodies, [key]: r } }))
  }
  function updRpim(key: keyof PointCloudSettings['rpim'], v: number) {
    setS((prev) => ({ ...prev, rpim: { ...prev.rpim, [key]: v } }))
  }

  function handleGenerate() {
    // If global mode, sync per-body resolutions to default
    const committed: PointCloudSettings = controlType === 'global'
      ? { ...s, bodies: { PCB_substrate: s.default, solder_joints: s.default } }
      : s
    setPcSettings(committed)
    onGenerate(JSON.stringify(committed, null, 2))
    onClose()
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div
        className="bg-[#1a1a2e] border border-white/20 rounded-lg p-6 w-[420px] max-h-[90vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-white text-base font-semibold mb-1">Point Cloud Control Settings</h2>
        <p className="text-white/40 text-xs mb-5">
          Configures <code className="text-white/60">rpim_input.json</code> passed to{' '}
          <code className="text-white/60">rpim_pc.exe</code>
        </p>

        {/* ── RPIM solver parameters ── */}
        <section className="mb-5">
          <h3 className="text-white/60 text-xs uppercase tracking-wider mb-3">RPIM Parameters</h3>
          <div className="grid grid-cols-3 gap-3">
            <NumInput
              label="Alpha (α_c)"
              value={s.rpim.alpha_c}
              step={0.1}
              min={0.1}
              onChange={(v) => updRpim('alpha_c', v)}
            />
            <NumInput
              label="Support radius ×"
              value={s.rpim.support_radius_multiplier}
              step={0.1}
              min={0.5}
              onChange={(v) => updRpim('support_radius_multiplier', v)}
            />
            <NumInput
              label="q"
              value={s.rpim.q}
              step={0.01}
              min={1.0}
              onChange={(v) => updRpim('q', v)}
            />
          </div>
        </section>

        {/* ── Control type ── */}
        <section className="mb-5">
          <h3 className="text-white/60 text-xs uppercase tracking-wider mb-3">Node Density</h3>
          <div className="flex gap-6 mb-4">
            {(['global', 'local'] as const).map((t) => (
              <label key={t} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="controlType"
                  checked={controlType === t}
                  onChange={() => setControlType(t)}
                  className="accent-violet-500"
                />
                <span className="text-white/80 text-sm capitalize">{t}</span>
              </label>
            ))}
          </div>

          {controlType === 'global' ? (
            <ResRow label="All bodies" res={s.default} onChange={updDefault} />
          ) : (
            <div className="space-y-4">
              <ResRow
                label="PCB substrate"
                res={s.bodies.PCB_substrate}
                onChange={(r) => updBody('PCB_substrate', r)}
              />
              <ResRow
                label="Solder joints"
                res={s.bodies.solder_joints}
                onChange={(r) => updBody('solder_joints', r)}
              />
              <div className="border-t border-white/10 pt-3">
                <ResRow
                  label="Default (components + other)"
                  res={s.default}
                  onChange={updDefault}
                />
              </div>
            </div>
          )}
        </section>

        {/* ── Actions ── */}
        <div className="flex justify-end gap-3 pt-2 border-t border-white/10">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white/80 rounded text-sm"
          >
            Cancel
          </button>
          <button
            onClick={handleGenerate}
            className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded text-sm font-medium"
          >
            Generate
          </button>
        </div>
      </div>
    </div>
  )
}
