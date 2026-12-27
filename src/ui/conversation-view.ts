import { trimCaptions } from '../lib/captions'
import {
  conversationExcerpt,
  conversationPlain,
  listConversations,
  pinConversation,
  removeConversation,
  type ConversationTurn,
  type SavedConversation,
} from '../lib/conversations'
import { formatHistoryDate } from '../lib/history'
import { languageLabel, languageMeta, TARGET_LANGUAGES } from '../lib/languages'
import { listenContinuous, listenOnce, recognitionSupported, type ListenHandle } from '../lib/listen'
import { onDeviceSupported, prepareDetector, prepareTranslator } from '../lib/ondevice'
import { transferFile } from '../lib/save-file'
import { speakText, stopSpeaking } from '../lib/speak'
import { translateTurn } from '../lib/turn'
import { toast } from './toast'

const MAX_VISIBLE = 24
const INTERIM_MS = 400

export type ConversationView = {
  pause: () => void
  refreshSaved: () => Promise<void>
}

export function mountConversation(host: HTMLElement): ConversationView {
  const langOptions = (selected: string) => TARGET_LANGUAGES
    .map((lang) => `<option value="${lang.id}"${lang.id === selected ? ' selected' : ''}>${lang.label}</option>`)
    .join('')

  host.innerHTML = `
    <p class="lede">L’écoute continue reçoit l’autre personne sans couper. Touchez votre micro seulement pour répondre. La lecture à voix haute reste coupée tant que vous ne l’activez pas.</p>
    <div class="row talk-langs">
      <label class="field grow">Vous
        <select id="my-lang" aria-label="Votre langue">${langOptions('fr')}</select>
      </label>
      <label class="field grow">L’autre personne
        <select id="their-lang" aria-label="Langue de l’autre personne">${langOptions('en')}</select>
      </label>
    </div>
    <div class="toolbar">
      <button class="btn" id="split-toggle" type="button" aria-pressed="false">Face à face</button>
      <button class="btn" id="speak-toggle" type="button" aria-pressed="false">Lire à voix haute</button>
      <button class="btn" id="pin-talk" type="button">Épingler</button>
      <button class="btn quiet" id="clear-talk" type="button">Effacer</button>
    </div>
    <p class="status" id="talk-status" role="status"></p>
    <div class="talk" id="talk-stage">
      <div class="talk-half them" id="them-half">
        <p class="talk-who" id="them-label">L’autre personne</p>
        <div class="live-captions" id="live-captions" aria-live="polite"></div>
        <button class="mic them" id="listen-them" type="button">Écoute continue</button>
      </div>
      <div class="talk-half me" id="me-half">
        <div class="bubbles" id="talk-bubbles" aria-live="polite"></div>
        <p class="talk-who" id="me-label">Vous</p>
        <button class="mic me" id="mic-me" type="button">Micro — vous</button>
      </div>
    </div>
    <label class="field talk-type">Écrire à la place de parler
      <textarea id="talk-typed" rows="2" placeholder="Si le micro n’est pas disponible, écrivez ici."></textarea>
    </label>
    <div class="toolbar">
      <button class="btn me-btn" id="send-me" type="button">Envoyer de votre côté</button>
      <button class="btn them-btn" id="send-them" type="button">Envoyer de l’autre côté</button>
    </div>
    <h2 class="saved-title">Conversations épinglées</h2>
    <div class="history-list" id="saved-talks"></div>
  `

  const myLang = host.querySelector<HTMLSelectElement>('#my-lang')!
  const theirLang = host.querySelector<HTMLSelectElement>('#their-lang')!
  const status = host.querySelector<HTMLElement>('#talk-status')!
  const stage = host.querySelector<HTMLElement>('#talk-stage')!
  const bubbles = host.querySelector<HTMLElement>('#talk-bubbles')!
  const captionsHost = host.querySelector<HTMLElement>('#live-captions')!
  const listenBtn = host.querySelector<HTMLButtonElement>('#listen-them')!
  const micMe = host.querySelector<HTMLButtonElement>('#mic-me')!
  const splitBtn = host.querySelector<HTMLButtonElement>('#split-toggle')!
  const speakBtn = host.querySelector<HTMLButtonElement>('#speak-toggle')!
  const typed = host.querySelector<HTMLTextAreaElement>('#talk-typed')!
  const savedHost = host.querySelector<HTMLElement>('#saved-talks')!
  const meLabel = host.querySelector<HTMLElement>('#me-label')!
  const themLabel = host.querySelector<HTMLElement>('#them-label')!

  let session: ConversationTurn[] = []
  let listening: ListenHandle | null = null
  let mineHandle: ListenHandle | null = null
  let continuous = false
  let myMic = false
  let speakAloud = false
  let split = false
  let interimOriginal = ''
  let interimTranslated = ''
  let interimTimer = 0
  let interimSeq = 0
  let finalChain = Promise.resolve()
  let holdTimer = 0

  const setStatus = (message: string) => { status.textContent = message }

  const refreshLabels = () => {
    meLabel.textContent = `Vous · ${languageLabel(myLang.value)}`
    themLabel.textContent = `L’autre personne · ${languageLabel(theirLang.value)}`
    micMe.textContent = myMic ? 'Je vous écoute…' : `Micro — ${languageLabel(myLang.value)}`
    listenBtn.textContent = continuous ? 'Arrêter l’écoute' : 'Écoute continue'
    micMe.classList.toggle('hot', myMic)
    listenBtn.classList.toggle('hot', continuous)
    speakBtn.setAttribute('aria-pressed', speakAloud ? 'true' : 'false')
    speakBtn.textContent = speakAloud ? 'Lecture activée' : 'Lire à voix haute'
  }

  const stopAll = () => {
    window.clearTimeout(interimTimer)
    listening?.stop()
    mineHandle?.stop()
    listening = null
    mineHandle = null
    continuous = false
    myMic = false
    interimOriginal = ''
    interimTranslated = ''
    refreshLabels()
  }

  const visibleTurns = () => trimCaptions(session, MAX_VISIBLE)

  const render = () => {
    captionsHost.replaceChildren()
    const shown = visibleTurns().filter((turn) => turn.side === 'them')
    if (!shown.length && !interimOriginal) {
      const empty = document.createElement('p')
      empty.className = 'notice'
      empty.textContent = 'Les sous-titres apparaîtront ici, en grand. L’écoute continue ne s’arrête pas toute seule.'
      captionsHost.append(empty)
    }
    for (const turn of shown) {
      captionsHost.append(captionNode(turn.original, turn.translated, turn.mode, turn.source, turn.target, false))
    }
    if (interimOriginal) {
      captionsHost.append(captionNode(interimOriginal, interimTranslated || '…', '', theirLang.value, myLang.value, true))
    }
    captionsHost.scrollTop = captionsHost.scrollHeight

    bubbles.replaceChildren()
    const mine = visibleTurns().filter((turn) => turn.side === 'me')
    if (!mine.length) {
      const empty = document.createElement('p')
      empty.className = 'notice'
      empty.textContent = 'Vos réponses apparaîtront ici. Seuls les derniers échanges restent affichés, sauf si vous épinglez.'
      bubbles.append(empty)
    }
    for (const turn of mine) {
      const bubble = document.createElement('article')
      bubble.className = 'bubble me'
      const original = document.createElement('p')
      original.className = 'bubble-original'
      original.textContent = turn.original
      const translated = document.createElement('p')
      translated.className = 'bubble-translated'
      translated.textContent = turn.translated
      const meta = document.createElement('p')
      meta.className = 'bubble-mode'
      meta.textContent = turn.mode
      bubble.append(original, translated, meta)
      bubbles.append(bubble)
    }
    bubbles.scrollTop = bubbles.scrollHeight
  }

  function captionNode(original: string, translated: string, mode: string, source: string, target: string, live: boolean) {
    const block = document.createElement('article')
    block.className = live ? 'caption live' : 'caption'
    const src = document.createElement('p')
    src.className = 'caption-original'
    src.textContent = original
    src.lang = source
    src.dir = languageMeta(source).dir
    const dst = document.createElement('p')
    dst.className = 'caption-translated'
    dst.textContent = translated
    dst.lang = target
    dst.dir = languageMeta(target).dir
    block.append(src, dst)
    if (mode) {
      const meta = document.createElement('p')
      meta.className = 'bubble-mode'
      meta.textContent = mode
      block.append(meta)
    }
    return block
  }

  const rememberTurn = (turn: ConversationTurn) => {
    session = [...session, turn]
    render()
  }

  async function preparePair() {
    if (!onDeviceSupported()) return
    await Promise.all([
      prepareDetector(),
      prepareTranslator(myLang.value, theirLang.value),
      prepareTranslator(theirLang.value, myLang.value),
    ])
  }

  function scheduleInterim(text: string) {
    interimOriginal = text
    if (!text) {
      interimTranslated = ''
      render()
      return
    }
    render()
    window.clearTimeout(interimTimer)
    const seq = ++interimSeq
    interimTimer = window.setTimeout(() => {
      void translateTurn(text, theirLang.value, myLang.value).then((result) => {
        if (seq !== interimSeq || interimOriginal !== text) return
        interimTranslated = result.text
        render()
      }).catch(() => undefined)
    }, INTERIM_MS)
  }

  function appendFinal(said: string) {
    const original = said.replace(/\s+/g, ' ').trim()
    if (!original) return
    interimOriginal = ''
    interimTranslated = ''
    interimSeq += 1
    window.clearTimeout(interimTimer)
    finalChain = finalChain.then(async () => {
      try {
        const result = await translateTurn(original, theirLang.value, myLang.value)
        rememberTurn({
          side: 'them',
          original,
          translated: result.text,
          source: theirLang.value,
          target: myLang.value,
          mode: result.mode,
          at: Date.now(),
        })
        setStatus(continuous ? 'Écoute continue en cours.' : (result.mode === 'hors ligne' ? 'Traduit hors ligne.' : 'Traduit en ligne.'))
        if (speakAloud) {
          listening?.pause?.()
          const meta = languageMeta(myLang.value)
          await speakAndWait(result.text, meta.speech, meta.id)
          await new Promise((resolve) => window.setTimeout(resolve, 250))
          if (continuous) listening?.resume?.()
        }
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'La traduction a échoué.')
      }
    })
  }

  function startContinuous() {
    if (continuous) {
      stopAll()
      setStatus('Écoute arrêtée.')
      render()
      return
    }
    stopAll()
    stopSpeaking()
    if (!recognitionSupported()) {
      setStatus('La reconnaissance vocale n’est pas disponible ici. Écrivez la phrase ci-dessous.')
      return
    }
    continuous = true
    refreshLabels()
    setStatus('Écoute continue en cours.')
    void preparePair().catch(() => undefined)
    listening = listenContinuous({
      lang: languageMeta(theirLang.value).speech,
      onInterim: (text) => scheduleInterim(text),
      onFinal: (text) => appendFinal(text),
      onError: (message) => { if (message) setStatus(message) },
      onRestart: () => { if (continuous) setStatus('Écoute continue en cours.') },
    })
    if (!listening) {
      continuous = false
      refreshLabels()
    }
  }

  async function handleMine(said: string) {
    const original = said.replace(/\s+/g, ' ').trim()
    if (!original) return
    listening?.pause?.()
    stopSpeaking()
    setStatus('Traduction…')
    try {
      const result = await translateTurn(original, myLang.value, theirLang.value)
      rememberTurn({
        side: 'me',
        original,
        translated: result.text,
        source: myLang.value,
        target: theirLang.value,
        mode: result.mode,
        at: Date.now(),
      })
      const meta = languageMeta(theirLang.value)
      await speakAndWait(result.text, meta.speech, meta.id)
      setStatus(result.mode === 'hors ligne' ? 'Traduit hors ligne.' : 'Traduit en ligne.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'La traduction a échoué.')
    } finally {
      myMic = false
      refreshLabels()
    }
  }

  function speakAndWait(text: string, speech: string, code: string): Promise<void> {
    return new Promise((resolve) => {
      void speakText(text, speech, code, () => resolve()).then((started) => {
        if (!started) resolve()
      })
    })
  }

  function startMyMic() {
    if (myMic) {
      mineHandle?.stop()
      mineHandle = null
      myMic = false
      refreshLabels()
      return
    }
    if (!recognitionSupported()) {
      setStatus('La reconnaissance vocale n’est pas disponible ici. Écrivez la phrase ci-dessous.')
      return
    }
    const resumeAfter = continuous
    if (continuous) listening?.pause?.()
    stopSpeaking()
    myMic = true
    refreshLabels()
    setStatus('Parlez maintenant.')
    mineHandle = listenOnce({
      lang: languageMeta(myLang.value).speech,
      onPartial: (text) => setStatus(text || 'Parlez maintenant.'),
      onFinal: (text) => { void handleMine(text) },
      onError: (message) => { if (message) setStatus(message) },
      onEnd: () => {
        mineHandle = null
        myMic = false
        refreshLabels()
        if (resumeAfter && continuous) listening?.resume?.()
      },
    })
    if (!mineHandle && resumeAfter) listening?.resume?.()
  }

  listenBtn.addEventListener('click', () => startContinuous())

  let pressedAt = 0
  let held = false
  micMe.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    pressedAt = Date.now()
    held = false
    window.clearTimeout(holdTimer)
    holdTimer = window.setTimeout(() => {
      held = true
      if (!myMic) startMyMic()
    }, 280)
  })
  const releaseMine = () => {
    window.clearTimeout(holdTimer)
    if (held) {
      mineHandle?.stop()
      mineHandle = null
      myMic = false
      refreshLabels()
      if (continuous) listening?.resume?.()
      return
    }
    if (Date.now() - pressedAt < 280) startMyMic()
  }
  micMe.addEventListener('pointerup', releaseMine)
  micMe.addEventListener('pointercancel', () => {
    window.clearTimeout(holdTimer)
    if (held) {
      myMic = false
      refreshLabels()
    }
  })

  speakBtn.addEventListener('click', () => {
    speakAloud = !speakAloud
    refreshLabels()
  })

  myLang.addEventListener('change', () => {
    if (myLang.value === theirLang.value) theirLang.value = myLang.value === 'fr' ? 'en' : 'fr'
    refreshLabels()
  })
  theirLang.addEventListener('change', () => {
    if (myLang.value === theirLang.value) myLang.value = theirLang.value === 'fr' ? 'en' : 'fr'
    if (continuous) {
      stopAll()
      startContinuous()
    }
    refreshLabels()
  })

  splitBtn.addEventListener('click', () => {
    split = !split
    stage.classList.toggle('split', split)
    splitBtn.setAttribute('aria-pressed', split ? 'true' : 'false')
    splitBtn.textContent = split ? 'Vue normale' : 'Face à face'
    document.body.classList.toggle('talk-split', split)
  })

  host.querySelector('#clear-talk')!.addEventListener('click', () => {
    stopAll()
    stopSpeaking()
    session = []
    render()
    setStatus('Conversation effacée de la mémoire.')
  })

  host.querySelector('#pin-talk')!.addEventListener('click', () => { void pinCurrent() })

  host.querySelector('#send-me')!.addEventListener('click', () => {
    const text = typed.value.trim()
    if (!text) return
    typed.value = ''
    void preparePair().catch(() => undefined)
    void handleMine(text)
  })
  host.querySelector('#send-them')!.addEventListener('click', () => {
    const text = typed.value.trim()
    if (!text) return
    typed.value = ''
    void preparePair().catch(() => undefined)
    appendFinal(text)
  })

  async function pinCurrent() {
    await finalChain
    if (!session.length) {
      toast('Aucune phrase à épingler.')
      return
    }
    const record: SavedConversation = {
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      title: `${languageLabel(myLang.value)} ↔ ${languageLabel(theirLang.value)}`,
      excerpt: conversationExcerpt(session),
      myLang: myLang.value,
      theirLang: theirLang.value,
      turns: [...session],
    }
    await pinConversation(record)
    toast('Conversation épinglée sur cet appareil.')
    await refreshSaved()
  }

  async function refreshSaved() {
    const items = await listConversations()
    savedHost.replaceChildren()
    if (!items.length) {
      const empty = document.createElement('div')
      empty.className = 'notice'
      empty.textContent = 'Aucune conversation épinglée. Le bouton Épingler enregistre toute la session en cours, uniquement sur cet appareil.'
      savedHost.append(empty)
      return
    }
    for (const item of items) {
      const card = document.createElement('article')
      card.className = 'history-item'
      const body = document.createElement('div')
      const kind = document.createElement('p')
      kind.className = 'kind'
      kind.textContent = 'Conversation'
      const title = document.createElement('h3')
      title.textContent = item.title
      const excerpt = document.createElement('p')
      excerpt.textContent = item.excerpt
      const when = document.createElement('p')
      when.className = 'meta'
      when.textContent = formatHistoryDate(item.createdAt)
      body.append(kind, title, excerpt, when)
      const actions = document.createElement('div')
      actions.className = 'toolbar'
      const open = document.createElement('button')
      open.type = 'button'
      open.className = 'btn'
      open.textContent = 'Ouvrir'
      open.addEventListener('click', () => {
        session = [...item.turns]
        myLang.value = item.myLang
        theirLang.value = item.theirLang
        refreshLabels()
        render()
        setStatus('Conversation épinglée rouverte.')
      })
      const exportBtn = document.createElement('button')
      exportBtn.type = 'button'
      exportBtn.className = 'btn'
      exportBtn.textContent = 'Exporter'
      exportBtn.addEventListener('click', () => {
        const text = conversationPlain(item, { me: 'Vous', them: 'L’autre personne' })
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
        void transferFile(blob, 'conversation.txt', 'save', text).then((message) => {
          if (message) toast(message)
        })
      })
      const remove = document.createElement('button')
      remove.type = 'button'
      remove.className = 'btn quiet'
      remove.textContent = 'Supprimer'
      let confirmDelete = false
      remove.addEventListener('click', async () => {
        if (!confirmDelete) {
          confirmDelete = true
          remove.textContent = 'Confirmer'
          window.setTimeout(() => {
            confirmDelete = false
            remove.textContent = 'Supprimer'
          }, 4000)
          return
        }
        await removeConversation(item.id)
        await refreshSaved()
      })
      actions.append(open, exportBtn, remove)
      card.append(body, actions)
      savedHost.append(card)
    }
  }

  const pause = () => {
    stopAll()
    stopSpeaking()
    setStatus('Écoute arrêtée : l’application n’est plus au premier plan.')
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  window.addEventListener('pagehide', pause)

  refreshLabels()
  render()
  void refreshSaved()
  if (!recognitionSupported()) {
    setStatus('Sur ce navigateur, la reconnaissance vocale peut manquer. La saisie écrite reste disponible.')
  }

  return { pause, refreshSaved }
}
