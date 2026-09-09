// Use AbortController for browsers without AbortSignal.any/timeout.
export async function withDeadline<T>(
  ms: number,
  run: (signal: AbortSignal) => Promise<T>,
  parent?: AbortSignal,
): Promise<T> {
  if (parent?.aborted) throw new DOMException('Cancelled', 'AbortError')
  const controller = new AbortController()
  const abort = () => controller.abort()
  parent?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, ms)
  try {
    return await run(controller.signal)
  } finally {
    clearTimeout(timer)
    parent?.removeEventListener('abort', abort)
  }
}
