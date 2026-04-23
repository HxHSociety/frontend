import { create } from 'zustand'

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
  CRITICAL: '#ef4444',   // red-500
  AT_RISK:  '#f97316',   // orange-500
  MARGINAL: '#eab308',   // yellow-500
  SAFE:     '#22c55e',   // green-500
}

export const RISK_COLORS_HEX: Record<RiskLevel, number> = {
  CRITICAL: 0xef4444,
  AT_RISK:  0xf97316,
  MARGINAL: 0xeab308,
  SAFE:     0x22c55e,
}

type ColorMode = 'risk' | 'thermal'

interface SimState {
  fatigueData: FatigueData | null
  selectedJoint: JointResult | null
  colorMode: ColorMode
  isLoading: boolean
  error: string | null

  setFatigueData: (data: FatigueData) => void
  setSelectedJoint: (joint: JointResult | null) => void
  setColorMode: (mode: ColorMode) => void
  setLoading: (loading: boolean) => void
  setError: (err: string | null) => void
}

export const useSimStore = create<SimState>((set) => ({
  fatigueData: null,
  selectedJoint: null,
  colorMode: 'risk',
  isLoading: false,
  error: null,

  setFatigueData:  (data)    => set({ fatigueData: data, isLoading: false, error: null }),
  setSelectedJoint:(joint)   => set({ selectedJoint: joint }),
  setColorMode:    (mode)    => set({ colorMode: mode }),
  setLoading:      (loading) => set({ isLoading: loading }),
  setError:        (err)     => set({ error: err, isLoading: false }),
}))
