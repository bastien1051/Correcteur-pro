export type ListenHandle = {
  stop: () => void
}

type RecognitionLike = {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
}

type RecognitionCtor = new () => RecognitionLike

function recognitionCtor(): RecognitionCtor | null {
  const host = window as Window & { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return host.SpeechRecognition ?? host.webkitSpeechRecognition ?? null
}

export function recognitionSupported(): boolean {
  return Boolean(recognitionCtor())
}

export function listenOnce(options: {
  lang: string
  onPartial?: (text: string) => void
  onFinal: (text: string) => void
  onError: (message: string) => void
  onEnd: () => void
}): ListenHandle | null {
  const Ctor = recognitionCtor()
  if (!Ctor) {
    options.onError('La reconnaissance vocale n’est pas disponible sur ce navigateur.')
    options.onEnd()
    return null
  }
  const recognition = new Ctor()
  recognition.lang = options.lang
  recognition.continuous = false
  recognition.interimResults = true
  recognition.maxAlternatives = 1
  let finalText = ''
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    options.onEnd()
  }
  recognition.onresult = (event) => {
    let interim = ''
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      const piece = event.results[index]
      if (!piece) continue
      const said = piece[0]?.transcript ?? ''
      if (piece.isFinal) finalText = `${finalText} ${said}`.trim()
      else interim = `${interim} ${said}`.trim()
    }
    options.onPartial?.(finalText || interim)
  }
  recognition.onerror = (event) => {
    if (event.error === 'aborted' || event.error === 'no-speech') {
      if (!finalText) options.onError(event.error === 'no-speech' ? 'Aucune parole n’a été entendue.' : '')
      return
    }
    if (event.error === 'not-allowed') options.onError('Le micro a été refusé. Autorisez-le pour parler.')
    else if (event.error === 'audio-capture') options.onError('Le micro est indisponible.')
    else if (event.error === 'network') options.onError('La reconnaissance vocale a besoin du réseau sur cet appareil.')
    else options.onError('La reconnaissance vocale s’est interrompue.')
  }
  recognition.onend = () => {
    if (finalText.trim()) options.onFinal(finalText.trim())
    close()
  }
  try {
    recognition.start()
  } catch {
    options.onError('Le micro n’a pas pu démarrer.')
    close()
    return null
  }
  return {
    stop() {
      try { recognition.stop() } catch { try { recognition.abort() } catch { /* déjà arrêté */ } }
    },
  }
}
