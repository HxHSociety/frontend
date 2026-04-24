import { useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import PointCloudDialog from './PointCloudDialog'
import { useSimStore } from '../stores/simStore'

interface MenuBarProps {
  onNew:    () => void
  onImport: (filePath: string) => void
}

// ── helpers ──────────────────────────────────────────────────────────────────

function downloadJson(filename: string, obj: unknown) {
  const json = JSON.stringify(obj, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const url  = URL.createObjectURL(blob)
  const a    = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

// ─── component ────────────────────────────────────────────────────────────────

export default function MenuBar({ onNew, onImport }: MenuBarProps) {
  const [openMenu,            setOpenMenu]            = useState<string | null>(null)
  const [showPcDialog,        setShowPcDialog]        = useState(false)

  const importedCvgName = useSimStore((s) => s.importedCvgName)
  const pcSettings      = useSimStore((s) => s.pcSettings)
  const setImportedCvg  = useSimStore((s) => s.setImportedCvg)
  const setJobState     = useSimStore((s) => s.setJobState)

  // ── menu routing ─────────────────────────────────────────────
  function handleMenuClick(menu: string) {
    setOpenMenu(openMenu === menu ? null : menu)
  }

  function handleItemClick(action: string) {
    setOpenMenu(null)
    switch (action) {
      case 'new':             return onNew()
      case 'import-ipc2581':  return handleImport()
      case 'export-glb':      return console.log('Export GLB — TODO')
      case 'export-pcrep':    return console.log('Export PCPREP — TODO')
      case 'control-settings':return setShowPcDialog(true)
      case 'generate':        return handleGenerate()
      case 'standard-loading':     return console.log('Standard loading — TODO')
      case 'user-defined-loading': return console.log('User-defined loading — TODO')
    }
  }

  // ── import IPC-2581 (.cvg) ────────────────────────────────────
  async function handleImport() {
    setJobState({ status: 'running', message: 'Opening CVG selector…' })

    const selectedPath = await invoke<string | null>('pick_file')
    if (!selectedPath) {
      setJobState({ status: 'idle', message: 'Import cancelled' })
      return
    }

    const importedName = selectedPath.replace(/^.*[\\/]/, '')
    setImportedCvg(selectedPath, importedName)
    onImport(selectedPath)

    try {
      setJobState({ status: 'running', message: `Converting ${importedName} → model.glb` })
      await invoke<string>('run_import', { cvgPath: selectedPath })
      setJobState({ status: 'done', message: `Imported ${importedName} and wrote model.glb to frontend/public` })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setJobState({ status: 'error', message })
    }
  }

  // ── Generate: build rpim_input.json and kick off pipeline ─────
  function handleGenerate() {
    if (!importedCvgName) {
      setJobState({ status: 'error', message: 'No CVG file loaded — use File → Import first.' })
      return
    }

    // Write the rpim_input.json to the user's Downloads
    const baseName = importedCvgName.replace(/\.(cvg|xml)$/i, '')
    downloadJson(`${baseName}_rpim_input.json`, pcSettings)

    setJobState({
      status:  'running',
      message: `Config saved. Run in terminal:\n  rpim_pc.exe "${importedCvgName}" "${baseName}_rpim_input.json" --out "${baseName}"`,
    })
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
              <span className="ml-2 text-white/30 text-xs truncate max-w-[100px]">
                {importedCvgName}
              </span>
            )}
          </DropItem>
          <Divider label="Export" />
          <DropItem indent onClick={() => handleItemClick('export-glb')}>GLB</DropItem>
          <DropItem indent onClick={() => handleItemClick('export-pcrep')}>PCPREP</DropItem>
        </MenuItem>

        {/* Point Clouds */}
        <MenuItem label="Point Clouds" id="pointclouds" openMenu={openMenu} onToggle={handleMenuClick}>
          <DropItem
            onClick={() => handleItemClick('generate')}
            disabled={!importedCvgName}
            title={importedCvgName ? 'Generate rpim_input.json and run rpim_pc' : 'Import a CVG file first'}
          >
            Generate
          </DropItem>
        </MenuItem>

        {/* Physics */}
        <MenuItem label="Physics" id="physics" openMenu={openMenu} onToggle={handleMenuClick}>
          <Divider label="Solder Fatigue" />
          <DropItem indent onClick={() => handleItemClick('standard-loading')}>
            Standard Loading
          </DropItem>
          <DropItem indent onClick={() => handleItemClick('user-defined-loading')}>
            User-Defined Loading
          </DropItem>
        </MenuItem>

        {/* Status pill */}
        <StatusPill />
      </div>

      {showPcDialog && <PointCloudDialog onClose={() => setShowPcDialog(false)} />}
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
  if (status === 'idle' && !message) return null

  const colours: Record<string, string> = {
    idle:    'bg-white/10 text-white/50',
    running: 'bg-amber-500/20 text-amber-300',
    done:    'bg-green-500/20 text-green-300',
    error:   'bg-red-500/20 text-red-300',
  }
  const icons: Record<string, string> = {
    idle: '', running: '⏳', done: '✔', error: '✖',
  }

  return (
    <div
      className={`ml-4 px-3 py-0.5 rounded-full text-xs flex items-center gap-1.5 max-w-xs truncate ${colours[status]}`}
      title={message}
    >
      {icons[status] && <span>{icons[status]}</span>}
      <span className="truncate">{message.split('\n')[0]}</span>
    </div>
  )
}
