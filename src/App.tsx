import { useState, useEffect, Component, type ReactNode, type ErrorInfo } from 'react'
import { invoke } from '@tauri-apps/api/core'
import Toolbar    from './components/Toolbar'
import LeftPanel  from './components/LeftPanel'
import Viewer3D   from './components/Viewer3D'
import ResultsPanel from './components/ResultsPanel'
import MenuBar    from './components/MenuBar'
import { useSimStore } from './stores/simStore'

// ─── Error boundary ───────────────────────────────────────────────────────────
// Catches any render-time exception in the subtree and shows a recovery UI
// instead of a blank white screen.

interface EBState { hasError: boolean; message: string }

class AppErrorBoundary extends Component<{ children: ReactNode }, EBState> {
  constructor(props: { children: ReactNode }) {
    super(props)
    this.state = { hasError: false, message: '' }
  }

  static getDerivedStateFromError(err: unknown): EBState {
    const msg = err instanceof Error ? err.message : String(err)
    return { hasError: true, message: msg }
  }

  componentDidCatch(err: Error, info: ErrorInfo) {
    console.error('[AppErrorBoundary] Render error:', err, info.componentStack)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col w-screen h-screen bg-[#0d0d1a] items-center justify-center gap-4 p-8">
          <div className="text-3xl">⚠️</div>
          <p className="text-red-400 text-sm font-semibold">A rendering error occurred</p>
          <p className="text-white/50 text-xs text-center max-w-sm break-words">{this.state.message}</p>
          <button
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm rounded"
          >
            Try to recover
          </button>
          <p className="text-white/25 text-[10px]">Check the browser console (F12) for details.</p>
        </div>
      )
    }
    return this.props.children
  }
}

// Show a prominent warning when the app is opened in a plain browser instead
// of the Tauri native window.  The IPC bridge (__TAURI_INTERNALS__) is only
// injected by the Tauri WebView — without it, no Rust commands work.
function NotTauriWarning() {
  const isTauri = !!(window as any).__TAURI_INTERNALS__
  if (isTauri) return null
  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="bg-[#1a1a2e] border border-amber-500/60 rounded-xl p-8 max-w-md text-center shadow-2xl">
        <div className="text-amber-400 text-4xl mb-4">⚠️</div>
        <h2 className="text-white text-xl font-semibold mb-2">Open in the Tauri window</h2>
        <p className="text-white/60 text-sm leading-relaxed">
          You are viewing this page in a browser (<code className="text-amber-300">http://localhost:5173</code>).
          The Tauri desktop window has not appeared yet or the build is still compiling.
        </p>
        <p className="text-white/50 text-xs mt-4">
          Run <code className="text-green-300">npm run dev</code> from <code className="text-green-300">D:\ElectroniX</code>,
          wait for Cargo to finish, then use the native window that appears.
        </p>
      </div>
    </div>
  )
}

export default function App() {
  const {
    setSessionId,
    setSessionDirs,
    setModelPath,
    setPcprepPath,
    setFatiguePath,
    setThermalCsvPath,
    setCreepPcresPath,
  } = useSimStore()
  const [isNewProject, setIsNewProject] = useState<boolean | null>(null)

  useEffect(() => {
    const startup = async () => {
      try {
        const session = await invoke<any>('get_startup_session')
        console.log('[App] Startup session:', session)

        if (session) {
          setSessionId(session.sessionId)
          setSessionDirs(session)

          const status = await invoke<any>('get_session_status', { sessionId: session.sessionId })
          console.log('[App] Session status:', status)

          if (status.modelGlb) {
            setModelPath(status.modelGlb)
            setIsNewProject(false)

            if (status.pcprep) {
              setPcprepPath(status.pcprep)
            }
            if (status.thermalCsv) {
              setThermalCsvPath(status.thermalCsv)
            }
            if (status.fatigueJson) {
              setFatiguePath(status.fatigueJson)
            }
            if (status.creepPcres) {
              setCreepPcresPath(status.creepPcres)
            }
          } else {
            setIsNewProject(true)
          }
        } else {
          setIsNewProject(true)
        }
      } catch (err) {
        console.error('[App] Startup failed:', err)
        setIsNewProject(true)
      }
    }
    startup()
  }, [setSessionId, setSessionDirs, setModelPath, setPcprepPath, setFatiguePath, setThermalCsvPath, setCreepPcresPath])

  // Show ResultsPanel only when at least one result set is available.
  // When mesh is loaded but nothing is solved yet, the panel stays hidden so
  // the full viewport is dedicated to the 3D model + point cloud.
  // NOTE: must be called here (before any conditional return) to comply with
  // the Rules of Hooks — hooks cannot be called after an early return.
  // Results panel only appears when solver output is available
  const hasResults = useSimStore(
    (s) => s.fatigueData !== null || s.creepNodes.length > 0
  )

  const handleNew    = () => setIsNewProject(true)
  const handleImport = (_path: string) => setIsNewProject(false)

  if (isNewProject === null) {
    return <div className="w-screen h-screen bg-[#0d0d1a]" />
  }

  if (isNewProject) {
    return (
      <div className="flex flex-col w-screen h-screen bg-[#0d0d1a] overflow-hidden">
        <NotTauriWarning />
        <MenuBar onNew={handleNew} onImport={handleImport} />
        <div className="flex-1 flex items-center justify-center flex-col gap-4">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.5" strokeLinecap="round" className="text-white/20">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="17 8 12 3 7 8"/>
            <line x1="12" y1="3" x2="12" y2="15"/>
          </svg>
          <p className="text-white/40 text-lg font-medium">No project open</p>
          <p className="text-white/25 text-sm">
            Use <span className="text-white/45 font-medium">File → Import IPC-2581</span> to open a board file
          </p>
        </div>
      </div>
    )
  }

  return (
    <AppErrorBoundary>
      <div className="flex flex-col w-screen h-screen bg-[#0d0d1a] overflow-hidden">
        <NotTauriWarning />
        <MenuBar onNew={handleNew} onImport={handleImport} />
        <Toolbar />
        <div className="flex flex-1 overflow-hidden">
          <LeftPanel />
          <AppErrorBoundary>
            <Viewer3D />
          </AppErrorBoundary>
          {hasResults && (
            <AppErrorBoundary>
              <ResultsPanel />
            </AppErrorBoundary>
          )}
        </div>
      </div>
    </AppErrorBoundary>
  )
}
