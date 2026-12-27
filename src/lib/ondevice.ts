export type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available'

type TranslatorSession = { translate: (text: string) => Promise<string>; destroy?: () => void }
type DetectorSession = { detect: (text: string) => Promise<{ detectedLanguage: string; confidence: number }[]>; destroy?: () => void }

type TranslatorApi = {
  availability: (options: { sourceLanguage: string; targetLanguage: string }) => Promise<Availability>
  create: (options: {
    sourceLanguage: string
    targetLanguage: string
    monitor?: (monitor: EventTarget) => void
  }) => Promise<TranslatorSession>
}

type DetectorApi = {
  availability: (options?: { expectedInputLanguages?: string[] }) => Promise<Availability>
  create: (options?: { expectedInputLanguages?: string[]; monitor?: (monitor: EventTarget) => void }) => Promise<DetectorSession>
}

type LegacyTranslation = {
  canTranslate?: (options: { sourceLanguage: string; targetLanguage: string }) => Promise<string>
  createTranslator?: (options: { sourceLanguage: string; targetLanguage: string }) => Promise<TranslatorSession>
}

type LegacyAi = {
  translator?: { capabilities?: () => Promise<{ available: string }>; create: (options: { sourceLanguage: string; targetLanguage: string }) => Promise<TranslatorSession> }
  languageDetector?: { capabilities?: () => Promise<{ available: string }>; create: () => Promise<DetectorSession> }
}

const translators = new Map<string, Promise<TranslatorSession | null>>()
let detectorPromise: Promise<DetectorSession | null> | null = null

function translatorApi(): TranslatorApi | null {
  const api = (globalThis as { Translator?: TranslatorApi }).Translator
  return api && typeof api.create === 'function' ? api : null
}

function detectorApi(): DetectorApi | null {
  const api = (globalThis as { LanguageDetector?: DetectorApi }).LanguageDetector
  return api && typeof api.create === 'function' ? api : null
}

function pairKey(source: string, target: string): string {
  return `${source}|${target}`
}

export function onDeviceSupported(): boolean {
  return Boolean(translatorApi() || (globalThis as { translation?: LegacyTranslation }).translation?.createTranslator || (globalThis as { ai?: LegacyAi }).ai?.translator)
}

export async function translatorAvailability(source: string, target: string): Promise<Availability> {
  const api = translatorApi()
  if (api) {
    try {
      return await api.availability({ sourceLanguage: source, targetLanguage: target })
    } catch {
      return 'unavailable'
    }
  }
  const legacy = (globalThis as { translation?: LegacyTranslation }).translation
  if (legacy?.canTranslate) {
    try {
      const state = await legacy.canTranslate({ sourceLanguage: source, targetLanguage: target })
      if (state === 'readily' || state === 'available') return 'available'
      if (state === 'after-download' || state === 'downloadable') return 'downloadable'
      return 'unavailable'
    } catch {
      return 'unavailable'
    }
  }
  if ((globalThis as { ai?: LegacyAi }).ai?.translator) return 'downloadable'
  return 'unavailable'
}

async function createTranslator(source: string, target: string, onProgress?: (ratio: number) => void): Promise<TranslatorSession | null> {
  const monitor = onProgress
    ? (monitorTarget: EventTarget) => {
      monitorTarget.addEventListener('downloadprogress', (event) => {
        const loaded = (event as Event & { loaded?: number }).loaded
        if (typeof loaded === 'number') onProgress(loaded)
      })
    }
    : undefined
  const api = translatorApi()
  if (api) {
    const availability = await translatorAvailability(source, target)
    if (availability === 'unavailable') return null
    return api.create({ sourceLanguage: source, targetLanguage: target, monitor })
  }
  const legacy = (globalThis as { translation?: LegacyTranslation }).translation
  if (legacy?.createTranslator) return legacy.createTranslator({ sourceLanguage: source, targetLanguage: target })
  const ai = (globalThis as { ai?: LegacyAi }).ai?.translator
  if (ai?.create) return ai.create({ sourceLanguage: source, targetLanguage: target })
  return null
}

export async function prepareTranslator(
  source: string,
  target: string,
  onProgress?: (ratio: number) => void,
): Promise<boolean> {
  if (source === target) return true
  const key = pairKey(source, target)
  const availability = await translatorAvailability(source, target)
  if (availability === 'unavailable') return false
  const pending = translators.get(key) ?? createTranslator(source, target, onProgress).catch(() => null)
  translators.set(key, pending)
  if (availability !== 'available') {
    void pending.then((session) => { if (!session) translators.delete(key) })
    return false
  }
  const session = await Promise.race([
    pending,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
  ])
  if (!session) return false
  return true
}

export async function translateOnDevice(text: string, source: string, target: string): Promise<string | null> {
  if (!text.trim() || source === target) return text
  const key = pairKey(source, target)
  let pending = translators.get(key)
  if (!pending) {
    const availability = await translatorAvailability(source, target)
    if (availability !== 'available') return null
    pending = createTranslator(source, target).catch(() => null)
    translators.set(key, pending)
  }
  const session = await Promise.race([
    pending,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
  ])
  if (!session) return null
  try {
    const translated = await Promise.race([
      session.translate(text),
      new Promise<string>((_, reject) => setTimeout(() => reject(new Error('délai')), 4000)),
    ])
    return translated.trim() || null
  } catch {
    return null
  }
}

export async function prepareDetector(): Promise<boolean> {
  const api = detectorApi()
  if (api) {
    try {
      const availability = await api.availability()
      if (availability === 'unavailable') return false
      if (!detectorPromise) detectorPromise = api.create().catch(() => null)
      if (availability !== 'available') return false
    } catch {
      return false
    }
  } else if (!detectorPromise) {
    const legacy = (globalThis as { ai?: LegacyAi }).ai?.languageDetector
    detectorPromise = legacy?.create ? legacy.create().catch(() => null) : Promise.resolve(null)
  }
  const detector = await Promise.race([
    detectorPromise ?? Promise.resolve(null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
  ])
  return Boolean(detector)
}

export async function detectOnDevice(text: string): Promise<string | null> {
  if (!detectorPromise) {
    const api = detectorApi()
    if (!api) return null
    try {
      const availability = await api.availability()
      if (availability !== 'available') return null
    } catch {
      return null
    }
    detectorPromise = api.create().catch(() => null)
  }
  const detector = await Promise.race([
    detectorPromise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
  ])
  if (!detector) return null
  try {
    const results = await Promise.race([
      detector.detect(text),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('délai')), 2000)),
    ])
    const best = results.find((item) => item.detectedLanguage && item.detectedLanguage !== 'und')
    if (!best || best.confidence < 0.45) return null
    return best.detectedLanguage.slice(0, 2).toLowerCase()
  } catch {
    return null
  }
}
