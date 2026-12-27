import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { composeMotivation, elideDe, expandProse, type MotivationBrief } from './compose'
import { letter, letterToPlain, type Values } from './letters'

function plain(brief: MotivationBrief, variant = 0, identity?: Partial<Values>): string {
  const composed = composeMotivation(brief, variant)
  const values: Values = {
    civilite: brief.femme ? 'Madame' : 'Monsieur',
    prenom: identity?.prenom || 'Camille',
    nom: identity?.nom || 'Durand',
    adresse: '1 rue du Port',
    codePostal: '44000',
    ville: 'Nantes',
    lieu: 'Nantes',
    date: '2026-12-04',
    appel: 'Madame, Monsieur',
    destinataire: brief.entreprise,
    destAdresse: '2 quai',
    destCp: '69000',
    destVille: 'Lyon',
    ...identity,
  }
  const doc = letter(values, composed.subject, composed.paragraphs)
  return letterToPlain(doc)
}

function excludes(text: string, raw: string) {
  const norm = (value: string) => value.toLowerCase().replace(/\s+/g, ' ').trim()
  if (norm(raw).length < 12) return
  expect(norm(text), raw).not.toContain(norm(raw))
}

describe('lettre de motivation rédigée', () => {
  const driver: MotivationBrief = {
    femme: false,
    poste: 'chauffeur poids lourd',
    entreprise: 'Transports Martin',
    metier: 'transport routier',
    experience: '10 ans, livraisons nationales',
    qualites: 'rigoureux, ponctuel',
    why: '',
    disponibilite: 'immédiatement',
    type: 'spontanee',
  }
  const retail: MotivationBrief = {
    femme: true,
    poste: 'vendeuse',
    entreprise: 'Super U',
    metier: 'vente',
    experience: 'stage en caisse',
    qualites: 'souriante, dynamique',
    why: 'magasin de quartier',
    disponibilite: 'dès le mois de janvier',
    type: 'premier',
  }
  const educator: MotivationBrief = {
    femme: false,
    poste: 'éducateur spécialisé',
    entreprise: 'Association Trait d’Union',
    metier: 'travail social',
    experience: '8 ans, aide à domicile',
    qualites: 'patient, à l’écoute',
    why: 'accompagner des jeunes',
    disponibilite: '',
    type: 'reconversion',
  }

  it('rédige trois profils sans recopier les mots bruts', () => {
    const letters = [
      ['Chauffeur poids lourd', plain(driver, 0, { prenom: 'Marc', nom: 'Leclerc', ville: 'Lyon', lieu: 'Lyon' })],
      ['Premier emploi en vente', plain(retail, 0, { prenom: 'Inès', nom: 'Bernard' })],
      ['Reconversion éducateur', plain(educator, 0, { prenom: 'Karim', nom: 'Bensaïd' })],
    ] as const
    writeFileSync('/tmp/lettres-demo.txt', letters.map(([title, text]) => `# ${title}\n\n${text}`).join('\n\n----\n\n'))

    const [truck, shop, social] = letters.map((entry) => entry[1])
    expect(truck).toContain('dix ans')
    expect(truck).toContain('Transports Martin')
    expect(truck).toContain('rigueur')
    expect(truck).toContain('ponctualité')
    expect(truck).toContain('heureux')
    expect(truck).not.toContain('heureuse')
    expect(truck).toMatch(/rencontrer|entretien|nous voir/)
    excludes(truck, 'rigoureux, ponctuel')
    excludes(truck, '10 ans, livraisons nationales')

    expect(shop).toContain('premier')
    expect(shop).toContain('heureuse')
    expect(shop).toContain('Super U')
    expect(shop).toContain('accueil')
    expect(shop).toContain('dynamisme')
    excludes(shop, 'stage en caisse')
    excludes(shop, 'souriante, dynamique')
    excludes(shop, 'magasin de quartier')

    expect(social).toContain('reconversion')
    expect(social).toContain('huit ans')
    expect(social).toContain('éducateur spécialisé')
    expect(social).toContain('patience')
    expect(social).toContain('écoute')
    excludes(social, '8 ans, aide à domicile')
    excludes(social, 'patient, à l’écoute')
    excludes(social, 'accompagner des jeunes')

    for (const text of [truck, shop, social]) {
      expect(text).not.toMatch(/undefined|\[|\]|à compléter|placeholder/i)
      expect(text).toContain('Je vous prie d’agréer')
    }
    expect(plain(driver, 0)).not.toBe(plain(driver, 1))
  })

  it('élide « de » devant une voyelle', () => {
    expect(elideDe('assistante de librairie')).toBe('d’assistante de librairie')
    expect(elideDe('chauffeur poids lourd')).toBe('de chauffeur poids lourd')
    expect(composeMotivation({
      femme: true,
      poste: 'assistante de librairie',
      entreprise: 'Maisons Dupont',
      metier: 'librairie',
      experience: 'stage',
      qualites: 'rigoureuse',
      why: '',
      disponibilite: '',
      type: 'premier',
    }).subject).toBe('Candidature au poste d’assistante de librairie')
  })

  it('formule un motif de résiliation sans recopier la phrase', () => {
    const text = expandProse('je déménage à l’étranger', 'motif')
    expect(text).toContain('déménagement')
    expect(text.toLowerCase()).not.toContain('je déménage à l’étranger')
  })
})
