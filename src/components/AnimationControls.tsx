/**
 * AnimationControls.tsx
 *
 * Compact HTML overlay rendered on top of the 3D viewport.
 * Appears whenever creep solver results are available (creepNodes.length > 0).
 *
 * Controls:
 *   • Mode selector  — switch between Displacement (|u|) and Creep Energy (ΔW)
 *   • Play / Pause   — drive the useFrame animation in PointCloudLayer
 *   • Reset          — jump scrubber back to t = 0
 *   • Scrubber       — manually scrub through one thermal cycle (0 → peak → 0)
 *   • Amplification  — multiply displacements by N× so µm-scale motion is visible
 *
 * Architecture note:
 *   The actual animation loop lives in PointCloudLayer (useFrame).  This panel
 *   only reads / writes the Zustand store; it has no direct WebGL coupling.
 */

import { useSimStore, type PcColorMode } from '../stores/simStore'

// ── Icons (inline SVG, no dependency) ────────────────────────────────────────

const PlayIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
    <polygon points="5,3 19,12 5,21" />
  </svg>
)
const PauseIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
    <rect x="6"  y="4" width="4" height="16" />
    <rect x="14" y="4" width="4" height="16" />
  </svg>
)
const ResetIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
    <polyline points="1 4 1 10 7 10" />
    <path d="M3.51 15a9 9 0 1 0 .49-4.5" />
  </svg>
)

// ── Slider ────────────────────────────────────────────────────────────────────

function Slider({
  value, min, max, step, onChange, className = '',
}: {
  value: number; min: number; max: number; step: number
  onChange: (v: number) => void; className?: string
}) {
  return (
    <input
      type="range"
      min={min} max={max} step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className={`h-1 rounded cursor-pointer accent-violet-500 ${className}`}
    />
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function AnimationControls() {
  const {
    creepNodes,
    pcColorMode, pcVisible,
    animationT, animationPlaying, dispAmplification,
    setAnimationT, setAnimationPlaying, setDispAmplification,
    setPcColorMode, setPcVisible,
  } = useSimStore()

  // Only appear when creep solver results are loaded
  if (creepNodes.length === 0) return null

  const isDeformMode =
    pcColorMode === 'displacement_mag' || pcColorMode === 'creep_energy'

  // ── Handlers ──────────────────────────────────────────────────────────────

  function activateDeformation() {
    if (!pcVisible) setPcVisible(true)
    setPcColorMode('displacement_mag')
    // Reset to start so the user sees clean playback from rest state
    setAnimationT(0)
    setAnimationPlaying(false)
  }

  function handleTogglePlay() {
    if (!isDeformMode) {
      activateDeformation()
      return
    }
    if (animationPlaying) {
      setAnimationPlaying(false)
    } else {
      // If at the end of cycle, restart from beginning
      if (animationT >= 0.99) setAnimationT(0)
      setAnimationPlaying(true)
    }
  }

  function handleReset() {
    setAnimationPlaying(false)
    setAnimationT(0)
  }

  function handleScrub(v: number) {
    setAnimationPlaying(false)   // pause while scrubbing
    setAnimationT(v)
  }

  function handleModeChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const mode = e.target.value as PcColorMode
    if (!pcVisible) setPcVisible(true)
    setPcColorMode(mode)
    if (!isDeformMode) {
      // First time entering deform mode — reset scrubber
      setAnimationT(0)
      setAnimationPlaying(false)
    }
  }

  // ── Cycle phase label (shown next to the scrubber) ────────────────────────
  // sin(t·π): 0%=rest, 50%=peak deformation, 100%=back to rest
  const phasePct  = Math.round(animationT * 100)
  const peakPct   = Math.round(Math.sin(animationT * Math.PI) * 100)
  const phaseLabel =
    phasePct <= 2   ? 'Rest'
    : phasePct < 48 ? `▲ ${peakPct}%`
    : phasePct < 53 ? 'Peak'
    : phasePct < 98 ? `▼ ${peakPct}%`
    : 'Rest'

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div
      className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 pointer-events-auto"
      style={{ minWidth: 440 }}
    >
      <div className="bg-[#0d0d1a]/90 border border-white/10 rounded-xl px-4 py-2.5
                      backdrop-blur-md shadow-2xl flex items-center gap-3">

        {/* ── Mode selector ── */}
        <select
          value={isDeformMode ? pcColorMode : 'displacement_mag'}
          onChange={handleModeChange}
          className="bg-[#1a1a2e] border border-white/15 rounded-lg px-2 py-1 text-xs
                     text-white/80 cursor-pointer focus:outline-none focus:border-violet-500/60
                     appearance-none pr-6"
          style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' fill='none'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%23ffffff66' stroke-width='1.5' stroke-linecap='round'/%3E%3C/svg%3E\")", backgroundRepeat: 'no-repeat', backgroundPosition: 'right 6px center' }}
          title="Contour field"
        >
          <option value="displacement_mag">Displacement |u|</option>
          <option value="creep_energy">Creep Energy ΔW</option>
        </select>

        {/* ── Divider ── */}
        <div className="w-px h-5 bg-white/15 flex-shrink-0" />

        {/* ── Playback buttons ── */}
        <button
          onClick={handleReset}
          title="Reset to start"
          className="text-white/50 hover:text-white/90 transition-colors flex-shrink-0"
        >
          <ResetIcon />
        </button>

        <button
          onClick={handleTogglePlay}
          title={animationPlaying ? 'Pause' : 'Play thermal cycle animation'}
          className={`flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center
                      transition-colors ${
                        animationPlaying
                          ? 'bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                          : 'bg-violet-500/20 text-violet-300 hover:bg-violet-500/30'
                      }`}
        >
          {animationPlaying ? <PauseIcon /> : <PlayIcon />}
        </button>

        {/* ── Timeline scrubber ── */}
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <Slider
            value={animationT}
            min={0} max={1} step={0.001}
            onChange={handleScrub}
            className="flex-1"
          />
          <span
            className="text-xs tabular-nums w-14 text-right flex-shrink-0"
            style={{ color: animationPlaying ? '#fbbf24' : '#ffffff80' }}
          >
            {phaseLabel}
          </span>
        </div>

        {/* ── Divider ── */}
        <div className="w-px h-5 bg-white/15 flex-shrink-0" />

        {/* ── Amplification slider ── */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="text-white/40 text-[10px] uppercase tracking-wider">Amp</span>
          <Slider
            value={dispAmplification}
            min={1} max={1000} step={1}
            onChange={setDispAmplification}
            className="w-20"
          />
          <span className="text-white/65 text-xs tabular-nums w-12 text-right">
            {dispAmplification}×
          </span>
        </div>

        {/* ── "Not active" hint ── */}
        {!isDeformMode && (
          <div
            className="absolute inset-0 rounded-xl flex items-center justify-center
                       bg-[#0d0d1a]/70 backdrop-blur-sm cursor-pointer"
            onClick={activateDeformation}
            title="Switch to displacement contour mode"
          >
            <span className="text-violet-300 text-xs font-medium">
              ▶ Show Deformation Animation
            </span>
          </div>
        )}
      </div>

      {/* Tiny legend below the bar */}
      {isDeformMode && (
        <div className="flex justify-between px-1 mt-1 text-[9px] text-white/30 pointer-events-none">
          <span>Rest (ambient)</span>
          <span>← Thermal cycle →</span>
          <span>Peak deformation</span>
          <span>Rest (ambient)</span>
        </div>
      )}
    </div>
  )
}
