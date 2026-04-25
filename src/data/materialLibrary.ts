// ─── Material library — exact mirror of core_data/src/material.rs ────────────
//
// IDs are stable and match the Rust backend 1:1.
//   1 = FR4             (PCB dielectric substrate)
//   2 = Copper          (traces, pours, vias)
//   3 = ConformalCoat
//   4 = SAC305          (solder — Anand + Darveaux parameters)
//   5 = EpoxyMoldCompound (IC packages / SMD bodies)

export type MatCategory = 'dielectric' | 'conductor' | 'solder' | 'component'

export interface MaterialProps {
  id:               number
  name:             string
  category:         MatCategory
  // ── Structural ──
  density_kg_m3:    number
  ex_gpa:           number
  ey_gpa:           number
  ez_gpa:           number
  nu_xy:            number
  nu_yz:            number
  nu_xz:            number
  g_gpa:            number
  cte_x_ppm_k:      number
  cte_y_ppm_k:      number
  cte_z_ppm_k:      number
  // ── Thermal ──
  k_w_mk:           number
  cp_j_kgk:         number
  // ── Electrical ──
  conductivity_s_m: number
  er:               number
  loss_tangent:     number
  // ── Anand (solder only, 0 for others) ──
  anand_s0_mpa:     number
  anand_q_r_k:      number
  anand_a_s:        number
  anand_xi:         number
  anand_m:          number
  anand_h0_mpa:     number
  anand_shat_mpa:   number
  anand_n:          number
  anand_a:          number
  // ── Darveaux (solder only) ──
  darveaux_k1:      number
  darveaux_k2:      number
  darveaux_k3:      number
  darveaux_k4:      number
}

const g = (e: number, nu: number) => e / (2 * (1 + nu))

export const MATERIAL_LIBRARY: MaterialProps[] = [
  {
    id: 1, name: 'FR4', category: 'dielectric',
    density_kg_m3: 1850,
    ex_gpa: 24, ey_gpa: 24, ez_gpa: 8,
    nu_xy: 0.18, nu_yz: 0.11, nu_xz: 0.11, g_gpa: g(24, 0.18),
    cte_x_ppm_k: 14, cte_y_ppm_k: 14, cte_z_ppm_k: 55,
    k_w_mk: 0.3,  cp_j_kgk: 1200,
    conductivity_s_m: 0, er: 4.5, loss_tangent: 0.02,
    anand_s0_mpa: 0, anand_q_r_k: 0, anand_a_s: 0, anand_xi: 0, anand_m: 0,
    anand_h0_mpa: 0, anand_shat_mpa: 0, anand_n: 0, anand_a: 0,
    darveaux_k1: 0, darveaux_k2: 0, darveaux_k3: 0, darveaux_k4: 0,
  },
  {
    id: 2, name: 'Copper', category: 'conductor',
    density_kg_m3: 8960,
    ex_gpa: 120, ey_gpa: 120, ez_gpa: 120,
    nu_xy: 0.34, nu_yz: 0.34, nu_xz: 0.34, g_gpa: g(120, 0.34),
    cte_x_ppm_k: 17, cte_y_ppm_k: 17, cte_z_ppm_k: 17,
    k_w_mk: 385, cp_j_kgk: 385,
    conductivity_s_m: 5.8e7, er: 1, loss_tangent: 0,
    anand_s0_mpa: 0, anand_q_r_k: 0, anand_a_s: 0, anand_xi: 0, anand_m: 0,
    anand_h0_mpa: 0, anand_shat_mpa: 0, anand_n: 0, anand_a: 0,
    darveaux_k1: 0, darveaux_k2: 0, darveaux_k3: 0, darveaux_k4: 0,
  },
  {
    id: 3, name: 'ConformalCoat', category: 'dielectric',
    density_kg_m3: 1200,
    ex_gpa: 3.5, ey_gpa: 3.5, ez_gpa: 3.5,
    nu_xy: 0.35, nu_yz: 0.35, nu_xz: 0.35, g_gpa: g(3.5, 0.35),
    cte_x_ppm_k: 60, cte_y_ppm_k: 60, cte_z_ppm_k: 60,
    k_w_mk: 0.2, cp_j_kgk: 1000,
    conductivity_s_m: 0, er: 3.5, loss_tangent: 0.02,
    anand_s0_mpa: 0, anand_q_r_k: 0, anand_a_s: 0, anand_xi: 0, anand_m: 0,
    anand_h0_mpa: 0, anand_shat_mpa: 0, anand_n: 0, anand_a: 0,
    darveaux_k1: 0, darveaux_k2: 0, darveaux_k3: 0, darveaux_k4: 0,
  },
  {
    // SAC305 — Anand params from Darveaux (2002) / JEDEC JEP162
    id: 4, name: 'SAC305', category: 'solder',
    density_kg_m3: 7370,
    ex_gpa: 51, ey_gpa: 51, ez_gpa: 51,
    nu_xy: 0.40, nu_yz: 0.40, nu_xz: 0.40, g_gpa: g(51, 0.40),
    cte_x_ppm_k: 21, cte_y_ppm_k: 21, cte_z_ppm_k: 21,
    k_w_mk: 58, cp_j_kgk: 220,
    conductivity_s_m: 0, er: 1, loss_tangent: 0,
    anand_s0_mpa:   1.80,
    anand_q_r_k:    10830.0,
    anand_a_s:      1.49e7,
    anand_xi:       11.0,
    anand_m:        0.303,
    anand_h0_mpa:   3321.0,
    anand_shat_mpa: 74.0,
    anand_n:        0.007,
    anand_a:        1.28,
    // IPC-9701A / Darveaux (2002) — calibrated for ΔW in MPa (0.01–2.0 MPa range)
    // N0 = K1 × ΔW^K2  (K2 < 0 → higher ΔW = fewer initiation cycles)
    // da/dN = K3 × ΔW^K4  [mm/cycle]
    darveaux_k1:    22.18,
    darveaux_k2:    -1.26,
    darveaux_k3:    0.2169,
    darveaux_k4:    1.26,
  },
  {
    id: 5, name: 'EpoxyMoldCompound', category: 'component',
    density_kg_m3: 1800,
    ex_gpa: 25, ey_gpa: 25, ez_gpa: 25,
    nu_xy: 0.25, nu_yz: 0.25, nu_xz: 0.25, g_gpa: g(25, 0.25),
    cte_x_ppm_k: 12, cte_y_ppm_k: 12, cte_z_ppm_k: 40,
    k_w_mk: 0.8, cp_j_kgk: 800,
    conductivity_s_m: 0, er: 1, loss_tangent: 0,
    anand_s0_mpa: 0, anand_q_r_k: 0, anand_a_s: 0, anand_xi: 0, anand_m: 0,
    anand_h0_mpa: 0, anand_shat_mpa: 0, anand_n: 0, anand_a: 0,
    darveaux_k1: 0, darveaux_k2: 0, darveaux_k3: 0, darveaux_k4: 0,
  },
]

// ── Body catalogue entry (matches rpim_config.json "bodies" array) ────────────
export interface RpimBodyEntry {
  name:          string
  material_id:   number
  material:      string
  nx:            number
  ny:            number
  nz:            number
  z_bot_mm:      number
  z_top_mm:      number
  node_id_start: number
  node_id_end:   number
  total_nodes:   number
  face_tags:     string[]
}

export interface RpimConfig {
  total_nodes:               number
  alpha_c:                   number
  q:                         number
  support_radius_multiplier: number
  rbf_type:                  string
  bodies:                    RpimBodyEntry[]
}

// ── Category colour palette ───────────────────────────────────────────────────
export const MAT_CATEGORY_COLOR: Record<MatCategory, string> = {
  dielectric: '#38bdf8',   // sky blue
  conductor:  '#fb923c',   // orange
  solder:     '#facc15',   // yellow
  component:  '#4ade80',   // green
}

export const MAT_CATEGORY_BG: Record<MatCategory, string> = {
  dielectric: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
  conductor:  'bg-orange-500/20 text-orange-300 border-orange-500/30',
  solder:     'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
  component:  'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
}

export function getMaterial(id: number): MaterialProps | undefined {
  return MATERIAL_LIBRARY.find((m) => m.id === id)
}

/** Group body entries by material_id → { [matId]: RpimBodyEntry[] } */
export function groupBodiesByMaterial(bodies: RpimBodyEntry[]): Record<number, RpimBodyEntry[]> {
  return bodies.reduce<Record<number, RpimBodyEntry[]>>((acc, b) => {
    ;(acc[b.material_id] ??= []).push(b)
    return acc
  }, {})
}
