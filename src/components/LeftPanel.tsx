import { useState } from 'react'
import AssemblyPanel    from './AssemblyPanel'
import SimulationBrowser from './SimulationBrowser'

// ── Tab definitions ───────────────────────────────────────────────────────────

type TabId = 'assembly' | 'simulation'

interface Tab {
  id:    TabId
  label: string
  icon:  React.ReactNode
  title: string
}

const AssemblyIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <rect x="3" y="3" width="7" height="7" rx="1" />
    <rect x="14" y="3" width="7" height="7" rx="1" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <rect x="14" y="14" width="7" height="7" rx="1" />
  </svg>
)

const SimIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M9 3h6M9 3v6l-4 9a1 1 0 0 0 .9 1.4h12.2A1 1 0 0 0 22 18l-4-9V3"/>
  </svg>
)

const PinIcon = ({ active }: { active: boolean }) => (
  <svg width="12" height="12" viewBox="0 0 24 24"
    fill={active ? 'currentColor' : 'none'}
    stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
  </svg>
)

const TABS: Tab[] = [
  { id: 'assembly',   label: 'Assembly',   icon: <AssemblyIcon />, title: 'Assembly — GLB body tree' },
  { id: 'simulation', label: 'Simulation', icon: <SimIcon />,      title: 'Simulation — thermal cycling cases' },
]

// ── LeftPanel ─────────────────────────────────────────────────────────────────

export default function LeftPanel() {
  const [activeTab, setActiveTab] = useState<TabId>('assembly')
  const [pinned,    setPinned]    = useState(true)   // pinned = always visible
  const [open,      setOpen]      = useState(true)   // panel open/closed

  const showPanel = pinned || open

  function handleTabClick(id: TabId) {
    if (activeTab === id && !pinned) {
      // toggle collapse when clicking same tab unpinned
      setOpen(!open)
    } else {
      setActiveTab(id)
      setOpen(true)
    }
  }

  return (
    <div className="flex shrink-0 h-full">

      {/* ── Activity bar (tab icons) ──────────────────────────── */}
      <div className="w-9 flex flex-col items-center py-2 gap-1 bg-[#0d0d1a] border-r border-white/8 shrink-0">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => handleTabClick(tab.id)}
            title={tab.title}
            className={`w-7 h-7 flex items-center justify-center rounded transition-colors ${
              activeTab === tab.id && showPanel
                ? 'text-white bg-white/15 border-l-2 border-violet-400'
                : 'text-white/35 hover:text-white/70 hover:bg-white/8'
            }`}
          >
            {tab.icon}
          </button>
        ))}

        {/* Spacer */}
        <div className="flex-1" />

        {/* Pin toggle */}
        <button
          onClick={() => { setPinned(!pinned); if (pinned) setOpen(false) }}
          title={pinned ? 'Unpin panel (auto-hide)' : 'Pin panel (always visible)'}
          className={`w-7 h-7 flex items-center justify-center rounded transition-colors mb-1 ${
            pinned ? 'text-violet-400 hover:text-violet-200' : 'text-white/25 hover:text-white/50'
          }`}
        >
          <PinIcon active={pinned} />
        </button>
      </div>

      {/* ── Panel content ─────────────────────────────────────── */}
      {showPanel && (
        <div
          className="w-56 flex flex-col bg-[#111122] border-r border-white/10 shrink-0 h-full"
          onMouseLeave={() => { if (!pinned) setOpen(false) }}
        >
          {/* Tab header */}
          <div className="flex items-center border-b border-white/10 shrink-0">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-[11px] font-medium transition-colors border-b-2 ${
                  activeTab === tab.id
                    ? 'text-white border-violet-500 bg-white/5'
                    : 'text-white/40 border-transparent hover:text-white/70 hover:bg-white/5'
                }`}
              >
                <span className="opacity-70">{tab.icon}</span>
                {tab.label}
              </button>
            ))}
          </div>

          {/* Content */}
          <div className="flex-1 overflow-hidden">
            {activeTab === 'assembly'   && <AssemblyPanel />}
            {activeTab === 'simulation' && <SimulationBrowser />}
          </div>
        </div>
      )}
    </div>
  )
}
