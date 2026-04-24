import { useState } from 'react'
import Toolbar from './components/Toolbar'
import AssemblyPanel from './components/AssemblyPanel'
import Viewer3D from './components/Viewer3D'
import ResultsPanel from './components/ResultsPanel'
import MenuBar from './components/MenuBar'

export default function App() {
  const [isNewProject, setIsNewProject] = useState(false)

  const handleNew = () => {
    setIsNewProject(true)
  }

  const handleImport = (_path: string) => {
    setIsNewProject(false)
  }

  if (isNewProject) {
    return (
      <div className="flex flex-col w-screen h-screen bg-[#0d0d1a] overflow-hidden">
        <MenuBar onNew={handleNew} onImport={handleImport} />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-white/40 text-xl">New Project — Import a CVG file to begin</div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col w-screen h-screen bg-[#0d0d1a] overflow-hidden">
      <MenuBar onNew={handleNew} onImport={handleImport} />
      <Toolbar />
      <div className="flex flex-1 overflow-hidden">
        <AssemblyPanel />
        <Viewer3D />
        <ResultsPanel />
      </div>
    </div>
  )
}
