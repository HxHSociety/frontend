import { useState, useEffect, Component, type ReactNode, type ErrorInfo } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import Toolbar    from './components/Toolbar'
import LeftPanel  from './components/LeftPanel'
import Viewer3D   from './components/Viewer3D'
import ResultsPanel from './components/ResultsPanel'
import MenuBar    from './components/MenuBar'
import { useSimStore, type FatigueData } from './stores/simStore'
import { useUpdateCheck } from './hooks/useUpdateCheck'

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

// ─── Shared result-loading helper ─────────────────────────────────────────────
// Loads fatigue JSON + pcprep point cloud into the store.
// Called both from the solver://done handler and from the startup restore.
// Uses useSimStore.getState() throughout so it is safe to call from any context
// (no stale React closure can affect it).

export async function loadResultsIntoStore(
  resultPath:  string,
  creepPath:   string,
  pcprepPath?: string | null,
): Promise<void> {
  const store = useSimStore.getState()

  // 1. Fatigue JSON → fills fatigueData → makes hasResults = true
  if (resultPath) {
    try {
      const jsonStr = await invoke<string>('read_json_file', { path: resultPath })
      store.setFatigueData(JSON.parse(jsonStr) as FatigueData)
      store.setFatiguePath(resultPath)
    } catch (e) {
      console.error('[loadResults] fatigue JSON read failed:', resultPath, e)
    }
  }

  // 2. Full-assembly point cloud (capped at 80k nodes for IPC speed)
  if (pcprepPath) {
    // Load data FIRST — setting pcprepPath triggers TraceLoader in Viewer3D, which
    // would race against these explicit loads and potentially overwrite the color mode
    // we set below.  By setting the path only after data is already in the store,
    // TraceLoader fires into a fully-populated store and its guard condition
    // (!fatigueData && creepNodes.length === 0) correctly stays false.
    try {
      const allNodes = await invoke<Array<{
        x: number; y: number; z: number; bodyName: string; faceTag: string
      }>>('read_pcprep_all_nodes', { pcprepPath, maxNodes: 80000 })
      if (allNodes && allNodes.length > 0) {
        store.setPcprepNodes(allNodes)
      }
    } catch (e) {
      console.warn('[loadResults] read_pcprep_all_nodes failed:', e)
    }

    // PCB trace nodes (metal-fraction colour mode, tiny ~1 k nodes)
    try {
      const raw = await invoke<Array<{
        x: number; y: number; z: number; metalFraction: number; faceTag: string
      }>>('read_trace_map', { pcprepPath })
      if (raw && raw.length > 0) store.setTraceNodes(raw)
    } catch { /* non-fatal */ }

    // Set path last — TraceLoader will now fire into an already-populated store
    store.setPcprepPath(pcprepPath)
  }

  // 3. Persist the creep path; activate the point cloud viewer
  // setCreepPcresPath is set AFTER all other data is loaded so that when
  // CreepLoader fires it sees a fully-initialised store.
  if (creepPath) store.setCreepPcresPath(creepPath)
  const st = useSimStore.getState()
  const hasData = st.pcprepNodes.length > 0 || st.traceNodes.length > 0
  if (hasData) {
    store.setPcColorMode(st.pcprepNodes.length > 0 ? 'body' : 'metal_fraction')
    store.setPcVisible(true)
  }
}

export default function App() {
  const {
    setSessionId,
    setSessionDirs,
    setModelPath,
    setFatiguePath,
    setThermalCsvPath,
  } = useSimStore()
  const [isNewProject, setIsNewProject] = useState<boolean | null>(null)
  const { newVersion } = useUpdateCheck()
  const [updateDismissed, setUpdateDismissed] = useState(false)

  // ── Startup: restore last session ──────────────────────────────────────────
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

            // Set paths that drive simple loaders or are read directly by sub-components.
            // pcprepPath and creepPcresPath are intentionally NOT set here — they are
            // set inside loadResultsIntoStore AFTER their node data is loaded, so that
            // TraceLoader and CreepLoader fire into an already-populated store and cannot
            // race with the explicit loads below.
            if (status.thermalCsv)  { setThermalCsvPath(status.thermalCsv) }
            if (status.fatigueJson) { setFatiguePath(status.fatigueJson) }

            // Restore actual data so ResultsPanel + point cloud appear immediately.
            // Paths alone don't populate fatigueData / pcprepNodes; those must be
            // loaded explicitly for hasResults to flip to true.
            if (status.fatigueJson) {
              const creep = status.creepPcres
                ?? status.fatigueJson.replace('_solder_fatigue.json', '_creep.pcres')
              await loadResultsIntoStore(status.fatigueJson, creep, status.pcprep)

              // Synthetic sim-case so the SimulationBrowser shows previous results
              const store = useSimStore.getState()
              if (store.simCases.length === 0) {
                const restoredId = `restored-${session.sessionId}`
                store.addSimCase({
                  id:             restoredId,
                  name:           'Restored results',
                  type:           'standard',
                  ambientTemp_c:  25,
                  profile:        [],
                  nCycles:        5,
                  status:         'done',
                  resultPath:     status.fatigueJson,
                  pcprepPath:     status.pcprep    ?? undefined,
                  creepPcresPath: status.creepPcres ?? undefined,
                })
                store.setActiveResultSimId(restoredId)
              }
            } else if (status.pcprep) {
              // Session has a point cloud but no solve results yet — show the body cloud
              await loadResultsIntoStore('', '', status.pcprep).catch(() => {})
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
  }, [setSessionId, setSessionDirs, setModelPath, setFatiguePath, setThermalCsvPath])

  // ── Permanent solver://done listener ───────────────────────────────────────
  // Lives in App (always mounted) so it is never affected by child component
  // unmounts (e.g. left-panel collapse, tab switches).  Uses getState() for
  // every store read/write — zero stale-closure risk.
  useEffect(() => {
    type DonePayload = {
      simId: string; sessionId: string
      fatiguePath?: string; pcprepPath?: string; error?: string
    }

    const unlisten = listen<DonePayload>('solver://done', async (event) => {
      const { simId, sessionId, fatiguePath, pcprepPath: evtPcprep, error } = event.payload
      console.log('[App] solver://done received:', event.payload)

      const store = useSimStore.getState()
      const simCase = store.simCases.find((c) => c.id === simId)

      if (!simCase) {
        console.warn('[App] solver://done: no matching sim case for simId:', simId, '— known ids:', store.simCases.map((c) => c.id))
        return
      }

      if (error) {
        console.warn('[App] solver//done: solver reported error:', error)
        store.updateSimCase(simId, { status: 'error' })
        store.setJobState({ status: 'error', message: `Solver failed: ${error}` })
        return
      }

      // ── Scan the session directory as the authoritative source of truth ──
      try {
        type SStatus = {
          modelGlb: string|null; pcprep: string|null; thermalCsv: string|null
          fatigueJson: string|null; creepPcres: string|null
        }
        store.setJobState({ status: 'running', message: 'Loading results…' })
        const status = await invoke<SStatus>('get_session_status', { sessionId })
        console.log('[App] solver//done: session status:', status)

        const resultPath  = status.fatigueJson ?? fatiguePath ?? null
        const pcprepFound = status.pcprep ?? evtPcprep ?? simCase.pcprepPath ?? store.pcprepPath ?? null

        if (!resultPath) {
          store.updateSimCase(simId, { status: 'error' })
          store.setJobState({
            status: 'error',
            message: 'Solve finished but no output files found — check rpim_solver.log.',
          })
          return
        }

        const creepPath = status.creepPcres
          ?? resultPath.replace('_solder_fatigue.json', '_creep.pcres')

        // ── Load data FIRST so fatigueData is set before hasResults flips ──
        // If we mark status:'done' first, ResultsPanel mounts with an empty
        // store, defaults to the 'nonlinear' (CreepTab), and that tab's own
        // useEffect then loads BOTH fatigue + creep — pinning the UI on
        // CreepTab and hiding the Fatigue summary the user is looking for.
        // Loading first means ResultsPanel only mounts once fatigueData is
        // ready, so availableSets = ['fatigue'] and FatigueTab opens directly.
        await loadResultsIntoStore(resultPath, creepPath, pcprepFound)

        // Wire up the sim case now that data is in the store
        store.updateSimCase(simId, {
          status: 'done',
          resultPath,
          creepPcresPath: creepPath,
          ...(pcprepFound ? { pcprepPath: pcprepFound } : {}),
        })
        store.setActiveResultSimId(simId)
        store.setJobState({ status: 'done', message: `"${simCase.name}" solved ✔` })

      } catch (scanErr) {
        console.error('[App] solver://done: scan/load failed:', scanErr)
        useSimStore.getState().updateSimCase(simId, { status: 'error' })
        useSimStore.getState().setJobState({
          status: 'error',
          message: `Could not load results: ${scanErr}`,
        })
      }
    }).then((fn) => fn)

    return () => { void unlisten.then((fn) => fn()) }
  }, [])   // runs once on mount, never re-registers

  // Results panel appears when solver output is available or a simulation has finished.
  const hasResults = useSimStore(
    (s) => s.fatigueData !== null || s.creepNodes.length > 0 || s.simCases.some(c => c.status === 'done')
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
        {newVersion && !updateDismissed && (
          <div className="flex items-center justify-between px-4 py-1.5 bg-violet-700/90 text-white text-xs shrink-0 z-50">
            <span>
              🚀 ElectroniX <strong>{newVersion}</strong> is available —{' '}
              <a
                href={`https://github.com/electronix-app/ElectroniX/releases/latest`}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-violet-200"
              >
                Download update
              </a>
            </span>
            <button
              onClick={() => setUpdateDismissed(true)}
              className="ml-4 text-white/60 hover:text-white leading-none"
              aria-label="Dismiss update notification"
            >
              ✕
            </button>
          </div>
        )}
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
