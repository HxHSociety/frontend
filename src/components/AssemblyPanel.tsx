import { useState, useEffect, useRef } from 'react'
import { useSimStore, type AssemblyNode } from '../stores/simStore'

// ─── Inline SVG icons ─────────────────────────────────────────────────────────

function EyeIcon({ open, partial }: { open: boolean; partial?: boolean }) {
  if (!open) {
    return (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
    )
  }
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      opacity={partial ? 0.5 : 1}>
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function TargetIcon({ active }: { active: boolean }) {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
      stroke={active ? '#38bdf8' : 'currentColor'} strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  )
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
      style={{ transform: open ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform 0.15s' }}>
      <polyline points="9 18 15 12 9 6" />
    </svg>
  )
}

// ─── TreeNode ─────────────────────────────────────────────────────────────────

interface TreeNodeProps {
  node:            AssemblyNode
  depth:           number
  expanded:        Set<string>
  onToggleExpand:  (id: string) => void
  // store actions passed down to avoid repeated hook calls per node
  hiddenMeshes:      Set<string>
  selectedMeshId:    string | null
  isolatedMeshNames: string[]
  toggleVisibility:  (meshNames: string[]) => void
  selectMesh:        (id: string | null) => void
  isolate:           (meshNames: string[]) => void
  showAll:           () => void
  onContextMenu:     (e: React.MouseEvent) => void
}

function TreeNode({
  node, depth, expanded, onToggleExpand,
  hiddenMeshes, selectedMeshId, isolatedMeshNames,
  toggleVisibility, selectMesh, isolate, showAll,
  onContextMenu,
}: TreeNodeProps) {
  const nodeRef = useRef<HTMLDivElement>(null)

  const isGroup    = node.type !== 'mesh'
  const isExpanded = expanded.has(node.id)
  const isSelected = node.type === 'mesh' && node.id === selectedMeshId

  // Visibility state
  const hiddenCount  = node.meshNames.filter((n) => hiddenMeshes.has(n)).length
  const isHidden     = hiddenCount === node.meshNames.length && node.meshNames.length > 0
  const isPartial    = hiddenCount > 0 && hiddenCount < node.meshNames.length

  // Isolation state
  const isolatedSet     = new Set(isolatedMeshNames)
  const isIsolated      = node.meshNames.length > 0 &&
    node.meshNames.every((n) => isolatedSet.has(n)) &&
    isolatedMeshNames.length === node.meshNames.length

  // Scroll into view when selected from 3D click
  useEffect(() => {
    if (isSelected && nodeRef.current) {
      nodeRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [isSelected])

  const handleRowClick = () => {
    if (isGroup) {
      onToggleExpand(node.id)
    } else {
      selectMesh(isSelected ? null : node.id)
    }
  }

  const handleEyeClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    toggleVisibility(node.meshNames)
  }

  const handleTargetClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (isIsolated) {
      showAll()
    } else {
      isolate(node.meshNames)
    }
  }

  const indentPx = depth * 12

  return (
    <div>
      {/* Row */}
      <div
        ref={nodeRef}
        onContextMenu={node.type === 'root' ? onContextMenu : undefined}
        onClick={handleRowClick}
        className={`group flex items-center gap-1 px-2 py-[3px] cursor-pointer select-none rounded-sm mx-1 text-[11px]
          ${isSelected
            ? 'bg-sky-500/20 text-sky-300'
            : 'text-white/65 hover:bg-white/5 hover:text-white/90'}
          ${isHidden ? 'opacity-40' : ''}
        `}
        style={{ paddingLeft: `${indentPx + 8}px` }}
      >
        {/* Expand/collapse chevron */}
        <span className="shrink-0 w-3.5 flex items-center justify-center text-white/30">
          {isGroup
            ? <ChevronIcon open={isExpanded} />
            : null
          }
        </span>

        {/* Label */}
        <span className="flex-1 truncate leading-5">
          {node.label}
        </span>

        {/* Count badge for groups */}
        {isGroup && node.meshNames.length > 0 && (
          <span className="text-white/25 text-[9px] font-mono mr-1">
            {node.meshNames.length}
          </span>
        )}

        {/* Action icons — shown on hover */}
        <span className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          {/* Eye toggle */}
          <button
            title={isHidden ? 'Show' : 'Hide'}
            onClick={handleEyeClick}
            className={`p-0.5 rounded hover:bg-white/10 transition-colors
              ${isHidden ? 'text-white/40' : isPartial ? 'text-white/50' : 'text-white/60'}`}
          >
            <EyeIcon open={!isHidden} partial={isPartial} />
          </button>

          {/* Isolate target */}
          {node.type !== 'root' && (
            <button
              title={isIsolated ? 'Show all' : 'Isolate'}
              onClick={handleTargetClick}
              className={`p-0.5 rounded hover:bg-white/10 transition-colors
                ${isIsolated ? 'text-sky-400' : 'text-white/60'}`}
            >
              <TargetIcon active={isIsolated} />
            </button>
          )}
        </span>
      </div>

      {/* Children */}
      {isGroup && isExpanded && node.children.length > 0 && (
        <div>
          {node.children.map((child) => (
            <TreeNode
              key={child.id}
              node={child}
              depth={depth + 1}
              expanded={expanded}
              onToggleExpand={onToggleExpand}
              hiddenMeshes={hiddenMeshes}
              selectedMeshId={selectedMeshId}
              isolatedMeshNames={isolatedMeshNames}
              toggleVisibility={toggleVisibility}
              selectMesh={selectMesh}
              isolate={isolate}
              showAll={showAll}
              onContextMenu={onContextMenu}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Context menu ─────────────────────────────────────────────────────────────

function ContextMenu({
  x, y, onShowAll, onHideAll, onClose,
}: {
  x: number; y: number
  onShowAll: () => void
  onHideAll: () => void
  onClose:   () => void
}) {
  return (
    <div
      style={{ position: 'fixed', top: y, left: x, zIndex: 9999 }}
      onMouseDown={(e) => e.stopPropagation()}
      className="bg-[#1a1a2e] border border-white/15 rounded-lg shadow-2xl py-1 min-w-[168px]"
    >
      <button
        onClick={() => { onShowAll(); onClose() }}
        className="w-full text-left px-3 py-1.5 text-[11px] text-white/70 hover:bg-white/10 hover:text-white transition-colors"
      >
        Show All Bodies
      </button>
      <button
        onClick={() => { onHideAll(); onClose() }}
        className="w-full text-left px-3 py-1.5 text-[11px] text-white/70 hover:bg-white/10 hover:text-white transition-colors"
      >
        Hide All Bodies
      </button>
    </div>
  )
}

// ─── Public component ─────────────────────────────────────────────────────────

export default function AssemblyPanel() {
  const {
    assemblyTree,
    hiddenMeshes,
    selectedMeshId,
    isolatedMeshNames,
    toggleVisibility,
    selectMesh,
    isolate,
    showAll,
    hideAll,
  } = useSimStore()

  // Which group nodes are expanded (local UI state, not in store)
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(['root', 'group-pcb', 'group-top', 'group-bot'])
    // 'group-solder' omitted → collapsed by default
  )

  // Context menu position
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null)

  // Auto-expand parent when a mesh is selected from 3D click
  useEffect(() => {
    if (!selectedMeshId || !assemblyTree) return
    const newExpanded = new Set(expanded)
    let changed = false
    assemblyTree.children.forEach((group) => {
      if (group.meshNames.includes(selectedMeshId) && !newExpanded.has(group.id)) {
        newExpanded.add(group.id)
        changed = true
      }
    })
    if (changed) setExpanded(newExpanded)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMeshId, assemblyTree])

  // Close context menu on outside click or Escape
  useEffect(() => {
    if (!ctxMenu) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return
      setCtxMenu(null)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [ctxMenu])

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  // Loading / empty state
  if (!assemblyTree) {
    return (
      <aside className="w-60 shrink-0 bg-[#111122] border-r border-white/10 flex flex-col items-center justify-center">
        <span className="text-white/25 text-xs">Loading model…</span>
      </aside>
    )
  }

  const sharedProps = {
    expanded,
    onToggleExpand:  toggleExpand,
    hiddenMeshes,
    selectedMeshId,
    isolatedMeshNames,
    toggleVisibility,
    selectMesh,
    isolate,
    showAll,
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault()
      setCtxMenu({ x: e.clientX, y: e.clientY })
    },
  }

  return (
    <aside className="w-60 shrink-0 bg-[#111122] border-r border-white/10 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-3 py-2.5 border-b border-white/10 shrink-0 flex items-center justify-between">
        <h2 className="text-white/70 text-[10px] font-semibold uppercase tracking-widest">
          Assembly
        </h2>
        {isolatedMeshNames.length > 0 && (
          <button
            onClick={showAll}
            className="text-[9px] text-sky-400 hover:text-sky-300 border border-sky-500/30 rounded px-1.5 py-0.5 hover:border-sky-400/50 transition-colors"
            title="Exit isolation mode"
          >
            Show All
          </button>
        )}
      </div>

      {/* Tree */}
      <div className="flex-1 overflow-y-auto py-1 scrollbar-thin scrollbar-track-transparent scrollbar-thumb-white/10">
        <TreeNode node={assemblyTree} depth={0} {...sharedProps} />
      </div>

      {/* Status bar */}
      {(hiddenMeshes.size > 0 || isolatedMeshNames.length > 0) && (
        <div className="px-3 py-1.5 border-t border-white/10 shrink-0 flex items-center justify-between">
          <span className="text-white/30 text-[9px]">
            {isolatedMeshNames.length > 0
              ? `Isolated: ${isolatedMeshNames.length} body`
              : `Hidden: ${hiddenMeshes.size}`}
          </span>
          <button
            onClick={showAll}
            className="text-[9px] text-white/40 hover:text-white/70 transition-colors"
          >
            Reset
          </button>
        </div>
      )}

      {/* Context menu */}
      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          onShowAll={showAll}
          onHideAll={() => hideAll(assemblyTree.meshNames)}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </aside>
  )
}
