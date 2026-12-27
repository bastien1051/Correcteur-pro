const DB_NAME = 'correcteur-pro'
export const DB_VERSION = 2
export const HISTORY_STORE = 'history'
export const CONVERSATION_STORE = 'conversations'

export function openAppDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(HISTORY_STORE)) db.createObjectStore(HISTORY_STORE, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(CONVERSATION_STORE)) db.createObjectStore(CONVERSATION_STORE, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
