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
import { listenOnce, recognitionSupported, type ListenHandle } from '../lib/listen'
import { onDeviceSupported, prepareDetector, prepareTranslator } from '../lib/ondevice'
import { transferFile } from '../lib/save-file'
import { speakText, stopSpeaking } from '../lib/speak'
import { translateTurn } from '../lib/turn'
import { toast } from './toast'

const MAX_BUBBLES = 12
const IDLE_MS = 20000

export type ConversationView = {
  pause: () => void
  refreshSaved: () => Promise<void>
}

export function mountConversation(host: HTMLElement): ConversationView {
  const langOptions = (selected: string) => TARGET_LANGUAGES
    .map((lang) => `<option value="${lang.id}"${lang.id === selected ? ' selected' : ''}>${lang.label}</option>`)
    .join('')

  host.innerHTML = `
    <p class="lede">Choisissez les deux langues. Touchez votre micro, parlez, puis laissez l’autre personne répondre avec le sien. La phrase est traduite et lue à voix haute.</p>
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
      <button class="btn" id="pin-talk" type="button">Épingler</button>
      <button class="btn quiet" id="clear-talk" type="button">Effacer</button>
    </div>
    <p class="status" id="talk-status" role="status"></p>
    <div class="talk" id="talk-stage">
      <div class="talk-half them" id="them-half">
        <p class="talk-who" id="them-label">L’autre personne</p>
        <div class="bubbles" id="them-bubbles"></div>
        <button class="mic them" id="mic-them" type="button">Micro — l’autre personne</button>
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
  const themBubbles = host.querySelector<HTMLElement>('#them-bubbles')!
  const micMe = host.querySelector<HTMLButtonElement>('#mic-me')!
  const micThem = host.querySelector<HTMLButtonElement>('#mic-them')!
  const splitBtn = host.querySelector<HTMLButtonElement>('#split-toggle')!
  const typed = host.querySelector<HTMLTextAreaElement>('#talk-typed')!
  const savedHost = host.querySelector<HTMLElement>('#saved-talks')!
  const meLabel = host.querySelector<HTMLElement>('#me-label')!
  const themLabel = host.querySelector<HTMLElement>('#them-label')!

  let turns: ConversationTurn[] = []
  let listening: ListenHandle | null = null
  let activeSide: 'me' | 'them' | null = null
  let holdTimer = 0
  let idleTimer = 0
  let busy = false
  let queued: { side: 'me' | 'them'; said: string } | null = null
  let split = false

  const setStatus = (message: string) => { status.textContent = message }

  const refreshLabels = () => {
    meLabel.textContent = `Vous · ${languageLabel(myLang.value)}`
    themLabel.textContent = `L’autre personne · ${languageLabel(theirLang.value)}`
    micMe.textContent = activeSide === 'me' ? 'Je vous écoute…' : `Micro — ${languageLabel(myLang.value)}`
    micThem.textContent = activeSide === 'them' ? 'Écoute en cours…' : `Micro — ${languageLabel(theirLang.value)}`
    micMe.classList.toggle('hot', activeSide === 'me')
    micThem.classList.toggle('hot', activeSide === 'them')
  }

  const stopMic = () => {
    window.clearTimeout(idleTimer)
    listening?.stop()
    listening = null
    activeSide = null
    refreshLabels()
  }

  const armIdle = () => {
    window.clearTimeout(idleTimer)
    idleTimer = window.setTimeout(() => {
      if (!listening) return
      stopMic()
      setStatus('Micro arrêté après un moment sans parole.')
    }, IDLE_MS)
  }

  const render = () => {
    const paint = (root: HTMLElement, forSide: 'me' | 'them' | 'all') => {
      root.replaceChildren()
      if (!turns.length) {
        const empty = document.createElement('p')
        empty.className = 'notice'
        empty.textContent = 'Les phrases apparaîtront ici. Seules les douze dernières restent en mémoire, sauf si vous épinglez la conversation.'
        root.append(empty)
        return
      }
      for (const turn of turns) {
        if (forSide !== 'all' && turn.side !== forSide && forSide === 'them') {
          /* les deux côtés voient tout, l’autre moitié est seulement retournée */
        }
        const bubble = document.createElement('article')
        bubble.className = `bubble ${turn.side}`
        const original = document.createElement('p')
        original.className = 'bubble-original'
        original.textContent = turn.original
        original.lang = turn.source
        original.dir = languageMeta(turn.source).dir
        const translated = document.createElement('p')
        translated.className = 'bubble-translated'
        translated.textContent = turn.translated
        translated.lang = turn.target
        translated.dir = languageMeta(turn.target).dir
        const meta = document.createElement('p')
        meta.className = 'bubble-mode'
        meta.textContent = turn.mode
        bubble.append(original, translated, meta)
        root.append(bubble)
      }
      root.scrollTop = root.scrollHeight
    }
    paint(bubbles, 'all')
    paint(themBubbles, 'all')
  }

  const rememberTurn = (turn: ConversationTurn) => {
    turns = [...turns, turn].slice(-MAX_BUBBLES)
    render()
  }

  async function preparePair() {
    if (!onDeviceSupported()) return
    setStatus('Préparation de la traduction sur l’appareil…')
    await Promise.all([
      prepareDetector(),
      prepareTranslator(myLang.value, theirLang.value, (ratio) => setStatus(`Modèle hors ligne : ${Math.round(ratio * 100)} %.`)),
      prepareTranslator(theirLang.value, myLang.value),
    ])
  }

  async function handleUtterance(side: 'me' | 'them', said: string) {
    const original = said.replace(/\s+/g, ' ').trim()
    if (!original) return
    if (busy) {
      queued = { side, said: original }
      return
    }
    busy = true
    stopMic()
    stopSpeaking()
    const source = side === 'me' ? myLang.value : theirLang.value
    const target = side === 'me' ? theirLang.value : myLang.value
    setStatus('Traduction…')
    try {
      const result = await translateTurn(original, source, target, setStatus)
      rememberTurn({
        side,
        original,
        translated: result.text,
        source,
        target,
        mode: result.mode,
        at: Date.now(),
      })
      setStatus(result.mode === 'hors ligne' ? 'Traduit hors ligne.' : 'Traduit en ligne.')
      busy = false
      const meta = languageMeta(target)
      void speakText(result.text, meta.speech, meta.id)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'La traduction a échoué.')
      busy = false
    }
    const next = queued
    queued = null
    if (next) void handleUtterance(next.side, next.said)
  }

  function startListen(side: 'me' | 'them') {
    if (busy) return
    if (activeSide === side && listening) {
      stopMic()
      setStatus('Micro arrêté.')
      return
    }
    stopMic()
    stopSpeaking()
    if (!recognitionSupported()) {
      setStatus('La reconnaissance vocale n’est pas disponible ici. Écrivez la phrase ci-dessous.')
      return
    }
    const lang = languageMeta(side === 'me' ? myLang.value : theirLang.value).speech
    activeSide = side
    refreshLabels()
    setStatus('Parlez maintenant.')
    void preparePair().catch(() => undefined)
    listening = listenOnce({
      lang,
      onPartial: (text) => setStatus(text || 'Parlez maintenant.'),
      onFinal: (text) => { void handleUtterance(side, text) },
      onError: (message) => { if (message) setStatus(message) },
      onEnd: () => {
        listening = null
        if (activeSide === side) {
          activeSide = null
          refreshLabels()
        }
      },
    })
    armIdle()
  }

  function bindMic(button: HTMLButtonElement, side: 'me' | 'them') {
    let pressedAt = 0
    let held = false
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      pressedAt = Date.now()
      held = false
      window.clearTimeout(holdTimer)
      holdTimer = window.setTimeout(() => {
        held = true
        if (activeSide !== side) startListen(side)
      }, 280)
    })
    const release = () => {
      window.clearTimeout(holdTimer)
      if (held) {
        stopMic()
        return
      }
      if (Date.now() - pressedAt < 280) startListen(side)
    }
    button.addEventListener('pointerup', release)
    button.addEventListener('pointercancel', () => {
      window.clearTimeout(holdTimer)
      if (held) stopMic()
    })
  }

  bindMic(micMe, 'me')
  bindMic(micThem, 'them')

  myLang.addEventListener('change', () => {
    if (myLang.value === theirLang.value) theirLang.value = myLang.value === 'fr' ? 'en' : 'fr'
    refreshLabels()
  })
  theirLang.addEventListener('change', () => {
    if (myLang.value === theirLang.value) myLang.value = theirLang.value === 'fr' ? 'en' : 'fr'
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
    stopMic()
    stopSpeaking()
    turns = []
    render()
    setStatus('Conversation effacée de la mémoire.')
  })

  host.querySelector('#pin-talk')!.addEventListener('click', () => { void pinCurrent() })

  host.querySelector('#send-me')!.addEventListener('click', () => {
    const text = typed.value.trim()
    if (!text) return
    typed.value = ''
    void preparePair().catch(() => undefined)
    void handleUtterance('me', text)
  })
  host.querySelector('#send-them')!.addEventListener('click', () => {
    const text = typed.value.trim()
    if (!text) return
    typed.value = ''
    void preparePair().catch(() => undefined)
    void handleUtterance('them', text)
  })

  async function pinCurrent() {
    if (!turns.length) {
      toast('Aucune phrase à épingler.')
      return
    }
    const record: SavedConversation = {
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      title: `${languageLabel(myLang.value)} ↔ ${languageLabel(theirLang.value)}`,
      excerpt: conversationExcerpt(turns),
      myLang: myLang.value,
      theirLang: theirLang.value,
      turns: [...turns],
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
      empty.textContent = 'Aucune conversation épinglée. Le bouton Épingler enregistre la conversation en cours, uniquement sur cet appareil.'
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
        turns = item.turns.slice(-MAX_BUBBLES)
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
    stopMic()
    stopSpeaking()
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
  } else if (!onDeviceSupported()) {
    setStatus('La traduction hors ligne du navigateur n’est pas disponible ici. Les phrases passeront par un service gratuit en ligne.')
  }

  return { pause, refreshSaved }
}
