import type { Backend, BackendEvent, Unlisten } from './types'

/**
 * Cloud web app: commands run on the ElectroniX API over HTTPS.
 *
 * Wire contract the server must implement (see docs/web-saas-api.md):
 *
 *   POST {base}/rpc/{command}      JSON body = the command's args
 *                                  200 + JSON result | 204 | 4xx/5xx {"error": "..."}
 *   GET  {base}/events             Server-Sent Events; each message is a NAMED event
 *                                  (`event: solver://done`) with a JSON `data:` payload
 *   GET  {base}/assets?path=...    streams a file (GLB models etc.) the session owns
 *   PUT  {base}/uploads?name=...   raw file body; responds {"path": "<server path>"}
 *
 * Authentication is a same-site, HttpOnly session cookie, so every request uses
 * `credentials: 'include'`. No tokens live in JavaScript or in URLs.
 */
export function createHttpBackend(baseUrl: string): Backend {
  const base = baseUrl.replace(/\/+$/, '')

  // One shared EventSource, closed when the last listener leaves.
  let source: EventSource | null = null
  let listeners = 0

  async function rpc<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
    const res = await fetch(`${base}/rpc/${encodeURIComponent(cmd)}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args ?? {}),
    })
    if (!res.ok) throw new Error(await errorMessage(res, cmd))
    if (res.status === 204) return undefined as T
    return (await res.json()) as T
  }

  return {
    kind: 'http',

    async invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
      // A browser has no filesystem path to hand the server, so the "native file
      // picker" becomes: choose a file, upload it, return where the server put it.
      if (cmd === 'pick_file') return (await pickAndUpload(base)) as T
      return rpc<T>(cmd, args)
    },

    async listen<T>(event: string, handler: (e: BackendEvent<T>) => void): Promise<Unlisten> {
      if (!source) source = new EventSource(`${base}/events`, { withCredentials: true })
      const es = source
      listeners += 1

      const onMessage = (m: MessageEvent) => {
        try {
          handler({ payload: JSON.parse(m.data) as T })
        } catch (e) {
          console.error(`[httpBackend] bad payload for "${event}":`, e)
        }
      }
      es.addEventListener(event, onMessage as EventListener)

      return () => {
        es.removeEventListener(event, onMessage as EventListener)
        listeners -= 1
        if (listeners === 0 && source) {
          source.close()
          source = null
        }
      }
    },

    assetUrl: (path) => `${base}/assets?path=${encodeURIComponent(path)}`,
  }
}

async function errorMessage(res: Response, cmd: string): Promise<string> {
  try {
    const j = await res.json()
    if (j && typeof j.error === 'string') return j.error
  } catch { /* body was not JSON */ }
  return `${cmd} failed (HTTP ${res.status})`
}

/** Open the browser file chooser, upload the choice, return the server-side path. */
async function pickAndUpload(base: string): Promise<string | null> {
  const file = await chooseFile('.cvg,.xml')
  if (!file) return null
  const res = await fetch(`${base}/uploads?name=${encodeURIComponent(file.name)}`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file,
  })
  if (!res.ok) throw new Error(await errorMessage(res, 'upload'))
  const { path } = (await res.json()) as { path: string }
  return path
}

function chooseFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.oncancel = () => resolve(null)
    input.click()
  })
}
