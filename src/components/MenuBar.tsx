import { useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import PointCloudDialog from './PointCloudDialog'
import { useSimStore } from '../stores/simStore'
import type { RpimConfig } from '../data/materialLibrary'

interface MenuBarProps {
  onNew:    () => void
  onImport: (filePath: string) => void
}

// ─── component ────────────────────────────────────────────────────────────────

export default function MenuBar({ onNew, onImport }: MenuBarProps) {
  const [openMenu,     setOpenMenu]     = useState<string | null>(null)
  const [showPcDialog, setShowPcDialog] = useState(false)

  const importedCvgPath = useSimStore((s) => s.importedCvgPath)
  const importedCvgName = useSimStore((s) => s.importedCvgName)
  const setImportedCvg  = useSimStore((s) => s.setImportedCvg)
  const setJobState     = useSimStore((s) => s.setJobState)
  const setTraceNodes   = useSimStore((s) => s.setTraceNodes)
  const setPcprepNodes  = useSimStore((s) => s.setPcprepNodes)
  const setPcVisible    = useSimStore((s) => s.setPcVisible)
  const setPcColorMode  = useSimStore((s) => s.setPcColorMode)
  const resetAll        = useSimStore((s) => s.resetAll)

  // ── menu routing ─────────────────────────────────────────────
  function handleMenuClick(menu: string) {
    setOpenMenu(openMenu === menu ? null : menu)
  }

  function handleItemClick(action: string) {
    setOpenMenu(null)
    switch (action) {
      case 'new':             return handleNew()
      case 'import-ipc2581':  return void handleImport()
      case 'export-glb':      return console.log('Export GLB — TODO')
      case 'export-pcrep':    return console.log('Export PCPREP — TODO')
      case 'generate':        return handleOpenGenerate()
    }
  }

  function handleNew() {
    // Wipe all state — next import will create a fresh session
    resetAll()
    onNew()
  }

  // ── import IPC-2581 (.cvg) via native file picker ─────────────
  // Resolve the best available Tauri invoke at call time (not import time) so
  // the check survives any WebView2 script-injection timing edge cases.
  function getTauriInvoke(): (cmd: string, args?: Record<string, unknown>) => Promise<unknown> {
    const g = window as any
    // window.__TAURI_INTERNALS__ — standard Tauri v2 IPC bridge (always present)
    if (g.__TAURI_INTERNALS__?.invoke) return g.__TAURI_INTERNALS__.invoke.bind(g.__TAURI_INTERNALS__)
    // window.__TAURI__.core.invoke — set by withGlobalTauri: true in tauri.conf.json
    if (g.__TAURI__?.core?.invoke)    return g.__TAURI__.core.invoke.bind(g.__TAURI__.core)
    // Imported @tauri-apps/api/core — works when __TAURI_INTERNALS__ is populated
    return invoke as (cmd: string, args?: Record<string, unknown>) => Promise<unknown>
  }

  async function handleImport() {
    const tauriInvoke = getTauriInvoke()
    try {
      setJobState({ status: 'running', message: 'Opening file picker…' })

      const selectedPath = await tauriInvoke('pick_file') as string | null
      if (!selectedPath) {
        setJobState({ status: 'idle', message: '' })
        return
      }

      // Wipe all previous session state — every import is a fresh start
      resetAll()

      const name = selectedPath.replace(/^.*[\\/]/, '')
      setImportedCvg(selectedPath, name)

      // Always create a new session for each import
      const dirs = await tauriInvoke('new_session') as { sessionId: string }
      const sid  = dirs.sessionId
      useSimStore.getState().setSessionId(sid)

      setJobState({ status: 'running', message: `Converting ${name} → model.glb…` })
      const glbPath = await tauriInvoke('run_import', { cvgPath: selectedPath, sessionId: sid }) as string
      useSimStore.getState().setModelPath(glbPath)

      // Switch to main viewer only after GLB is ready
      onImport(selectedPath)
      setJobState({ status: 'done', message: `Imported: ${name}` })
    } catch (err) {
      console.error('Import error:', err)
      setJobState({ status: 'error', message: String(err) })
    }
  }

  // ── Generate: open the settings dialog first ─────────────────
  function handleOpenGenerate() {
    if (!importedCvgPath) {
      setJobState({ status: 'error', message: 'Import a CVG file first (File → Import).' })
      return
    }
    setShowPcDialog(true)
  }

  // Called by the dialog when the user clicks "Generate"
  async function handleGenerate(configJson: string) {
    const store = useSimStore.getState()
    if (!store.importedCvgPath) return

    const tauriInvoke = getTauriInvoke()

    // Ensure a session exists (import always creates one, but guard anyway)
    let sid = store.sessionId
    if (!sid) {
      const dirs = await tauriInvoke('new_session') as { sessionId: string }
      sid = dirs.sessionId
      store.setSessionId(sid)
    }

    setJobState({ status: 'running', message: 'Generating point cloud…' })

    // ── Run rpim_pc — catch errors; we still scan for output below ────────────
    // rpim_pc sometimes exits non-zero even after writing the .pcprep
    // (e.g. post-processing step fails). We treat the filesystem as the
    // authoritative source of truth rather than the exit code.
    try {
      const result = await tauriInvoke('run_generate_pc', {
        cvgPath: store.importedCvgPath, configJson, sessionId: sid,
      }) as { pcprepPath: string; configPath: string; materialsPath: string }

      // Load body→material config written by rpim_pc (best-effort)
      try {
        const configStr = await tauriInvoke('read_json_file', { path: result.configPath }) as string
        store.setRpimConfig(JSON.parse(configStr) as RpimConfig)
      } catch { /* non-fatal */ }
    } catch (err) {
      console.warn('[handleGenerate] rpim_pc error (scanning for output anyway):', err)
    }

    // ── Scan session folder for actual output files ───────────────────────────
    try {
      type SStatus = {
        modelGlb: string | null; pcprep: string | null; thermalCsv: string | null
        fatigueJson: string | null; creepPcres: string | null
      }
      setJobState({ status: 'running', message: 'Scanning for point cloud files…' })
      const status = await tauriInvoke('get_session_status', { sessionId: sid }) as SStatus

      if (!status.pcprep) {
        setJobState({ status: 'error', message: 'Point cloud generation failed — no .pcprep found. Check rpim_pc.log.' })
        return
      }

      // ── .pcprep found → load point cloud mesh from pcprep ─────────────────
      store.setPcprepPath(status.pcprep)

      // ── 1. All-body structural nodes (body / face-tag colour mode) ─────────
      // read_pcprep_all_nodes reads EVERY *PCB_POINT_CLOUD and *POINT_CLOUD,BODY
      // section → gives us PCB layers + solder joints + components in one array.
      let allNodeCount = 0
      try {
        const allNodes = await tauriInvoke('read_pcprep_all_nodes', {
          pcprepPath: status.pcprep,
          maxNodes: 80000,   // cap IPC payload — 80k nodes is plenty for visualisation
        }) as Array<{ x: number; y: number; z: number; bodyName: string; faceTag: string }>
        if (allNodes && allNodes.length > 0) {
          setPcprepNodes(allNodes)
          allNodeCount = allNodes.length
        }
      } catch (e) {
        console.warn('[handleGenerate] pcprep all-nodes failed:', e)
      }

      // ── 2. PCB trace nodes (metal-fraction colour mode) ────────────────────
      // *PCB_POINT_CLOUD sections only — used for the copper-density overlay.
      let traceCount = 0
      try {
        const raw = await tauriInvoke('read_trace_map', { pcprepPath: status.pcprep }) as Array<{
          x: number; y: number; z: number; metalFraction: number; faceTag: string
        }>
        if (raw && raw.length > 0) {
          setTraceNodes(raw)
          traceCount = raw.length
        }
      } catch (e) {
        console.warn('[handleGenerate] trace nodes failed:', e)
      }

      const nodeCount = allNodeCount || traceCount

      // Activate point cloud view — prefer body mode (full assembly) when
      // pcprepNodes loaded, fall back to metal_fraction (PCB only).
      // Don't overwrite a post-solve displacement result.
      if (nodeCount > 0) {
        const st = useSimStore.getState()
        if (st.creepNodes.length === 0) {
          setPcColorMode(allNodeCount > 0 ? 'body' : 'metal_fraction')
          setPcVisible(true)
        }
      }

      // Only set thermalCsvPath if the file actually exists (checked by session status).
      // Never blindly point at a .csv path — loading a 200 MB file on every pcprep
      // generation would hang the UI.
      if (status.thermalCsv) {
        store.setThermalCsvPath(status.thermalCsv)
      }

      const label = nodeCount > 0
        ? `Point cloud ready — ${(nodeCount / 1000).toFixed(1)} k PCB nodes`
        : 'Point cloud generated (no PCB trace data to display)'
      setJobState({ status: 'done', message: label })
    } catch (scanErr) {
      setJobState({ status: 'error', message: `Point cloud scan failed: ${scanErr}` })
    }
  }

  // ─────────────────────────────────────────────────────────────
  return (
    <>
      <div
        className="flex items-center bg-[#0f0f1a] border-b border-white/10 px-2 py-1 select-none"
        onClick={() => setOpenMenu(null)}
      >
        {/* File */}
        <MenuItem label="File" id="file" openMenu={openMenu} onToggle={handleMenuClick}>
          <DropItem onClick={() => handleItemClick('new')}>New</DropItem>
          <Divider label="Import" />
          <DropItem indent onClick={() => handleItemClick('import-ipc2581')}>
            IPC-2581 (.cvg)
            {importedCvgName && (
              <span className="ml-2 text-white/30 text-xs truncate max-w-[120px]" title={importedCvgPath ?? ''}>
                {importedCvgName}
              </span>
            )}
          </DropItem>
          <Divider label="Export" />
          <DropItem indent onClick={() => handleItemClick('export-glb')}>GLB</DropItem>
          <DropItem indent onClick={() => handleItemClick('export-pcrep')}>PCPREP</DropItem>
        </MenuItem>

        {/* Point Clouds — single Generate item; opens settings dialog first */}
        <MenuItem label="Point Clouds" id="pointclouds" openMenu={openMenu} onToggle={handleMenuClick}>
          <DropItem
            onClick={() => handleItemClick('generate')}
            disabled={!importedCvgName}
            title={importedCvgName
              ? 'Configure node density then run rpim_pc'
              : 'Import a CVG file first'}
          >
            Generate…
          </DropItem>
        </MenuItem>

        {/* Physics — populated from SimulationBrowser via Physics menu */}
        <MenuItem label="Physics" id="physics" openMenu={openMenu} onToggle={handleMenuClick}>
          <Divider label="Solder Fatigue" />
          <DropItem indent onClick={() => { setOpenMenu(null); window.dispatchEvent(new CustomEvent('new-sim', { detail: 'standard' })) }}>
            Standard Loading…
          </DropItem>
          <DropItem indent onClick={() => { setOpenMenu(null); window.dispatchEvent(new CustomEvent('new-sim', { detail: 'user-defined' })) }}>
            User-Defined Loading…
          </DropItem>
        </MenuItem>

        {/* Status pill */}
        <StatusPill />
      </div>

      {showPcDialog && (
        <PointCloudDialog
          onClose={() => setShowPcDialog(false)}
          onGenerate={(json) => { setShowPcDialog(false); void handleGenerate(json) }}
        />
      )}
    </>
  )
}

// ─── sub-components ───────────────────────────────────────────────────────────

function MenuItem({
  label, id, openMenu, onToggle, children,
}: {
  label: string; id: string; openMenu: string | null
  onToggle: (id: string) => void; children: React.ReactNode
}) {
  return (
    <div className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        onClick={() => onToggle(id)}
        className={`px-3 py-1 rounded text-sm transition-colors ${
          openMenu === id
            ? 'text-white bg-white/15'
            : 'text-white/80 hover:text-white hover:bg-white/10'
        }`}
      >
        {label}
      </button>
      {openMenu === id && (
        <div className="absolute top-full left-0 mt-0.5 bg-[#1a1a2e] border border-white/20 rounded shadow-xl min-w-52 z-50 py-1">
          {children}
        </div>
      )}
    </div>
  )
}

function DropItem({
  children, onClick, indent = false, disabled = false, title,
}: {
  children: React.ReactNode; onClick: () => void
  indent?: boolean; disabled?: boolean; title?: string
}) {
  return (
    <button
      onClick={disabled ? undefined : onClick}
      title={title}
      className={`w-full text-left py-1.5 text-sm flex items-center gap-1 ${
        indent ? 'px-8' : 'px-4'
      } ${
        disabled
          ? 'text-white/30 cursor-not-allowed'
          : 'text-white/80 hover:text-white hover:bg-white/10'
      }`}
    >
      {children}
    </button>
  )
}

function Divider({ label }: { label?: string }) {
  return label
    ? <div className="px-4 pt-2 pb-0.5 text-white/40 text-[10px] uppercase tracking-wider">{label}</div>
    : <div className="border-t border-white/10 my-1" />
}

function StatusPill() {
  const { status, message } = useSimStore((s) => s.jobState)
  if (!message) return null

  const cls: Record<string, string> = {
    idle:    'bg-white/10 text-white/50',
    running: 'bg-amber-500/20 text-amber-300',
    done:    'bg-green-500/20 text-green-300',
    error:   'bg-red-500/20 text-red-300',
  }
  const icon: Record<string, string> = { idle: '', running: '⏳', done: '✔', error: '✖' }

  return (
    <div className={`ml-4 px-3 py-0.5 rounded-full text-xs flex items-center gap-1.5 max-w-xs ${cls[status]}`} title={message}>
      {icon[status] && <span>{icon[status]}</span>}
      <span className="truncate">{message.split('\n')[0]}</span>
    </div>
  )
}
