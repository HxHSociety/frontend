/// <reference types="vite/client" />
import { createHttpBackend } from './httpBackend'
import { tauriBackend } from './tauriBackend'
import type { Backend } from './types'

export type { Backend, BackendEvent, BackendKind, Unlisten } from './types'
export { createHttpBackend } from './httpBackend'

/** Neither desktop nor cloud is reachable (e.g. a bare browser tab in dev). */
const noneBackend: Backend = {
  kind: 'none',
  invoke: () =>
    Promise.reject(new Error(
      'No ElectroniX backend. Open the desktop app, or build the web app with VITE_API_URL set.')),
  listen: () => Promise.resolve(() => {}),
  assetUrl: (path) => path,
}

/**
 * Choose the backend once at startup:
 *   1. running inside the Tauri window            -> desktop IPC
 *   2. VITE_API_URL set at build/dev time         -> cloud API
 *   3. otherwise                                  -> none (UI shows a warning)
 */
export function selectBackend(): Backend {
  if (typeof window !== 'undefined' && (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__) {
    return tauriBackend
  }
  const url = import.meta.env.VITE_API_URL as string | undefined
  if (url) return createHttpBackend(url)
  return noneBackend
}

// Resolved lazily, per call. WebView2 can inject the Tauri bridge slightly AFTER
// this module loads, so deciding once at import time could wrongly pick "none".
// A real backend is cached once found; "none" is never cached, so it is
// re-checked on the next call.
let resolved: Backend | null = null
function current(): Backend {
  if (resolved) return resolved
  const b = selectBackend()
  if (b.kind !== 'none') resolved = b
  return b
}

export const backend: Backend = {
  get kind() { return current().kind },
  invoke: (cmd, args) => current().invoke(cmd, args),
  listen: (event, handler) => current().listen(event, handler),
  assetUrl: (path) => current().assetUrl(path),
}

// Named exports so call sites read exactly like the old Tauri imports.
export const invoke = backend.invoke
export const listen = backend.listen
export const assetUrl = backend.assetUrl

/** Test hook: forget the cached choice. */
export function _resetBackendForTests(): void { resolved = null }
