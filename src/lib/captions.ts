/** Découpe un discours en phrases, sans rien perdre. */
export function splitSentences(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const parts = clean.match(/[^.!?…]+(?:[.!?…]+|$)/g) ?? [clean]
  return parts.map((part) => part.trim()).filter(Boolean)
}

/**
 * Regroupe les phrases sous une taille sûre pour tous les services gratuits.
 * MyMemory plafonne vers 420 octets ; Lingva vers 700 caractères ; Google bien au-delà.
 */
export function speechChunks(text: string, maxChars = 380): string[] {
  const sentences = splitSentences(text)
  const chunks: string[] = []
  let current = ''
  const pushCurrent = () => {
    if (current) chunks.push(current)
    current = ''
  }
  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      pushCurrent()
      let rest = sentence
      while (rest.length > maxChars) {
        let cut = rest.lastIndexOf(' ', maxChars)
        if (cut < Math.floor(maxChars * 0.4)) cut = maxChars
        chunks.push(rest.slice(0, cut).trim())
        rest = rest.slice(cut).trim()
      }
      current = rest
      continue
    }
    const next = current ? `${current} ${sentence}` : sentence
    if (next.length > maxChars) {
      pushCurrent()
      current = sentence
    } else {
      current = next
    }
  }
  pushCurrent()
  return chunks
}

export type Caption = {
  original: string
  translated: string
  mode: 'hors ligne' | 'en ligne' | ''
}

export function trimCaptions<T>(items: T[], max: number): T[] {
  return items.length > max ? items.slice(-max) : items
}
