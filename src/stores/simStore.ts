import { create } from 'zustand'

// ─── Fatigue types ────────────────────────────────────────────────────────────

export type RiskLevel = 'CRITICAL' | 'AT_RISK' | 'MARGINAL' | 'SAFE'

export interface JointResult {
  joint_id: string
  ref_designator: string
  pin_number: string
  x_mm: number
  y_mm: number
  delta_T_c: number
  delta_W_mpa: number
  Nf_cycles: number
  B1_life: number
  risk: RiskLevel
}

export interface FatigueSummary {
  total_joints: number
  critical: number
  at_risk: number
  marginal: number
  safe: number
  min_Nf_cycles: number
  max_Nf_cycles: number
}

export interface FatigueData {
  model: string
  material: string
  standard: string
  summary: FatigueSummary
  top10_most_critical: JointResult[]
}

export const RISK_COLORS: Record<RiskLevel, string> = {
  CRITICAL: '#ef4444',
  AT_RISK:  '#f97316',
  MARGINAL: '#eab308',
  SAFE:     '#22c55e',
}

export const RISK_COLORS_HEX: Record<RiskLevel, number> = {
  CRITICAL: 0xef4444,
  AT_RISK:  0xf97316,
  MARGINAL: 0xeab308,
  SAFE:     0x22c55e,
}

// ─── Assembly tree types ──────────────────────────────────────────────────────

export interface AssemblyNode {
  id: string           // unique: group id (e.g. 'group-top') or GLB mesh name
  label: string        // display name (prefix-stripped for meshes)
  type: 'root' | 'group' | 'mesh'
  meshNames: string[]  // all GLB mesh names this node covers
  children: AssemblyNode[]
}

// ─── Store ────────────────────────────────────────────────────────────────────

type ColorMode = 'risk' | 'thermal'

interface SimState {
  // ── Fatigue ──
  fatigueData:   FatigueData | null
  selectedJoint: JointResult | null
  colorMode:     ColorMode
  isLoading:     boolean
  error:         string | null

  setFatigueData:   (data: FatigueData) => void
  setSelectedJoint: (joint: JointResult | null) => void
  setColorMode:     (mode: ColorMode) => void
  setLoading:       (loading: boolean) => void
  setError:         (err: string | null) => void

  // ── Assembly ──
  assemblyTree:      AssemblyNode | null
  hiddenMeshes:      Set<string>
  selectedMeshId:    string | null
  isolatedMeshNames: string[]

  setAssemblyTree:  (tree: AssemblyNode) => void
  toggleVisibility: (meshNames: string[]) => void
  selectMesh:       (id: string | null) => void
  isolate:          (meshNames: string[]) => void
  showAll:          () => void
  hideAll:          (allMeshNames: string[]) => void
}

export const useSimStore = create<SimState>((set) => ({
  // ── Fatigue defaults ──
  fatigueData:   null,
  selectedJoint: null,
  colorMode:     'risk',
  isLoading:     false,
  error:         null,

  setFatigueData:   (data)    => set({ fatigueData: data, isLoading: false, error: null }),
  setSelectedJoint: (joint)   => set({ selectedJoint: joint }),
  setColorMode:     (mode)    => set({ colorMode: mode }),
  setLoading:       (loading) => set({ isLoading: loading }),
  setError:         (err)     => set({ error: err, isLoading: false }),

  // ── Assembly defaults ──
  assemblyTree:      null,
  hiddenMeshes:      new Set<string>(),
  selectedMeshId:    null,
  isolatedMeshNames: [],

  setAssemblyTree: (tree) => set({ assemblyTree: tree }),

  toggleVisibility: (meshNames) => set((state) => {
    const hidden = new Set(state.hiddenMeshes)
    const allHidden = meshNames.every((n) => hidden.has(n))
    if (allHidden) {
      meshNames.forEach((n) => hidden.delete(n))
    } else {
      meshNames.forEach((n) => hidden.add(n))
    }
    return { hiddenMeshes: hidden }
  }),

  selectMesh: (id) => set({ selectedMeshId: id }),

  isolate: (meshNames) => set({
    isolatedMeshNames: meshNames,
    hiddenMeshes: new Set<string>(),
  }),

  showAll: () => set({ hiddenMeshes: new Set<string>(), isolatedMeshNames: [] }),

  hideAll: (allMeshNames) => set({
    hiddenMeshes:      new Set(allMeshNames),
    isolatedMeshNames: [],
  }),
}))
