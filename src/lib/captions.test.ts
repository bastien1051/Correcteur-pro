import { describe, expect, it } from 'vitest'
import { speechChunks, splitSentences, trimCaptions } from './captions'

describe('sous-titres', () => {
  it('découpe un long discours sans rien perdre', () => {
    const speech = Array.from({ length: 40 }, (_, index) => `Sentence ${index + 1} stays complete.`).join(' ')
    const sentences = splitSentences(speech)
    expect(sentences).toHaveLength(40)
    const chunks = speechChunks(speech, 80)
    expect(chunks.join(' ')).toBe(speech)
    expect(chunks.every((chunk) => chunk.length <= 80)).toBe(true)
    expect(chunks.length).toBeGreaterThan(10)
  })

  it('ne garde que les sous-titres récents', () => {
    expect(trimCaptions([1, 2, 3, 4, 5], 3)).toEqual([3, 4, 5])
  })
})
