import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHttpBackend } from './httpBackend'

const BASE = 'https://api.example.test/'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('httpBackend.invoke', () => {
  const fetchMock = vi.fn()
  beforeEach(() => vi.stubGlobal('fetch', fetchMock))
  afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals() })

  it('POSTs args as JSON to /rpc/<command> with the session cookie', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ sessionId: 's1' }))
    const out = await createHttpBackend(BASE).invoke('new_session', { a: 1 })

    expect(out).toEqual({ sessionId: 's1' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.example.test/rpc/new_session')   // trailing slash trimmed
    expect(init.method).toBe('POST')
    expect(init.credentials).toBe('include')
    expect(JSON.parse(init.body)).toEqual({ a: 1 })
  })

  it('sends an empty object when there are no args', async () => {
    fetchMock.mockResolvedValue(jsonResponse(null, 204))
    await createHttpBackend(BASE).invoke('get_startup_session')
    expect(fetchMock.mock.calls[0][1].body).toBe('{}')
  })

  it('returns undefined for 204 No Content', async () => {
    fetchMock.mockResolvedValue(jsonResponse(null, 204))
    await expect(createHttpBackend(BASE).invoke('run_solver')).resolves.toBeUndefined()
  })

  it("rejects with the server's error message", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'gltf_convertor failed: bad XML' }, 422))
    await expect(createHttpBackend(BASE).invoke('run_import'))
      .rejects.toThrow('gltf_convertor failed: bad XML')
  })

  it('falls back to a generic message when the error body is not JSON', async () => {
    fetchMock.mockResolvedValue(new Response('<html>502</html>', { status: 502 }))
    await expect(createHttpBackend(BASE).invoke('run_solver'))
      .rejects.toThrow('run_solver failed (HTTP 502)')
  })

  it('URL-encodes the command name', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}))
    await createHttpBackend(BASE).invoke('a/b c')
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.example.test/rpc/a%2Fb%20c')
  })
})

describe('httpBackend.assetUrl', () => {
  it('routes server paths through the assets endpoint, encoded', () => {
    const url = createHttpBackend(BASE).assetUrl('/sessions/abc/models/my board.glb')
    expect(url).toBe(
      'https://api.example.test/assets?path=%2Fsessions%2Fabc%2Fmodels%2Fmy%20board.glb')
  })
})

describe('httpBackend.listen', () => {
  class FakeEventSource {
    static instances: FakeEventSource[] = []
    handlers = new Map<string, Set<(m: { data: string }) => void>>()
    closed = false
    url: string
    opts?: { withCredentials?: boolean }
    constructor(url: string, opts?: { withCredentials?: boolean }) {
      this.url = url
      this.opts = opts
      FakeEventSource.instances.push(this)
    }
    addEventListener(name: string, fn: (m: { data: string }) => void) {
      if (!this.handlers.has(name)) this.handlers.set(name, new Set())
      this.handlers.get(name)!.add(fn)
    }
    removeEventListener(name: string, fn: (m: { data: string }) => void) {
      this.handlers.get(name)?.delete(fn)
    }
    close() { this.closed = true }
    emit(name: string, data: unknown) {
      this.handlers.get(name)?.forEach((fn) => fn({ data: JSON.stringify(data) }))
    }
  }

  beforeEach(() => {
    FakeEventSource.instances = []
    vi.stubGlobal('EventSource', FakeEventSource)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('delivers named events as { payload } with credentials', async () => {
    const be = createHttpBackend(BASE)
    const got: unknown[] = []
    await be.listen('solver://done', (e) => got.push(e.payload))

    const es = FakeEventSource.instances[0]
    expect(es.url).toBe('https://api.example.test/events')
    expect(es.opts?.withCredentials).toBe(true)

    es.emit('solver://done', { simId: 'x', sessionId: 's' })
    es.emit('some://other', { ignored: true })
    expect(got).toEqual([{ simId: 'x', sessionId: 's' }])
  })

  it('shares one connection and closes it when the last listener leaves', async () => {
    const be = createHttpBackend(BASE)
    const un1 = await be.listen('a', () => {})
    const un2 = await be.listen('b', () => {})
    expect(FakeEventSource.instances).toHaveLength(1)

    un1()
    expect(FakeEventSource.instances[0].closed).toBe(false)
    un2()
    expect(FakeEventSource.instances[0].closed).toBe(true)

    await be.listen('c', () => {})            // reconnects after a full close
    expect(FakeEventSource.instances).toHaveLength(2)
  })

  it('stops delivering after unlisten', async () => {
    const be = createHttpBackend(BASE)
    const got: unknown[] = []
    const un = await be.listen('e', (ev) => got.push(ev.payload))
    const es = FakeEventSource.instances[0]
    un()
    es.emit('e', 1)
    expect(got).toEqual([])
  })
})

describe('backend selection (lazy)', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })

  it('picks "none" with no bridge and no VITE_API_URL', async () => {
    vi.stubGlobal('window', {})
    const { backend } = await import('./index')
    expect(backend.kind).toBe('none')
    await expect(backend.invoke('anything')).rejects.toThrow('No ElectroniX backend')
  })

  it('notices a Tauri bridge injected AFTER the module loaded', async () => {
    const win: Record<string, unknown> = {}
    vi.stubGlobal('window', win)
    const { backend } = await import('./index')
    expect(backend.kind).toBe('none')          // bridge not there yet...

    win.__TAURI_INTERNALS__ = {}               // ...WebView2 injects it late
    expect(backend.kind).toBe('tauri')         // must recover, not stay "none"
  })
})
