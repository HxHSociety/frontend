import { create } from 'zustand'
import type { ThermalNode } from '../utils/parseThermalCsv'
import type { RpimConfig } from '../data/materialLibrary'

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
  id: string
  label: string
  type: 'root' | 'group' | 'mesh'
  meshNames: string[]
  children: AssemblyNode[]
}

// ─── Point cloud settings (mirrors rpim_input.json schema) ───────────────────

export interface NodeRes { nx: number; ny: number; nz: number }

export interface PointCloudSettings {
  default:  NodeRes
  bodies: {
    PCB_substrate: NodeRes
    solder_joints: NodeRes
  }
  rpim: {
    alpha_c:                  number
    q:                        number
    support_radius_multiplier: number
  }
}

// Defaults match rpim_pc's actual behaviour:
//   PCB layers   — 200×200 nodes across the board footprint, nz auto (n_layers×2)
//   Solder joints — 5×5×3 = 75 nodes per joint (fast; enough for Anand ODE)
// "PCB_substrate" is the wildcard key rpim_pc uses for ALL PCB layer bodies.
// "solder_joints" is the wildcard key rpim_pc uses for ALL solder joint bodies.
export const DEFAULT_PC_SETTINGS: PointCloudSettings = {
  default:  { nx: 200, ny: 200, nz: 5 },
  bodies: {
    PCB_substrate: { nx: 200, ny: 200, nz: 4 },
    solder_joints: { nx: 5,   ny: 5,   nz: 3 },
  },
  rpim: { alpha_c: 4.0, q: 1.03, support_radius_multiplier: 2.5 },
}

// ─── Simulation case types ────────────────────────────────────────────────────

export interface ThermalProfilePoint { time_min: number; temp_c: number }

export type SimType   = 'standard' | 'user-defined'
export type SimStatus = 'pending'  | 'running' | 'done' | 'error'

export interface SimulationCase {
  id:           string
  name:         string
  type:         SimType
  standardKey?: string            // e.g. 'JEDEC-B'
  ambientTemp_c: number           // default 25
  profile:      ThermalProfilePoint[]
  nCycles:      number
  status:       SimStatus
  // ── Material / geometry overrides ──────────────────────────────────────────
  solderMaterial?:  string        // 'SAC305' | 'SAC405' | 'SnPb37' (default: 'SAC305')
  padDiameter_mm?:  number        // solder pad diameter [mm] (default: 0.5)
  solderHeight_mm?: number        // solder joint height [mm] (default: 0.30)
  // ── File paths ─────────────────────────────────────────────────────────────
  outDir?:      string            // absolute path to results folder
  pcprepPath?:  string
  pcsimPath?:   string            // path to the written .pcsim load deck
  resultPath?:  string            // path to solder_fatigue.json
  creepPcresPath?: string         // path to _creep.pcres binary results
  logLines?:    string[]          // rpim_pc.dat tail for display
}

// ─── Selection mode ───────────────────────────────────────────────────────────

export type SelectionMode = 'body' | 'face' | 'edge' | 'vertex' | null

// ─── Point cloud types ────────────────────────────────────────────────────────

export type PcColorMode =
  | 'body'
  | 'face_tag'
  | 'metal_fraction'
  | 'creep_energy'       // ΔW [MPa] from Anand creep solver (solder joints only)
  | 'displacement_mag'   // |u| [µm] free thermal expansion magnitude

/** One PCB point-cloud node from the *PCB_POINT_CLOUD section of a .pcprep file.
 *  metal_fraction: 0 = pure FR4 dielectric, 1 = pure copper conductor.
 *  face_tag: S_top, S_bot, S_side_*, V (volume interior), E_* (edge) */
export interface TraceNode {
  x:             number
  y:             number
  z:             number
  metalFraction: number
  faceTag:       string
}

/** One node from any body section of a .pcprep file.
 *  Covers all bodies: PCB layers, solder joints, components.
 *  Used for the full structural point-cloud view (body / face-tag colour modes). */
export interface PcprepNode {
  x:        number
  y:        number
  z:        number
  bodyName: string
  faceTag:  string
}

/** One node from _creep_contour.csv — displacement + creep energy per node. */
export interface CreepNode {
  node_id:  number
  body_name: string
  x:        number
  y:        number
  z:        number
  ux_um:    number   // x-displacement [µm]
  uy_um:    number   // y-displacement [µm]
  uz_um:    number   // z-displacement [µm]
  mag_um:   number   // |u| magnitude [µm]
  dw_mpa:   number   // creep strain energy density [MPa] (0 for non-solder)
}

// Re-export so consumers don't need to import from two places
export type { ThermalNode }

// ─── Store ────────────────────────────────────────────────────────────────────

type FatigueColorMode = 'risk' | 'thermal'

// ─── Job status ──────────────────────────────────────────────────────────────

export type JobStatus = 'idle' | 'running' | 'done' | 'error'

export interface JobState {
  status:  JobStatus
  message: string
}

// ─── Session management ───────────────────────────────────────────────────────

export interface SessionDirs {
  sessionId:    string
  root:         string
  modelsDir:    string
  pcDir:        string
  simBaseDir:   string
}

export interface SessionStatus {
  modelGlb:    string | null
  pcprep:       string | null
  thermalCsv:  string | null
  fatigueJson: string | null
  creepPcres:  string | null
}

interface SimState {
  // ── Session ──
  sessionId:    string | null
  sessionDirs:  SessionDirs | null
  setSessionId: (id: string | null) => void
  setSessionDirs: (dirs: SessionDirs | null) => void

  // ── Import ──
  importedCvgPath: string | null
  importedCvgName: string | null
  pcSettings:      PointCloudSettings
  jobState:        JobState

  setImportedCvg:  (path: string, name: string) => void
  setPcSettings:   (s: PointCloudSettings) => void
  setJobState:     (j: JobState) => void

  // ── Simulation cases ──
  simCases:     SimulationCase[]
  activeSimId:  string | null
  activeResultSimId: string | null

  addSimCase:    (s: SimulationCase) => void
  updateSimCase: (id: string, patch: Partial<SimulationCase>) => void
  removeSimCase: (id: string) => void
  setActiveSimId:(id: string | null) => void
  setActiveResultSimId: (id: string | null) => void

  // ── Selection mode ──
  selectionMode:    SelectionMode
  setSelectionMode: (mode: SelectionMode) => void

  // ── Fatigue ──
  fatigueData:   FatigueData | null
  selectedJoint: JointResult | null
  colorMode:     FatigueColorMode
  isLoading:     boolean
  error:         string | null

  setFatigueData:   (data: FatigueData) => void
  setSelectedJoint: (joint: JointResult | null) => void
  setColorMode:     (mode: FatigueColorMode) => void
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

  // ── Material browser ──
  rpimConfig:       RpimConfig | null
  pcprepPath:       string | null
  modelPath:        string | null
  fatiguePath:      string | null
  thermalCsvPath:   string | null
  creepPcresPath:   string | null
  /** Per-material property overrides keyed by material id. Stored locally; applied
   *  when new simulations are created so users can tune Anand/CTE values. */
  materialOverrides: Record<number, Partial<import('../data/materialLibrary').MaterialProps>>

  setRpimConfig:       (cfg: RpimConfig | null) => void
  setPcprepPath:       (p: string | null) => void
  setMaterialOverride: (id: number, patch: Partial<import('../data/materialLibrary').MaterialProps>) => void
  clearMaterialOverride: (id: number) => void
  setModelPath:  (p: string | null) => void
  setFatiguePath: (p: string | null) => void
  setThermalCsvPath: (p: string | null) => void
  setCreepPcresPath: (p: string | null) => void

  // ── Point cloud ──
  pcNodes:        ThermalNode[]
  traceNodes:     TraceNode[]        // PCB metal-fraction nodes from *PCB_POINT_CLOUD sections
  pcprepNodes:    PcprepNode[]       // all-body structural nodes from all *POINT_CLOUD sections
  creepNodes:     CreepNode[]        // per-node displacement + ΔW from creep solver
  pcVisible:      boolean
  pcColorMode:    PcColorMode
  pcPointSize:    number
  pcLoading:      boolean
  pcError:        string | null

  setPcNodes:         (nodes: ThermalNode[]) => void
  setTraceNodes:      (nodes: TraceNode[]) => void
  setPcprepNodes:     (nodes: PcprepNode[]) => void
  setCreepNodes:      (nodes: CreepNode[]) => void
  setPcVisible:       (v: boolean) => void
  setPcColorMode:     (mode: PcColorMode) => void
  setPcPointSize:     (size: number) => void
  setPcLoading:       (v: boolean) => void
  setPcError:         (err: string | null) => void

  // ── Displacement animation ────────────────────────────────────────────────
  // animationT   : 0–1 position within one cycle (sin-mapped to displacement)
  // dispAmplification : visual scale factor; real µm displacements are tiny,
  //                    so we multiply to make deformation perceptible on screen.
  animationT:             number
  animationPlaying:       boolean
  dispAmplification:      number
  setAnimationT:          (t: number) => void
  setAnimationPlaying:    (v: boolean) => void
  setDispAmplification:   (s: number) => void

  // ── Global reset (File → New / Import starts fresh) ──

  resetAll: () => void
}

export const useSimStore = create<SimState>((set) => ({
  // ── Session defaults ──
  sessionId:    null,
  sessionDirs:  null,
  setSessionId: (id) => set({ sessionId: id }),
  setSessionDirs: (dirs) => set({ sessionDirs: dirs }),

  // ── Import defaults ──
  importedCvgPath: null,
  importedCvgName: null,
  pcSettings:      DEFAULT_PC_SETTINGS,
  jobState:        { status: 'idle', message: '' },

  setImportedCvg: (path, name) => set({ importedCvgPath: path, importedCvgName: name }),
  setPcSettings:  (s)    => set({ pcSettings: s }),
  setJobState:    (j)    => set({ jobState: j }),

  // ── Simulation defaults ──
  simCases:    [],
  activeSimId: null,
  activeResultSimId: null,

  addSimCase:     (s)    => set((st) => ({ simCases: [...st.simCases, s] })),
  updateSimCase:  (id, patch) => set((st) => ({
    simCases: st.simCases.map((c) => c.id === id ? { ...c, ...patch } : c),
  })),
  removeSimCase:  (id)   => set((st) => ({ simCases: st.simCases.filter((c) => c.id !== id) })),
  setActiveSimId: (id)   => set({ activeSimId: id }),
  setActiveResultSimId: (id) => set({ activeResultSimId: id }),

  // ── Selection mode defaults ──
  selectionMode:    null,
  setSelectionMode: (mode) => set({ selectionMode: mode }),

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

  // ── Material browser defaults ──
  rpimConfig: null,
  pcprepPath: null,
  modelPath: null,
  fatiguePath: null,
  thermalCsvPath: null,
  creepPcresPath: null,
  materialOverrides: {},
  setRpimConfig: (cfg) => set({ rpimConfig: cfg }),
  setPcprepPath: (p)   => set({ pcprepPath: p }),
  setMaterialOverride: (id, patch) =>
    set((s) => ({ materialOverrides: { ...s.materialOverrides, [id]: { ...s.materialOverrides[id], ...patch } } })),
  clearMaterialOverride: (id) =>
    set((s) => { const o = { ...s.materialOverrides }; delete o[id]; return { materialOverrides: o } }),
  setModelPath:  (p)   => set({ modelPath: p }),
  setFatiguePath: (p)   => set({ fatiguePath: p }),
  setThermalCsvPath: (p) => set({ thermalCsvPath: p }),
  setCreepPcresPath: (p) => set({ creepPcresPath: p }),

  // ── Point cloud defaults ──
  pcNodes:        [],
  traceNodes:     [],
  pcprepNodes:    [],
  creepNodes:     [],
  pcVisible:      false,
  pcColorMode:    'body',
  pcPointSize:    2,
  pcLoading:      false,
  pcError:        null,

  setPcNodes:        (nodes) => set({ pcNodes: nodes, pcLoading: false, pcError: null }),
  setTraceNodes:     (nodes) => set({ traceNodes: nodes }),
  setPcprepNodes:    (nodes) => set({ pcprepNodes: nodes }),
  setCreepNodes:     (nodes) => set({ creepNodes: nodes }),
  setPcVisible:      (v)     => set({ pcVisible: v }),
  setPcColorMode:    (mode)  => set({ pcColorMode: mode }),
  setPcPointSize:    (size)  => set({ pcPointSize: size }),
  setPcLoading:      (v)     => set({ pcLoading: v }),
  setPcError:        (err)   => set({ pcError: err, pcLoading: false }),

  // ── Displacement animation ──
  animationT:           0,
  animationPlaying:     false,
  dispAmplification:    200,
  setAnimationT:        (t) => set({ animationT: t }),
  setAnimationPlaying:  (v) => set({ animationPlaying: v }),
  setDispAmplification: (s) => set({ dispAmplification: s }),

  // ── Global reset ─────────────────────────────────────────────────────────────
  resetAll: () => set({
    sessionId:         null,
    sessionDirs:       null,
    importedCvgPath:   null,
    importedCvgName:   null,
    pcSettings:        DEFAULT_PC_SETTINGS,
    jobState:          { status: 'idle', message: '' },
    simCases:          [],
    activeSimId:       null,
    activeResultSimId: null,
    selectionMode:     null,
    fatigueData:       null,
    selectedJoint:     null,
    colorMode:         'risk',
    isLoading:         false,
    error:             null,
    assemblyTree:      null,
    hiddenMeshes:      new Set<string>(),
    selectedMeshId:    null,
    isolatedMeshNames: [],
    rpimConfig:        null,
    pcprepPath:        null,
    modelPath:         null,
    fatiguePath:       null,
    thermalCsvPath:    null,
    creepPcresPath:    null,
    materialOverrides: {},
    pcNodes:           [],
    traceNodes:        [],
    pcprepNodes:       [],
    creepNodes:        [],
    pcVisible:         false,
    pcColorMode:       'body',
    pcPointSize:       2,
    pcLoading:         false,
    pcError:           null,
    animationT:        0,
    animationPlaying:  false,
    dispAmplification: 200,
  }),
}))
