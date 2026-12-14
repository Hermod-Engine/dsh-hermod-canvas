// Node 25 exposes a built-in `localStorage` global without the full Storage
// API (no clear()). Install a complete in-memory Storage for the jsdom bench.
class MemoryStorage implements Storage {
  #items = new Map<string, string>()

  get length(): number {
    return this.#items.size
  }

  clear(): void {
    this.#items.clear()
  }

  getItem(key: string): string | null {
    return this.#items.get(key) ?? null
  }

  key(index: number): string | null {
    return [...this.#items.keys()][index] ?? null
  }

  removeItem(key: string): void {
    this.#items.delete(key)
  }

  setItem(key: string, value: string): void {
    this.#items.set(key, String(value))
  }
}

const storage = new MemoryStorage()
Object.defineProperty(globalThis, 'localStorage', {
  value: storage,
  configurable: true,
  writable: true,
})
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  })
}

// Panel tests drive the canvas through a fake Connection RPC. The SSE stream
// (`hermod/events`) uses global fetch, so answer 404 by default; the panel then
// exercises its `canvas.watch` long-poll fallback unless a test installs its
// own fetch stub.
const originalFetch = (globalThis as { fetch?: typeof fetch }).fetch?.bind(globalThis)
const eventsStub: typeof fetch = (input, init) => {
  const url =
    typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (url.includes('hermod/events')) {
    return Promise.resolve({ status: 404 } as unknown as Response)
  }
  if (originalFetch !== undefined) return originalFetch(input, init)
  return Promise.reject(new Error(`unexpected fetch in tests: ${url}`))
}
Object.defineProperty(globalThis, 'fetch', {
  value: eventsStub,
  configurable: true,
  writable: true,
})
