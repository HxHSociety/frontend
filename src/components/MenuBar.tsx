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
  const sessionId       = useSimStore((s) => s.sessionId)
  const setSessionId    = useSimStore((s) => s.setSessionId)
  const setImportedCvg  = useSimStore((s) => s.setImportedCvg)
  const setJobState     = useSimStore((s) => s.setJobState)
  const setRpimConfig   = useSimStore((s) => s.setRpimConfig)
  const setPcprepPath   = useSimStore((s) => s.setPcprepPath)
  const setTraceNodes  = useSimStore((s) => s.setTraceNodes)
  const setPcVisible   = useSimStore((s) => s.setPcVisible)
  const setPcColorMode = useSimStore((s) => s.setPcColorMode)
  const setThermalCsvPath = useSimStore((s) => s.setThermalCsvPath)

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
    // Reset session so the next import creates a fresh folder.
    setSessionId(null)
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

  const setFatiguePath   = useSimStore((s) => s.setFatiguePath)
  const setModelPath     = useSimStore((s) => s.setModelPath)

  // ... (rest of the store selectors)

  async function handleImport() {
    try {
      setJobState({ status: 'running', message: 'Opening file picker…' })

      const tauriInvoke = getTauriInvoke()

      const selectedPath = await tauriInvoke('pick_file') as string | null
      if (!selectedPath) {
        setJobState({ status: 'idle', message: '' })
        return
      }

      const name = selectedPath.replace(/^.*[\\/]/, '')
      setImportedCvg(selectedPath, name)

      // Clear previous material state so Viewer3D regenerates default
      // assignments from the new model's mesh names after load.
      setRpimConfig(null)
      setPcprepPath(null)
      setModelPath(null)
      setFatiguePath(null)
      setThermalCsvPath(null)

      // Create a new session if one doesn't exist yet for this project.
      let sid = sessionId
      if (!sid) {
        const dirs = await tauriInvoke('new_session') as { sessionId: string }
        sid = dirs.sessionId
        setSessionId(sid)
      }

      setJobState({ status: 'running', message: `Converting ${name} → model.glb…` })
      const glbPath = await tauriInvoke('run_import', { cvgPath: selectedPath, sessionId: sid }) as string
      setModelPath(glbPath)

      // Verify the file was actually written and is accessible before switching UI state
      const exists = await tauriInvoke('check_model_exists', { sessionId: sid }) as boolean
      if (!exists) {
        throw new Error('GLB conversion finished but model.glb is missing from session folder.')
      }

      // Switch to main viewer only after GLB is ready.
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
    if (!importedCvgPath) return

    const tauriInvoke = getTauriInvoke()

    // Ensure a session exists (it should — import creates it, but guard anyway).
    let sid = sessionId
    if (!sid) {
      const dirs = await tauriInvoke('new_session') as { sessionId: string }
      sid = dirs.sessionId
      setSessionId(sid)
    }

    try {
      setJobState({ status: 'running', message: 'Generating point cloud…' })

      const result = await tauriInvoke('run_generate_pc', {
        cvgPath: importedCvgPath, configJson, sessionId: sid,
      }) as { pcprepPath: string; configPath: string; materialsPath: string }

      // Store pcprep path for trace map in Material Browser
      setPcprepPath(result.pcprepPath)

      // Load trace nodes into global store immediately so they appear in 3D
      try {
        const traceNodes = await tauriInvoke('read_trace_map', { pcprepPath: result.pcprepPath }) as any[]
        setTraceNodes(traceNodes)
        setPcColorMode('metal_fraction')
        setPcVisible(true)
      } catch (e) {
        console.warn('Could not auto-load trace nodes:', e)
      }

      // Thermal summary CSV follows the same stem
      const thermalCsv = result.pcprepPath.replace('.pcprep', '_thermal_summary.csv')
      setThermalCsvPath(thermalCsv)

      // Load and parse the body→material config written by rpim_pc
      try {
        const configStr = await tauriInvoke('read_json_file', { path: result.configPath }) as string
        const rpimCfg = JSON.parse(configStr) as RpimConfig
        setRpimConfig(rpimCfg)
      } catch {
        // config not available yet — non-fatal
      }

      setJobState({ status: 'done', message: `Point cloud ready` })
    } catch (err) {
      setJobState({ status: 'error', message: String(err) })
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
