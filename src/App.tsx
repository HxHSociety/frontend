import Toolbar from './components/Toolbar'
import AssemblyPanel from './components/AssemblyPanel'
import Viewer3D from './components/Viewer3D'
import ResultsPanel from './components/ResultsPanel'

export default function App() {
  return (
    <div className="flex flex-col w-screen h-screen bg-[#0d0d1a] overflow-hidden">
      <Toolbar />
      <div className="flex flex-1 overflow-hidden">
        <AssemblyPanel />
        <Viewer3D />
        <ResultsPanel />
      </div>
    </div>
  )
}
