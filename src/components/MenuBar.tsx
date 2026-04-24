import { useState } from 'react'
import PointCloudDialog from './PointCloudDialog'

interface MenuBarProps {
  onNew: () => void
  onImport: () => void
}

export default function MenuBar({ onNew, onImport }: MenuBarProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const [showPointCloudDialog, setShowPointCloudDialog] = useState(false)

  const handleMenuClick = (menu: string) => {
    setOpenMenu(openMenu === menu ? null : menu)
  }

  const handleItemClick = (action: string) => {
    setOpenMenu(null)
    switch (action) {
      case 'new':
        onNew()
        break
      case 'import-ipc2581':
        handleImportIPC2581()
        break
      case 'export-glb':
        // TODO: Export GLB
        console.log('Export GLB')
        break
      case 'export-pcrep':
        // TODO: Export PCPREP
        console.log('Export PCPREP')
        break
      case 'control-settings':
        setShowPointCloudDialog(true)
        break
      case 'generate':
        // TODO: Generate point cloud
        console.log('Generate point cloud')
        break
      case 'standard-loading':
        // TODO: Standard loading
        console.log('Standard loading')
        break
      case 'user-defined-loading':
        // TODO: User-defined loading
        console.log('User-defined loading')
        break
    }
  }

  const handleImportIPC2581 = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.cvg'
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (file) {
        console.log('Selected file:', file.name)
        // TODO: Send to gltf_convertor.exe and load GLB
        onImport()
      }
    }
    input.click()
  }

  return (
    <>
      <div className="flex items-center bg-[#0f0f1a] border-b border-white/10 px-2 py-1 select-none">
        {/* File Menu */}
        <div className="relative">
          <button
            onClick={() => handleMenuClick('file')}
            className="px-3 py-1 text-white/80 hover:text-white hover:bg-white/10 rounded text-sm"
          >
            File
          </button>
          {openMenu === 'file' && (
            <div className="absolute top-full left-0 bg-[#1a1a2e] border border-white/20 rounded shadow-lg min-w-48 z-50">
              <button
                onClick={() => handleItemClick('new')}
                className="w-full text-left px-4 py-2 text-white/80 hover:text-white hover:bg-white/10 text-sm"
              >
                New
              </button>
              <div className="border-t border-white/10">
                <div className="px-4 py-1 text-white/60 text-xs uppercase tracking-wider">Import</div>
                <button
                  onClick={() => handleItemClick('import-ipc2581')}
                  className="w-full text-left px-4 py-2 text-white/80 hover:text-white hover:bg-white/10 text-sm pl-8"
                >
                  IPC-2581
                </button>
              </div>
              <div className="border-t border-white/10">
                <div className="px-4 py-1 text-white/60 text-xs uppercase tracking-wider">Export</div>
                <button
                  onClick={() => handleItemClick('export-glb')}
                  className="w-full text-left px-4 py-2 text-white/80 hover:text-white hover:bg-white/10 text-sm pl-8"
                >
                  GLB
                </button>
                <button
                  onClick={() => handleItemClick('export-pcrep')}
                  className="w-full text-left px-4 py-2 text-white/80 hover:text-white hover:bg-white/10 text-sm pl-8"
                >
                  PCPREP
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Point Clouds Menu */}
        <div className="relative ml-4">
          <button
            onClick={() => handleMenuClick('pointclouds')}
            className="px-3 py-1 text-white/80 hover:text-white hover:bg-white/10 rounded text-sm"
          >
            Point Clouds
          </button>
          {openMenu === 'pointclouds' && (
            <div className="absolute top-full left-0 bg-[#1a1a2e] border border-white/20 rounded shadow-lg min-w-48 z-50">
              <button
                onClick={() => handleItemClick('control-settings')}
                className="w-full text-left px-4 py-2 text-white/80 hover:text-white hover:bg-white/10 text-sm"
              >
                Control settings
              </button>
              <button
                onClick={() => handleItemClick('generate')}
                className="w-full text-left px-4 py-2 text-white/80 hover:text-white hover:bg-white/10 text-sm"
              >
                Generate
              </button>
            </div>
          )}
        </div>

        {/* Physics Menu */}
        <div className="relative ml-4">
          <button
            onClick={() => handleMenuClick('physics')}
            className="px-3 py-1 text-white/80 hover:text-white hover:bg-white/10 rounded text-sm"
          >
            Physics
          </button>
          {openMenu === 'physics' && (
            <div className="absolute top-full left-0 bg-[#1a1a2e] border border-white/20 rounded shadow-lg min-w-48 z-50">
              <div className="px-4 py-1 text-white/60 text-xs uppercase tracking-wider">Solder Fatigue</div>
              <button
                onClick={() => handleItemClick('standard-loading')}
                className="w-full text-left px-4 py-2 text-white/80 hover:text-white hover:bg-white/10 text-sm pl-8"
              >
                Standard Loading
              </button>
              <button
                onClick={() => handleItemClick('user-defined-loading')}
                className="w-full text-left px-4 py-2 text-white/80 hover:text-white hover:bg-white/10 text-sm pl-8"
              >
                User-Defined Loading
              </button>
            </div>
          )}
        </div>
      </div>

      {showPointCloudDialog && (
        <PointCloudDialog onClose={() => setShowPointCloudDialog(false)} />
      )}
    </>
  )
}