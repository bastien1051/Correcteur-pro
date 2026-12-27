import { CONVERSATION_STORE, openAppDb } from './db'

export type ConversationTurn = {
  side: 'me' | 'them'
  original: string
  translated: string
  source: string
  target: string
  mode: 'hors ligne' | 'en ligne'
  at: number
}

export type SavedConversation = {
  id: string
  createdAt: number
  title: string
  excerpt: string
  myLang: string
  theirLang: string
  turns: ConversationTurn[]
}

const LOCAL_KEY = 'correcteur-pro-conversations'
const MAX_SAVED = 30
let useLocal = false

function readLocal(): SavedConversation[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    const parsed = raw ? JSON.parse(raw) as SavedConversation[] : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeLocal(items: SavedConversation[]) {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(items.slice(0, MAX_SAVED)))
}

function sortSaved(items: SavedConversation[]): SavedConversation[] {
  return [...items].sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_SAVED)
}

async function allFrom(db: IDBDatabase): Promise<SavedConversation[]> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(CONVERSATION_STORE, 'readonly').objectStore(CONVERSATION_STORE).getAll()
    request.onsuccess = () => resolve((request.result as SavedConversation[]) ?? [])
    request.onerror = () => reject(request.error)
  })
}

export async function listConversations(): Promise<SavedConversation[]> {
  if (useLocal) return sortSaved(readLocal())
  try {
    const db = await openAppDb()
    const items = await allFrom(db)
    db.close()
    return sortSaved(items)
  } catch {
    useLocal = true
    return sortSaved(readLocal())
  }
}

async function persist(items: SavedConversation[]): Promise<SavedConversation[]> {
  const next = sortSaved(items)
  if (useLocal) {
    writeLocal(next)
    return next
  }
  try {
    const db = await openAppDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CONVERSATION_STORE, 'readwrite')
      const store = tx.objectStore(CONVERSATION_STORE)
      store.clear()
      for (const item of next) store.put(item)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {
    useLocal = true
    writeLocal(next)
  }
  return next
}

export async function pinConversation(record: SavedConversation): Promise<SavedConversation[]> {
  const items = await listConversations()
  return persist([record, ...items.filter((item) => item.id !== record.id)])
}

export async function removeConversation(id: string): Promise<SavedConversation[]> {
  const items = await listConversations()
  return persist(items.filter((item) => item.id !== id))
}

export function conversationPlain(record: SavedConversation, labels: { me: string; them: string }): string {
  const lines = [
    record.title,
    '',
    ...record.turns.flatMap((turn) => {
      const who = turn.side === 'me' ? labels.me : labels.them
      return [`${who} : ${turn.original}`, `→ ${turn.translated}`, '']
    }),
  ]
  return lines.join('\n').trim() + '\n'
}

export function conversationExcerpt(turns: ConversationTurn[]): string {
  const last = turns[turns.length - 1]
  const text = (last?.translated || last?.original || '').replace(/\s+/g, ' ').trim()
  return text.length > 140 ? `${text.slice(0, 139).trim()}…` : text
}
