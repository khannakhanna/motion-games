interface WakeLockNavigator {
  readonly wakeLock?: { request(type: 'screen'): Promise<unknown> }
}

interface VisibilityDocument {
  readonly visibilityState: string
  addEventListener(type: 'visibilitychange', listener: () => void): void
}

/**
 * Stops the device sleeping during play. The browser releases the lock whenever
 * the page is hidden, so it is requested again on every return. Best effort:
 * never rejects when the API is missing or the request is refused.
 */
export async function keepScreenAwake(
  nav: WakeLockNavigator = navigator,
  doc: VisibilityDocument = document,
): Promise<void> {
  const request = async (): Promise<void> => {
    try {
      await nav.wakeLock?.request('screen')
    } catch (error: unknown) {
      console.warn('Screen wake lock refused; the screen may sleep', error)
    }
  }
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'visible') void request()
  })
  await request()
}
