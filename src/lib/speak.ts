export type VoiceLike = { lang: string; name: string; localService?: boolean; default?: boolean }

const LANG_PREFIX: Record<string, string[]> = {
  fr: ['fr'],
  en: ['en'],
  es: ['es'],
  de: ['de'],
  it: ['it'],
  pt: ['pt'],
  nl: ['nl'],
  ar: ['ar'],
  tr: ['tr'],
  pl: ['pl'],
  ro: ['ro'],
  ru: ['ru'],
  zh: ['zh', 'cmn'],
  ja: ['ja'],
  uk: ['uk'],
}

export function voiceScore(voice: VoiceLike, speech: string, code: string): number {
  const lang = voice.lang.toLowerCase().replace('_', '-')
  const wanted = speech.toLowerCase()
  const prefixes = LANG_PREFIX[code] ?? [code]
  let score = 0
  if (lang === wanted) score += 8
  else if (lang.startsWith(`${wanted.slice(0, 2)}-`) || lang === wanted.slice(0, 2)) score += 5
  else if (prefixes.some((prefix) => lang === prefix || lang.startsWith(`${prefix}-`))) score += 4
  else return 0
  if (voice.localService) score += 2
  if (voice.default) score += 1
  if (/google|microsoft|thomas|hortense|julie|paul|marie/i.test(voice.name)) score += 1
  return score
}

export function pickVoice<T extends VoiceLike>(voices: T[], speech: string, code: string): T | undefined {
  let best: T | undefined
  let bestScore = 0
  for (const voice of voices) {
    const score = voiceScore(voice, speech, code)
    if (score > bestScore) {
      best = voice
      bestScore = score
    }
  }
  return best
}

function synth(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null
}

export function waitForVoices(timeoutMs = 1800): Promise<SpeechSynthesisVoice[]> {
  const engine = synth()
  if (!engine) return Promise.resolve([])
  const ready = engine.getVoices()
  if (ready.length) return Promise.resolve(ready)
  return new Promise((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      engine.removeEventListener('voiceschanged', finish)
      resolve(engine.getVoices())
    }
    engine.addEventListener('voiceschanged', finish)
    window.setTimeout(finish, timeoutMs)
    engine.getVoices()
  })
}

let keepAlive = 0
let speaking = false

export function isSpeaking(): boolean {
  return speaking
}

export function stopSpeaking(): void {
  speaking = false
  if (keepAlive) {
    window.clearInterval(keepAlive)
    keepAlive = 0
  }
  synth()?.cancel()
}

/** Lecture fiable : voix de la langue cible, chargement asynchrone, particularités d’Android Chrome. */
export async function speakText(
  text: string,
  speech: string,
  code: string,
  onEnd?: () => void,
): Promise<boolean> {
  const engine = synth()
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!engine || !clean) {
    onEnd?.()
    return false
  }
  stopSpeaking()
  const voices = await waitForVoices(700)
  const utterance = new SpeechSynthesisUtterance(clean)
  utterance.lang = speech
  utterance.rate = 1
  utterance.pitch = 1
  const voice = pickVoice(voices, speech, code)
  if (voice) utterance.voice = voice
  speaking = true
  const finish = () => {
    if (!speaking) return
    speaking = false
    if (keepAlive) {
      window.clearInterval(keepAlive)
      keepAlive = 0
    }
    onEnd?.()
  }
  utterance.onend = finish
  utterance.onerror = finish
  // Android Chrome coupe parfois la file si l’on parle trop tôt après cancel().
  await new Promise((resolve) => window.setTimeout(resolve, 40))
  if (!speaking) return false
  engine.speak(utterance)
  engine.resume()
  keepAlive = window.setInterval(() => {
    if (!engine.speaking) return
    engine.pause()
    engine.resume()
  }, 8000)
  return true
}
