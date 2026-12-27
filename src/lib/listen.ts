export type ListenHandle = {
  stop: () => void
  pause?: (onPaused?: () => void) => void
  resume?: () => void
}

export type RecognitionLike = {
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

export type RecognitionCtor = new () => RecognitionLike

function recognitionCtor(): RecognitionCtor | null {
  const host = globalThis as typeof globalThis & { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return host.SpeechRecognition ?? host.webkitSpeechRecognition ?? null
}

export function recognitionSupported(): boolean {
  return Boolean(recognitionCtor())
}

const RESTART_ERRORS = new Set(['no-speech', 'network', 'aborted', 'audio-capture'])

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
  let interimText = ''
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
    interimText = interim
    options.onPartial?.(finalText || interim)
    if (finalText && !interim) {
      try { recognition.stop() } catch { /* la fin de parole suffit */ }
    }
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
    const said = (finalText || interimText).trim()
    if (said) options.onFinal(said)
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

/** Écoute jusqu’à l’arrêt demandé. Chrome coupe souvent la session : on la relance. */
export function listenContinuous(options: {
  lang: string
  create?: RecognitionCtor
  onInterim: (text: string) => void
  onFinal: (text: string) => void
  onError: (message: string) => void
  onRestart?: () => void
}): ListenHandle | null {
  const Ctor = options.create ?? recognitionCtor()
  if (!Ctor) {
    options.onError('La reconnaissance vocale n’est pas disponible sur ce navigateur.')
    return null
  }

  let wanted = true
  let paused = false
  let recognition: RecognitionLike | null = null
  let restartTimer: ReturnType<typeof setTimeout> | 0 = 0
  let backoff = 180
  let starting = false

  const clearRestart = () => {
    if (restartTimer) {
      clearTimeout(restartTimer)
      restartTimer = 0
    }
  }

  const scheduleRestart = () => {
    if (!wanted || paused || restartTimer) return
    restartTimer = setTimeout(() => {
      restartTimer = 0
      startSession()
    }, backoff)
    backoff = Math.min(Math.round(backoff * 1.5), 1400)
  }

  const startSession = () => {
    if (!wanted || paused || starting) return
    starting = true
    const session = new Ctor()
    recognition = session
    session.lang = options.lang
    session.continuous = true
    session.interimResults = true
    session.maxAlternatives = 1
    session.onresult = (event) => {
      backoff = 180
      let interim = ''
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const piece = event.results[index]
        if (!piece) continue
        const said = (piece[0]?.transcript ?? '').trim()
        if (!said) continue
        if (piece.isFinal) options.onFinal(said)
        else interim = `${interim} ${said}`.trim()
      }
      options.onInterim(interim)
    }
    session.onerror = (event) => {
      if (!wanted) return
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        wanted = false
        options.onError('Le micro a été refusé. Autorisez-le pour écouter.')
        return
      }
      if (RESTART_ERRORS.has(event.error)) return
      options.onError('La reconnaissance vocale s’est interrompue. Nouvelle tentative…')
    }
    session.onend = () => {
      starting = false
      if (recognition === session) recognition = null
      if (!wanted || paused) return
      options.onRestart?.()
      scheduleRestart()
    }
    try {
      session.start()
      starting = false
    } catch {
      starting = false
      recognition = null
      scheduleRestart()
    }
  }

  startSession()

  return {
    stop() {
      wanted = false
      paused = false
      clearRestart()
      const current = recognition
      recognition = null
      try { current?.stop() } catch { try { current?.abort() } catch { /* déjà arrêté */ } }
    },
    pause(onPaused?: () => void) {
      if (!wanted) {
        onPaused?.()
        return
      }
      paused = true
      clearRestart()
      const current = recognition
      recognition = null
      if (!current) {
        onPaused?.()
        return
      }
      let settled = false
      const done = () => {
        if (settled) return
        settled = true
        onPaused?.()
      }
      const previous = current.onend
      current.onend = () => {
        previous?.()
        done()
      }
      try { current.abort() } catch { done() }
      setTimeout(done, 160)
    },
    resume() {
      if (!wanted) return
      paused = false
      backoff = 180
      if (recognition || starting) return
      startSession()
    },
  }
}
