import { describe, expect, it } from 'vitest'
import { pickVoice, voiceScore } from './speak'

const voices = [
  { lang: 'en-US', name: 'English US', localService: true },
  { lang: 'fr-FR', name: 'Thomas', localService: true },
  { lang: 'fr-CA', name: 'French CA' },
  { lang: 'de-DE', name: 'Google Deutsch' },
  { lang: 'zh-CN', name: 'Chinese' },
]

describe('voix de lecture', () => {
  it('choisit une voix de la langue d’arrivée', () => {
    expect(pickVoice(voices, 'fr-FR', 'fr')?.lang).toBe('fr-FR')
    expect(pickVoice(voices, 'en-GB', 'en')?.lang).toBe('en-US')
    expect(pickVoice(voices, 'de-DE', 'de')?.name).toBe('Google Deutsch')
    expect(pickVoice(voices, 'zh-CN', 'zh')?.lang).toBe('zh-CN')
  })

  it('écarte une voix d’une autre langue', () => {
    expect(voiceScore({ lang: 'es-ES', name: 'Spanish' }, 'fr-FR', 'fr')).toBe(0)
    expect(pickVoice(voices, 'ja-JP', 'ja')).toBeUndefined()
  })
})
