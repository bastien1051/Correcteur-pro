import { describe, expect, it, vi } from 'vitest'
import { listenContinuous, type RecognitionLike } from './listen'

type ResultPiece = { isFinal: boolean; 0: { transcript: string } }

class FakeRecognition implements RecognitionLike {
  static instances: FakeRecognition[] = []
  lang = ''
  continuous = false
  interimResults = false
  maxAlternatives = 1
  onresult: RecognitionLike['onresult'] = null
  onerror: RecognitionLike['onerror'] = null
  onend: RecognitionLike['onend'] = null
  started = 0

  constructor() {
    FakeRecognition.instances.push(this)
  }

  start() { this.started += 1 }
  stop() { this.onend?.() }
  abort() { this.onend?.() }

  emit(pieces: ResultPiece[]) {
    this.onresult?.({ resultIndex: 0, results: pieces })
  }

  fail(error: string) {
    this.onerror?.({ error })
    this.onend?.()
  }
}

describe('écoute continue', () => {
  it('relance après silence et garde un long discours anglais', async () => {
    vi.useFakeTimers()
    FakeRecognition.instances = []
    const finals: string[] = []
    const interims: string[] = []
    let restarts = 0
    const handle = listenContinuous({
      lang: 'en-GB',
      create: FakeRecognition,
      onInterim: (text) => interims.push(text),
      onFinal: (text) => finals.push(text),
      onError: () => undefined,
      onRestart: () => { restarts += 1 },
    })
    expect(handle).toBeTruthy()
    expect(FakeRecognition.instances).toHaveLength(1)
    expect(FakeRecognition.instances[0]?.continuous).toBe(true)
    expect(FakeRecognition.instances[0]?.interimResults).toBe(true)

    const lines = Array.from({ length: 36 }, (_, index) => `This is sentence number ${index + 1} of a long English speech.`)
    for (let index = 0; index < lines.length; index += 1) {
      const session = FakeRecognition.instances.at(-1)!
      session.emit([{ isFinal: false, 0: { transcript: lines[index]!.slice(0, 12) } }])
      session.emit([{ isFinal: true, 0: { transcript: lines[index]! } }])
      if (index > 0 && index % 6 === 0) {
        session.fail(index % 12 === 0 ? 'network' : 'no-speech')
        await vi.advanceTimersByTimeAsync(2000)
      }
    }

    expect(finals).toEqual(lines)
    expect(finals.join(' ')).toContain('sentence number 36')
    expect(restarts).toBeGreaterThanOrEqual(5)
    expect(FakeRecognition.instances.length).toBeGreaterThan(5)
    expect(interims.some((text) => text.startsWith('This is'))).toBe(true)

    handle?.stop()
    const count = FakeRecognition.instances.length
    FakeRecognition.instances.at(-1)?.fail('no-speech')
    await vi.advanceTimersByTimeAsync(3000)
    expect(FakeRecognition.instances.length).toBe(count)
    vi.useRealTimers()
  })

  it('interrompt l’écoute anglaise puis reprend après la réponse', async () => {
    vi.useFakeTimers()
    FakeRecognition.instances = []
    const finals: string[] = []
    const handle = listenContinuous({
      lang: 'en-GB',
      create: FakeRecognition,
      onInterim: () => undefined,
      onFinal: (text) => finals.push(text),
      onError: () => undefined,
    })
    FakeRecognition.instances[0]?.emit([{ isFinal: true, 0: { transcript: 'Please wait.' } }])
    let switched = false
    handle?.pause?.(() => { switched = true })
    await vi.advanceTimersByTimeAsync(200)
    expect(switched).toBe(true)
    const pausedCount = FakeRecognition.instances.length
    await vi.advanceTimersByTimeAsync(1500)
    expect(FakeRecognition.instances.length).toBe(pausedCount)
    handle?.resume?.()
    expect(FakeRecognition.instances.length).toBe(pausedCount + 1)
    expect(FakeRecognition.instances.at(-1)?.lang).toBe('en-GB')
    FakeRecognition.instances.at(-1)?.emit([{ isFinal: true, 0: { transcript: 'I can continue.' } }])
    expect(finals).toEqual(['Please wait.', 'I can continue.'])
    handle?.stop()
    vi.useRealTimers()
  })

  it('met l’écoute en pause puis la reprend', async () => {
    vi.useFakeTimers()
    FakeRecognition.instances = []
    const finals: string[] = []
    const handle = listenContinuous({
      lang: 'en-GB',
      create: FakeRecognition,
      onInterim: () => undefined,
      onFinal: (text) => finals.push(text),
      onError: () => undefined,
    })
    handle?.pause?.()
    const pausedCount = FakeRecognition.instances.length
    await vi.advanceTimersByTimeAsync(2000)
    expect(FakeRecognition.instances.length).toBe(pausedCount)
    handle?.resume?.()
    expect(FakeRecognition.instances.length).toBe(pausedCount + 1)
    FakeRecognition.instances.at(-1)?.emit([{ isFinal: true, 0: { transcript: 'Still listening.' } }])
    expect(finals).toEqual(['Still listening.'])
    handle?.stop()
    vi.useRealTimers()
  })
})
