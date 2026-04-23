import { useSimStore } from '../stores/simStore'

export default function Toolbar() {
  const { fatigueData, colorMode, setColorMode } = useSimStore()
  const summary = fatigueData?.summary

  return (
    <header className="flex items-center gap-4 px-5 py-3 bg-[#0f0f1a] border-b border-white/10 select-none shrink-0">
      {/* Brand */}
      <div className="flex items-center gap-2 mr-4">
        <div className="w-7 h-7 rounded-md bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center text-white text-xs font-bold">
          EX
        </div>
        <span className="font-semibold text-white text-sm tracking-wide">ElectroniX</span>
        <span className="text-white/30 text-sm">|</span>
        <span className="text-white/50 text-xs">Reliability Workbench</span>
      </div>

      {/* Spacer */}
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

      {/* Divider */}
      {summary && <div className="w-px h-5 bg-white/10" />}

      {/* Colour mode toggle */}
      <div className="flex items-center gap-1 bg-white/5 rounded-lg p-1">
        <button
          onClick={() => setColorMode('risk')}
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
          className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
            colorMode === 'thermal'
              ? 'bg-blue-600 text-white'
              : 'text-white/50 hover:text-white/80'
          }`}
        >
          ΔT
        </button>
      </div>
    </header>
  )
}
