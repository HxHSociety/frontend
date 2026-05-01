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
    setPcSettings(s)
    onGenerate(JSON.stringify(s, null, 2))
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

        {/* ── Node Density ── */}
        <section className="mb-5">
          <h3 className="text-white/60 text-xs uppercase tracking-wider mb-3">Node Density</h3>
          <p className="text-white/35 text-[11px] mb-4 leading-relaxed">
            NX × NY = node grid across each body's footprint. NZ = nodes through thickness.
            PCB layers share one 200 × 200 grid across the full board; the <em>PCB substrate</em>
            row controls that grid. Solder joints use a separate per-joint grid (keep ≤ 10 × 10
            to avoid generating millions of nodes).
          </p>

          <div className="space-y-4">
            {/* PCB substrate — wildcard for all PCB layers */}
            <div>
              <ResRow
                label="PCB layers  (NX × NY = board-wide grid)"
                res={s.bodies.PCB_substrate}
                onChange={(r) => updBody('PCB_substrate', r)}
              />
              <p className="text-white/30 text-[10px] mt-1 ml-1">
                ≈ {(s.bodies.PCB_substrate.nx * s.bodies.PCB_substrate.ny).toLocaleString()} nodes/layer
                (metal-fraction map resolution)
              </p>
            </div>

            {/* Solder joints — wildcard for all solder_* bodies */}
            <div>
              <ResRow
                label="Solder joints  (NX × NY × NZ per joint)"
                res={s.bodies.solder_joints}
                onChange={(r) => updBody('solder_joints', r)}
              />
              <p className="text-white/30 text-[10px] mt-1 ml-1">
                {s.bodies.solder_joints.nx} × {s.bodies.solder_joints.ny} × {s.bodies.solder_joints.nz}
                {' = '}
                {(s.bodies.solder_joints.nx * s.bodies.solder_joints.ny * s.bodies.solder_joints.nz).toLocaleString()} nodes/joint
                {' — keep ≤ 10×10×3 for fast solve'}
              </p>
            </div>

            {/* Default for components */}
            <div className="border-t border-white/10 pt-3">
              <ResRow
                label="Components / other bodies (default)"
                res={s.default}
                onChange={updDefault}
              />
            </div>
          </div>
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
