import { describe, expect, it } from 'vitest'
import { conversationExcerpt, conversationPlain, type SavedConversation } from './conversations'

const sample: SavedConversation = {
  id: '1',
  createdAt: 1,
  title: 'Français ↔ Anglais',
  excerpt: 'Hello',
  myLang: 'fr',
  theirLang: 'en',
  turns: [
    { side: 'me', original: 'Bonjour', translated: 'Hello', source: 'fr', target: 'en', mode: 'en ligne', at: 1 },
    { side: 'them', original: 'How are you?', translated: 'Comment allez-vous ?', source: 'en', target: 'fr', mode: 'hors ligne', at: 2 },
  ],
}

describe('conversations enregistrées', () => {
  it('exporte le texte des deux côtés', () => {
    const text = conversationPlain(sample, { me: 'Moi', them: 'L’autre personne' })
    expect(text).toContain('Moi : Bonjour')
    expect(text).toContain('→ Hello')
    expect(text).toContain('L’autre personne : How are you?')
    expect(text).toContain('→ Comment allez-vous ?')
  })

  it('résume le dernier tour', () => {
    expect(conversationExcerpt(sample.turns)).toBe('Comment allez-vous ?')
  })
})
