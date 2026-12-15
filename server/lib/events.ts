// In-process pub/sub bus for Server-Sent Events (SSE) snapshot version notifications.

type Listener = (version: number) => void

const listeners = new Set<Listener>()

export function subscribeStateChanges(fn: Listener): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function publishStateChange(version: number): void {
  for (const fn of listeners) {
    try {
      fn(version)
    } catch {
      /* ignore closed listeners */
    }
  }
}
