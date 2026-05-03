// ─── Thermal cycling standards catalogue ─────────────────────────────────────
//
// Two families supported:
//   JEDEC JESD22-A104  (Conditions A–N)
//   IPC-9701A          (Test Conditions 1–6)
//
// Each entry stores the min/max temperatures, typical ramp rate and dwell used
// to synthesise the time-temperature profile shown in the simulation browser.

export interface ThermalProfilePoint {
  time_min: number
  temp_c:   number
}

export interface ThermalStandard {
  key:                 string   // unique, used as identifier
  label:               string   // short display, e.g. 'TC-B: −55 / +125°C'
  category:            string   // 'JEDEC JESD22-A104' | 'IPC-9701A'
  t_min_c:             number
  t_max_c:             number
  ramp_rate_c_per_min: number
  dwell_min:           number
  n_cycles_default:    number
  description:         string
}

// ── Profile generator ─────────────────────────────────────────────────────────
// Produces a single trapezoidal cycle starting and ending at ambient (25 °C).

export function buildProfile(
  s: ThermalStandard,
  ambient = 25,
): ThermalProfilePoint[] {
  const { t_min_c: tl, t_max_c: th, ramp_rate_c_per_min: rr, dwell_min: dw } = s
  const pts: ThermalProfilePoint[] = []
  let t = 0

  const push = (dt: number, temp: number) => {
    t += Math.round(dt * 10) / 10        // one decimal place
    pts.push({ time_min: t, temp_c: temp })
  }

  pts.push({ time_min: 0, temp_c: ambient })
  push(Math.abs(ambient - tl) / rr, tl)  // ramp to cold
  push(dw,                           tl)  // cold dwell
  push(Math.abs(th - tl) / rr,       th)  // ramp to hot
  push(dw,                           th)  // hot dwell
  push(Math.abs(th - ambient) / rr,  ambient) // return to ambient

  return pts
}

// ── Standards catalogue ───────────────────────────────────────────────────────

export const THERMAL_STANDARDS: ThermalStandard[] = [

  // ── JEDEC JESD22-A104 ──────────────────────────────────────────────────────
  {
    key: 'JEDEC-A', label: 'TC-A: −55 / +85°C',  category: 'JEDEC JESD22-A104',
    t_min_c: -55, t_max_c:  85, ramp_rate_c_per_min: 14, dwell_min: 15, n_cycles_default: 5,
    description: 'JEDEC Condition A — consumer electronics, moderate range.',
  },
  {
    key: 'JEDEC-B', label: 'TC-B: −55 / +125°C', category: 'JEDEC JESD22-A104',
    t_min_c: -55, t_max_c: 125, ramp_rate_c_per_min: 14, dwell_min: 15, n_cycles_default: 5,
    description: 'JEDEC Condition B — industry default for telecom / industrial boards.',
  },
  {
    key: 'JEDEC-C', label: 'TC-C: −65 / +150°C', category: 'JEDEC JESD22-A104',
    t_min_c: -65, t_max_c: 150, ramp_rate_c_per_min: 14, dwell_min: 15, n_cycles_default: 5,
    description: 'JEDEC Condition C — harsh industrial / military.',
  },
  {
    key: 'JEDEC-D', label: 'TC-D: −65 / +175°C', category: 'JEDEC JESD22-A104',
    t_min_c: -65, t_max_c: 175, ramp_rate_c_per_min: 14, dwell_min: 15, n_cycles_default: 5,
    description: 'JEDEC Condition D — high-temperature military / downhole.',
  },
  {
    key: 'JEDEC-G', label: 'TC-G: −40 / +125°C', category: 'JEDEC JESD22-A104',
    t_min_c: -40, t_max_c: 125, ramp_rate_c_per_min: 14, dwell_min: 15, n_cycles_default: 5,
    description: 'JEDEC Condition G — automotive grade.',
  },
  {
    key: 'JEDEC-H', label: 'TC-H: −55 / +150°C', category: 'JEDEC JESD22-A104',
    t_min_c: -55, t_max_c: 150, ramp_rate_c_per_min: 14, dwell_min: 15, n_cycles_default: 5,
    description: 'JEDEC Condition H — military / extreme industrial.',
  },
  {
    key: 'JEDEC-I', label: 'TC-I: −40 / +115°C', category: 'JEDEC JESD22-A104',
    t_min_c: -40, t_max_c: 115, ramp_rate_c_per_min: 14, dwell_min: 15, n_cycles_default: 5,
    description: 'JEDEC Condition I — automotive moderate.',
  },
  {
    key: 'JEDEC-J', label: 'TC-J: 0 / +100°C',   category: 'JEDEC JESD22-A104',
    t_min_c:   0, t_max_c: 100, ramp_rate_c_per_min: 14, dwell_min: 15, n_cycles_default: 5,
    description: 'JEDEC Condition J — benign commercial.',
  },
  {
    key: 'JEDEC-K', label: 'TC-K: 0 / +125°C',   category: 'JEDEC JESD22-A104',
    t_min_c:   0, t_max_c: 125, ramp_rate_c_per_min: 14, dwell_min: 15, n_cycles_default: 5,
    description: 'JEDEC Condition K — commercial elevated-temperature.',
  },
  {
    key: 'JEDEC-L', label: 'TC-L: −55 / +110°C', category: 'JEDEC JESD22-A104',
    t_min_c: -55, t_max_c: 110, ramp_rate_c_per_min: 14, dwell_min: 15, n_cycles_default: 5,
    description: 'JEDEC Condition L.',
  },
  {
    key: 'JEDEC-M', label: 'TC-M: −40 / +150°C', category: 'JEDEC JESD22-A104',
    t_min_c: -40, t_max_c: 150, ramp_rate_c_per_min: 14, dwell_min: 15, n_cycles_default: 5,
    description: 'JEDEC Condition M — automotive harsh.',
  },
  {
    key: 'JEDEC-N', label: 'TC-N: −40 / +85°C',  category: 'JEDEC JESD22-A104',
    t_min_c: -40, t_max_c:  85, ramp_rate_c_per_min: 14, dwell_min: 15, n_cycles_default: 5,
    description: 'JEDEC Condition N — consumer automotive mild.',
  },

  // ── IPC-9701A ──────────────────────────────────────────────────────────────
  {
    key: 'IPC-TC1', label: 'TC1: −55 / +85°C',  category: 'IPC-9701A',
    t_min_c: -55, t_max_c:  85, ramp_rate_c_per_min: 10, dwell_min: 10, n_cycles_default: 5,
    description: 'IPC-9701A Test Condition 1 — consumer electronics.',
  },
  {
    key: 'IPC-TC2', label: 'TC2: −55 / +100°C', category: 'IPC-9701A',
    t_min_c: -55, t_max_c: 100, ramp_rate_c_per_min: 10, dwell_min: 10, n_cycles_default: 5,
    description: 'IPC-9701A Test Condition 2.',
  },
  {
    key: 'IPC-TC3', label: 'TC3: 0 / +100°C',   category: 'IPC-9701A',
    t_min_c:   0, t_max_c: 100, ramp_rate_c_per_min: 10, dwell_min: 10, n_cycles_default: 5,
    description: 'IPC-9701A Test Condition 3 — commercial mild.',
  },
  {
    key: 'IPC-TC4', label: 'TC4: −40 / +85°C',  category: 'IPC-9701A',
    t_min_c: -40, t_max_c:  85, ramp_rate_c_per_min: 10, dwell_min: 10, n_cycles_default: 5,
    description: 'IPC-9701A Test Condition 4 — automotive standard.',
  },
  {
    key: 'IPC-TC5', label: 'TC5: −40 / +125°C', category: 'IPC-9701A',
    t_min_c: -40, t_max_c: 125, ramp_rate_c_per_min: 10, dwell_min: 10, n_cycles_default: 5,
    description: 'IPC-9701A Test Condition 5 — automotive severe.',
  },
  {
    key: 'IPC-TC6', label: 'TC6: −55 / +125°C', category: 'IPC-9701A',
    t_min_c: -55, t_max_c: 125, ramp_rate_c_per_min: 10, dwell_min: 10, n_cycles_default: 5,
    description: 'IPC-9701A Test Condition 6 — telecom / industrial.',
  },

  // ── AEC-Q100 (Automotive Electronics Council) ──────────────────────────────
  // AEC-Q100 Grade is determined by max junction temperature, not test condition.
  // These profiles correspond to the thermal cycling test (Test Group A) per the
  // AEC-Q100 Rev-H qualification standard.
  {
    key: 'AEC-G0', label: 'Grade 0: −50 / +150°C', category: 'AEC-Q100',
    t_min_c: -50, t_max_c: 150, ramp_rate_c_per_min: 15, dwell_min: 15, n_cycles_default: 5,
    description: 'AEC-Q100 Grade 0 — T_j max 150°C. Harshest automotive grade (engine compartment).',
  },
  {
    key: 'AEC-G1', label: 'Grade 1: −40 / +125°C', category: 'AEC-Q100',
    t_min_c: -40, t_max_c: 125, ramp_rate_c_per_min: 15, dwell_min: 15, n_cycles_default: 5,
    description: 'AEC-Q100 Grade 1 — T_j max 125°C. Standard automotive (passenger compartment).',
  },
  {
    key: 'AEC-G2', label: 'Grade 2: −40 / +105°C', category: 'AEC-Q100',
    t_min_c: -40, t_max_c: 105, ramp_rate_c_per_min: 15, dwell_min: 15, n_cycles_default: 5,
    description: 'AEC-Q100 Grade 2 — T_j max 105°C. Automotive infotainment / body electronics.',
  },
  {
    key: 'AEC-G3', label: 'Grade 3: 0 / +85°C',    category: 'AEC-Q100',
    t_min_c:   0, t_max_c:  85, ramp_rate_c_per_min: 15, dwell_min: 15, n_cycles_default: 5,
    description: 'AEC-Q100 Grade 3 — T_j max 85°C. Interior / benign automotive environment.',
  },

  // ── MIL-STD-810H (US Military Environmental Engineering) ───────────────────
  // Method 503 — Thermal Shock (rapid transfer between chambers).
  // Method 501/502 cover high/low temperature storage only; 503 is the thermal
  // cycling / thermal shock method relevant to solder-joint fatigue.
  {
    key: 'MIL-503-I',  label: 'Method 503 Proc I: 0 / +65°C',    category: 'MIL-STD-810H',
    t_min_c:   0, t_max_c:  65, ramp_rate_c_per_min: 20, dwell_min: 30, n_cycles_default: 5,
    description: 'MIL-STD-810H Method 503 Procedure I — Operating shock, 0 / +65°C, 30 min dwells.',
  },
  {
    key: 'MIL-503-II', label: 'Method 503 Proc II: −51 / +71°C',  category: 'MIL-STD-810H',
    t_min_c: -51, t_max_c:  71, ramp_rate_c_per_min: 20, dwell_min: 60, n_cycles_default: 5,
    description: 'MIL-STD-810H Method 503 Procedure II — Storage shock, −51 / +71°C, 1 hr dwells.',
  },
  {
    key: 'MIL-503-III', label: 'Method 503 Proc III: −54 / +85°C', category: 'MIL-STD-810H',
    t_min_c: -54, t_max_c:  85, ramp_rate_c_per_min: 20, dwell_min: 60, n_cycles_default: 5,
    description: 'MIL-STD-810H Method 503 Procedure III — Tactical ground vehicle, −54 / +85°C.',
  },

  // ── ECSS / Space (European Cooperation for Space Standardization) ───────────
  // ECSS-Q-ST-70-38C governs thermal cycling for space electronic components.
  // Profiles are more severe and typically use slower ramp rates with longer dwells.
  {
    key: 'ECSS-TC1', label: 'Space TC1: −55 / +125°C', category: 'ECSS / Space',
    t_min_c: -55, t_max_c: 125, ramp_rate_c_per_min:  5, dwell_min: 30, n_cycles_default: 5,
    description: 'ECSS-Q-ST-70-38C Level 1 — standard space assembly cycling, slow 5°C/min ramp.',
  },
  {
    key: 'ECSS-TC2', label: 'Space TC2: −65 / +150°C', category: 'ECSS / Space',
    t_min_c: -65, t_max_c: 150, ramp_rate_c_per_min:  5, dwell_min: 60, n_cycles_default: 5,
    description: 'ECSS-Q-ST-70-38C Level 2 — harsh space environment, −65 / +150°C, 60 min dwells.',
  },
  {
    key: 'ECSS-LEO', label: 'LEO orbit: −40 / +80°C', category: 'ECSS / Space',
    t_min_c: -40, t_max_c:  80, ramp_rate_c_per_min:  3, dwell_min: 45, n_cycles_default: 5,
    description: 'Low-Earth orbit simulation — eclipse-to-sunlight cycling (~90 min period), slow ramp.',
  },

  // ── IEC 60068-2 (General Environmental Testing) ───────────────────────────
  // IEC 60068-2-14 (Thermal Shock) is the most relevant for solder fatigue.
  // Often referenced alongside JEDEC for product qualification.
  {
    key: 'IEC-Na', label: 'Test Na: −55 / +125°C', category: 'IEC 60068-2-14',
    t_min_c: -55, t_max_c: 125, ramp_rate_c_per_min: 15, dwell_min: 15, n_cycles_default: 5,
    description: 'IEC 60068-2-14 Test Na — thermal shock (rapid change), −55 / +125°C.',
  },
  {
    key: 'IEC-Nb', label: 'Test Nb: −55 / +85°C',  category: 'IEC 60068-2-14',
    t_min_c: -55, t_max_c:  85, ramp_rate_c_per_min: 15, dwell_min: 15, n_cycles_default: 5,
    description: 'IEC 60068-2-14 Test Nb — thermal shock, −55 / +85°C.',
  },
]

export const STANDARDS_BY_CATEGORY: Record<string, ThermalStandard[]> =
  THERMAL_STANDARDS.reduce<Record<string, ThermalStandard[]>>((acc, s) => {
    ;(acc[s.category] ??= []).push(s)
    return acc
  }, {})

export function getStandard(key: string): ThermalStandard | undefined {
  return THERMAL_STANDARDS.find((s) => s.key === key)
}
