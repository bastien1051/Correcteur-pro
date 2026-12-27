import { speechChunks } from './captions'
import { guessLanguage, type LangCode } from './languages'
import { detectOnDevice, translateOnDevice } from './ondevice'
import { opusTranslate } from './opus'
import { translateText } from './translate'

export type TurnMode = 'hors ligne' | 'en ligne'

export type TurnResult = {
  text: string
  detected: string
  mode: TurnMode
  engine: string
}

export async function resolveSource(text: string, hinted: string): Promise<string> {
  if (hinted && hinted !== 'auto') return hinted
  const detected = await detectOnDevice(text)
  return detected || guessLanguage(text)
}

/** Traduction d’un tour de parole : d’abord l’appareil, puis les services gratuits, sans relecture lente. */
export async function translateTurn(
  text: string,
  source: string,
  target: string,
  onStatus?: (message: string) => void,
): Promise<TurnResult> {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) throw new Error('Rien à traduire.')
  const chunks = speechChunks(clean)
  if (chunks.length <= 1) return translateChunk(clean, source, target, onStatus)
  const pieces: TurnResult[] = []
  for (const chunk of chunks) pieces.push(await translateChunk(chunk, source, target, onStatus))
  const mode = pieces.some((piece) => piece.mode === 'en ligne') ? 'en ligne' : 'hors ligne'
  return {
    text: pieces.map((piece) => piece.text).join(' '),
    detected: pieces[0]?.detected || source,
    mode,
    engine: pieces[0]?.engine || 'google',
  }
}

async function translateChunk(
  clean: string,
  source: string,
  target: string,
  onStatus?: (message: string) => void,
): Promise<TurnResult> {
  const from = await resolveSource(clean, source)
  if (from === target) return { text: clean, detected: from, mode: typeof navigator !== 'undefined' && navigator.onLine ? 'en ligne' : 'hors ligne', engine: 'identique' }

  const local = await translateOnDevice(clean, from, target)
  if (local) return { text: local, detected: from, mode: 'hors ligne', engine: 'appareil' }

  const online = typeof navigator === 'undefined' || navigator.onLine
  if (online) {
    try {
      const translated = await translateText(
        { text: clean, source: from, target },
        { skipReview: true, skipOffline: true, onStatus },
      )
      return { text: translated.text, detected: translated.detected || from, mode: 'en ligne', engine: translated.engine }
    } catch {
      /* repli hors ligne ci-dessous */
    }
  }

  onStatus?.('Traduction hors ligne…')
  const offline = await opusTranslate(clean, from as LangCode, target as LangCode, onStatus)
  return { text: offline, detected: from, mode: 'hors ligne', engine: 'opus' }
}
