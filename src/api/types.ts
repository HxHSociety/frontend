/**
 * The one seam between the UI and wherever the work actually happens.
 *
 * Every component talks to a `Backend` instead of importing Tauri directly,
 * so the same React app runs as:
 *   - the desktop app            -> tauriBackend  (IPC to the Rust process)
 *   - the cloud web app          -> httpBackend   (HTTPS to the ElectroniX API)
 *
 * The shapes deliberately mirror Tauri's (`{ payload }` events, `invoke(cmd, args)`)
 * so moving a call site over is a one-line import change.
 */

export type Unlisten = () => void

export interface BackendEvent<T> {
  payload: T
}

export type BackendKind = 'tauri' | 'http' | 'none'

export interface Backend {
  readonly kind: BackendKind

  /** Run a named backend command. Rejects with an Error carrying the server's message. */
  invoke<T = unknown>(cmd: string, args?: Record<string, unknown>): Promise<T>

  /** Subscribe to a backend event such as `solver://done`. Resolves to an unsubscribe fn. */
  listen<T = unknown>(event: string, handler: (e: BackendEvent<T>) => void): Promise<Unlisten>

  /** URL the browser/webview can load (GLB models etc.) for a backend-side file path. */
  assetUrl(path: string): string
}
