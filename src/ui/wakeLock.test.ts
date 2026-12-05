import { describe, expect, it, vi } from 'vitest'
import mainSource from '../main.ts?raw'
import { keepScreenAwake } from './wakeLock'

/** Lets pending promise callbacks (and any unhandled rejection) settle. */
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

function fakeDocument(initial: string = 'visible') {
  const doc = {
    visibilityState: initial,
    listeners: [] as Array<() => void>,
    addEventListener(_type: 'visibilitychange', listener: () => void) {
      doc.listeners.push(listener)
    },
  }
  return doc
}

/** Changes visibility and fires visibilitychange, as the browser would. */
function changeVisibility(doc: ReturnType<typeof fakeDocument>, state: string) {
  doc.visibilityState = state
  for (const listener of doc.listeners) listener()
}

const resolving = () => vi.fn((_type: 'screen') => Promise.resolve({}))
const rejecting = () => vi.fn((_type: 'screen') => Promise.reject(new Error('NotAllowedError')))

describe('keepScreenAwake', () => {
  it('requests a screen wake lock right away', async () => {
    const request = resolving()
    await keepScreenAwake({ wakeLock: { request } }, fakeDocument())
    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith('screen')
  })

  it('listens for visibilitychange', async () => {
    const doc = fakeDocument()
    await keepScreenAwake({ wakeLock: { request: resolving() } }, doc)
    expect(doc.listeners).toHaveLength(1)
  })

  it('requests again when the app returns to the foreground', async () => {
    const doc = fakeDocument()
    const request = resolving()
    await keepScreenAwake({ wakeLock: { request } }, doc)
    changeVisibility(doc, 'hidden')
    changeVisibility(doc, 'visible')
    await flush()
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('does not request when the app goes to the background', async () => {
    const doc = fakeDocument()
    const request = resolving()
    await keepScreenAwake({ wakeLock: { request } }, doc)
    changeVisibility(doc, 'hidden')
    await flush()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('resolves without throwing when the Wake Lock API is missing', async () => {
    await expect(keepScreenAwake({}, fakeDocument())).resolves.toBeUndefined()
  })

  it('resolves without throwing when the first request is refused', async () => {
    await expect(keepScreenAwake({ wakeLock: { request: rejecting() } }, fakeDocument())).resolves.toBeUndefined()
  })

  it('does not throw when a request is refused on return to the foreground', async () => {
    const doc = fakeDocument()
    const request = vi.fn((_type: 'screen') => Promise.resolve({}))
    await keepScreenAwake({ wakeLock: { request } }, doc)
    request.mockImplementation(() => Promise.reject(new Error('NotAllowedError')))
    expect(() => changeVisibility(doc, 'hidden')).not.toThrow()
    expect(() => changeVisibility(doc, 'visible')).not.toThrow()
    await flush()
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('tries again on the next return after a refusal', async () => {
    const doc = fakeDocument()
    const request = rejecting()
    await keepScreenAwake({ wakeLock: { request } }, doc)
    changeVisibility(doc, 'hidden')
    changeVisibility(doc, 'visible')
    await flush()
    changeVisibility(doc, 'hidden')
    changeVisibility(doc, 'visible')
    await flush()
    expect(request).toHaveBeenCalledTimes(3)
  })
})

describe('main.ts wake lock wiring', () => {
  it('imports keepScreenAwake from ui/wakeLock', () => {
    expect(mainSource).toMatch(/import \{[^}]*keepScreenAwake[^}]*\} from '\.\/ui\/wakeLock'/)
  })

  it('calls keepScreenAwake() after the startCamera try/catch, not inside it', () => {
    const startIndex = mainSource.indexOf('await startCamera(video)')
    expect(startIndex).toBeGreaterThan(-1)
    const catchEnd = mainSource.indexOf('return\n  }', startIndex)
    const callIndex = mainSource.indexOf('keepScreenAwake()', startIndex)
    expect(callIndex).toBeGreaterThan(-1)
    expect(callIndex).toBeGreaterThan(catchEnd)
  })
})
