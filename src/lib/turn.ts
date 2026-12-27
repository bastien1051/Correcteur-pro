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
  const from = await resolveSource(clean, source)
  if (from === target) return { text: clean, detected: from, mode: navigator.onLine ? 'en ligne' : 'hors ligne', engine: 'identique' }

  const local = await translateOnDevice(clean, from, target)
  if (local) return { text: local, detected: from, mode: 'hors ligne', engine: 'appareil' }

  if (navigator.onLine) {
    try {
      const online = await translateText(
        { text: clean, source: from, target },
        { skipReview: true, skipOffline: true, onStatus },
      )
      return { text: online.text, detected: online.detected || from, mode: 'en ligne', engine: online.engine }
    } catch {
      /* repli hors ligne ci-dessous */
    }
  }

  onStatus?.('Traduction hors ligne…')
  const offline = await opusTranslate(clean, from as LangCode, target as LangCode, onStatus)
  return { text: offline, detected: from, mode: 'hors ligne', engine: 'opus' }
}
