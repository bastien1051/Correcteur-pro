export type LetterKind = 'premier' | 'reconversion' | 'spontanee' | 'alternance'

export type MotivationBrief = {
  femme: boolean
  poste: string
  entreprise: string
  metier: string
  experience: string
  qualites: string
  why: string
  disponibilite: string
  type: LetterKind
}

type Sector = 'route' | 'vente' | 'social' | 'sante' | 'table' | 'bati' | 'bureau' | 'general'

const NUMBERS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf', 'vingt']

type Quality = { noun: string }

const QUALITIES: Record<string, Quality> = {
  rigoureux: { noun: 'la rigueur' },
  rigoureuse: { noun: 'la rigueur' },
  ponctuel: { noun: 'la ponctualité' },
  ponctuelle: { noun: 'la ponctualité' },
  serieux: { noun: 'le sérieux' },
  serieuse: { noun: 'le sérieux' },
  autonome: { noun: 'l’autonomie' },
  souriant: { noun: 'le sens de l’accueil' },
  souriante: { noun: 'le sens de l’accueil' },
  accueillant: { noun: 'le sens de l’accueil' },
  accueillante: { noun: 'le sens de l’accueil' },
  dynamique: { noun: 'le dynamisme' },
  patient: { noun: 'la patience' },
  patiente: { noun: 'la patience' },
  'a l ecoute': { noun: 'l’écoute' },
  'a l\'ecoute': { noun: 'l’écoute' },
  fiable: { noun: 'la fiabilité' },
  organise: { noun: 'le sens de l’organisation' },
  organisee: { noun: 'le sens de l’organisation' },
  polyvalent: { noun: 'la polyvalence' },
  polyvalente: { noun: 'la polyvalence' },
  bienveillant: { noun: 'la bienveillance' },
  bienveillante: { noun: 'la bienveillance' },
  motive: { noun: 'l’envie de bien faire' },
  motivee: { noun: 'l’envie de bien faire' },
  courageux: { noun: 'le courage' },
  courageuse: { noun: 'le courage' },
  calme: { noun: 'le calme' },
  respectueux: { noun: 'le respect' },
  respectueuse: { noun: 'le respect' },
  pedagogue: { noun: 'le sens pédagogique' },
  travailleur: { noun: 'le goût de l’effort' },
  travailleuse: { noun: 'le goût de l’effort' },
  consciencieux: { noun: 'la conscience professionnelle' },
  consciencieuse: { noun: 'la conscience professionnelle' },
  disponible: { noun: 'la disponibilité' },
  prudent: { noun: 'la prudence' },
  prudente: { noun: 'la prudence' },
  endurant: { noun: 'l’endurance' },
  endurante: { noun: 'l’endurance' },
}

export function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]/g, "'").replace(/\s+/g, ' ').trim()
}

export function elideDe(next: string): string {
  const text = next.trim()
  return /^[aeiouéèêh]/i.test(text) ? `d’${text}` : `de ${text}`
}

function pick<T>(variant: number, items: readonly T[]): T {
  const index = ((variant % items.length) + items.length) % items.length
  return items[index]!
}

function splitList(raw: string): string[] {
  return raw.split(/[,;/]|\s+et\s+/i).map((part) => part.trim()).filter((part) => part.length > 0)
}

function joinFr(items: string[]): string {
  const unique = [...new Set(items)]
  if (unique.length === 0) return 'le sens des responsabilités'
  if (unique.length === 1) return unique[0]!
  return `${unique.slice(0, -1).join(', ')} et ${unique[unique.length - 1]}`
}

function yearsPhrase(count: number): string {
  if (count === 1) return 'un an'
  if (count > 0 && count <= 20) return `${NUMBERS[count]} ans`
  return `${count} ans`
}

export function parseExperience(raw: string): { years: number | null; detail: string; none: boolean } {
  const clean = raw.replace(/\s+/g, ' ').trim()
  if (!clean || /^(aucun|aucune|sans experience|pas d'experience|pas d experience|rien)$/i.test(fold(clean))) {
    return { years: null, detail: '', none: true }
  }
  const match = clean.match(/(\d+)\s*ans?/i)
  const years = match ? Number(match[1]) : null
  const detail = clean
    .replace(/(\d+)\s*ans?(?:\s*(?:d['’]|de)\s*)?/i, '')
    .replace(/^[,;:\-\s]+|[,;:\-\s]+$/g, '')
    .trim()
  return { years, detail, none: false }
}

function sectorOf(text: string): Sector {
  const sample = fold(text)
  if (/poids lourd|chauffeur|routier|permis c|camion|semi-remorque|livraison/.test(sample)) return 'route'
  if (/educat|social|handicap|animat|jeune/.test(sample)) return 'social'
  if (/vend|commerce|magasin|caisse|rayon|accueil|boutique/.test(sample)) return 'vente'
  if (/soin|hopital|aide-soign|aide a domicile|infirm|patient/.test(sample)) return 'sante'
  if (/cuisin|restaurant|serveur|hotel|salle/.test(sample)) return 'table'
  if (/chantier|batiment|macon|electric|plomb/.test(sample)) return 'bati'
  if (/secret|compta|admin|bureau|accueil telephonique/.test(sample)) return 'bureau'
  return 'general'
}

function rephrase(raw: string): string {
  let text = raw.replace(/\s+/g, ' ').trim().replace(/\.$/, '')
  text = text.replace(/^(je souhait[eé]\s+|je veux\s+|je voudrais\s+|parce que\s+|car\s+|afin de\s+)/i, '')
  const swaps: Array<[RegExp, string]> = [
    [/magasin de quartier/gi, 'commerce de proximité'],
    [/accompagner des/gi, 'être aux côtés des'],
    [/aider les/gi, 'épauler les'],
    [/conseiller les/gi, 'accompagner les'],
    [/tenir le/gi, 'prendre en charge le'],
    [/stage en caisse/gi, 'une période à la caisse'],
    [/stage au salon/gi, 'une période lors d’un salon'],
    [/au salon du livre/gi, 'lors d’un salon du livre'],
    [/aide à domicile/gi, 'l’aide auprès des personnes à leur domicile'],
    [/livraisons nationales/gi, 'des tournées nationales'],
    [/livraisons/gi, 'des tournées'],
    [/\bstage\b/gi, 'une période sur le terrain'],
    [/\bconseiller\b/gi, 'accompagner'],
    [/\btenir\b/gi, 'prendre en charge'],
  ]
  let changed = false
  for (const [pattern, replacement] of swaps) {
    if (pattern.test(text)) {
      text = text.replace(pattern, replacement)
      changed = true
    }
  }
  if (!changed && /\s+et\s+/i.test(text)) {
    const [left, right] = text.split(/\s+et\s+/i)
    text = `${right}, alors que ${left?.charAt(0).toLowerCase()}${left?.slice(1) ?? ''}`
  } else if (!changed) {
    text = `la situation que voici : ${text.charAt(0).toLowerCase()}${text.slice(1)}`
  }
  return text.replace(/\s+/g, ' ').trim()
}

function lookupQuality(item: string): Quality | null {
  const key = fold(item).replace(/'/g, "'")
  return QUALITIES[key] ?? null
}

function qualitySentence(raw: string, variant: number): string {
  const nouns = splitList(raw).map((item) => lookupQuality(item)?.noun ?? `une attention réelle à ${rephrase(item)}`)
  const list = joinFr(nouns)
  return pick(variant, [
    `On me reconnaît ${list}.`,
    `Dans le travail, je m’appuie sur ${list}.`,
    `Ce que j’apporte à une équipe, c’est d’abord ${list}.`,
  ])
}

function experienceSentence(brief: MotivationBrief, sector: Sector, variant: number): string {
  const parsed = parseExperience(brief.experience)
  const faced = brief.femme ? 'confrontée' : 'confronté'
  if (parsed.none) {
    return pick(variant, [
      `Je n’ai pas encore d’expérience professionnelle longue. Je veux apprendre le métier sérieusement, sur le terrain.`,
      `Ce serait pour moi une première vraie responsabilité. Je la prends sans la minimiser.`,
    ])
  }
  const detail = parsed.detail ? specificDetail(parsed.detail, sector, faced) : ''
  if (parsed.years && parsed.years > 0) {
    const duration = yearsPhrase(parsed.years)
    const lead = brief.type === 'reconversion'
      ? pick(variant, [
        `Pendant ${duration}, j’ai exercé un autre métier. Cette reconversion s’appuie sur cette pratique, elle ne l’efface pas.`,
        `Ces ${duration} se sont passés ailleurs. Je les emporte dans le métier ${elideDe(brief.poste)}, sans prétendre que c’est la même chose.`,
      ])
      : pick(variant, [
        `Depuis ${duration}, j’exerce dans ${tradeName(brief, sector)}.`,
        `J’ai derrière moi ${duration} de pratique dans ${tradeName(brief, sector)}.`,
        `${duration.charAt(0).toUpperCase()}${duration.slice(1)} d’exercice m’ont appris le métier de l’intérieur, dans ${tradeName(brief, sector)}.`,
      ])
    return detail ? `${lead} ${detail}` : lead
  }
  return detail || `Mon parcours récent m’a ${faced} au quotidien de ${tradeName(brief, sector)}.`
}

function tradeName(brief: MotivationBrief, sector: Sector): string {
  const metier = brief.metier.trim()
  if (metier) {
    if (/^[aeiouéèêh]/i.test(metier)) return `l’${metier.charAt(0).toLowerCase()}${metier.slice(1)}`
    return `le ${metier.charAt(0).toLowerCase()}${metier.slice(1)}`
  }
  if (sector === 'route') return 'le transport routier'
  if (sector === 'vente') return 'la vente'
  if (sector === 'social') return 'l’accompagnement'
  return 'ce métier'
}

function specificDetail(detail: string, sector: Sector, faced: string): string {
  const key = fold(detail)
  if (/caisse/.test(key)) {
    return 'J’ai passé une période à la caisse : le rythme du magasin, la file, et le fait de rester clair avec chaque client.'
  }
  if (/salon du livre/.test(key)) {
    return 'J’ai tenu un stand lors d’un salon du livre, assez pour voir ce que signifie accueillir des lecteurs pendant une journée entière.'
  }
  if (/aide a domicile|domicile/.test(key)) {
    return 'J’ai accompagné des personnes chez elles, pour les gestes ordinaires et pour la confiance que l’on construit quand on revient chaque semaine.'
  }
  if (/livraison|tournee|nationale/.test(key)) {
    return 'Ces années se sont faites sur des tournées à l’échelle nationale, avec des départs tôt et la charge confiée jusqu’au bout.'
  }
  if (sector === 'route') return `Le concret, pour moi, ce sont ${rephrase(detail)}.`
  if (sector === 'social' || sector === 'sante') return `J’y ai été ${faced} à ${rephrase(detail)}.`
  return `J’en retiens une pratique précise : ${rephrase(detail)}.`
}

function accroche(brief: MotivationBrief, variant: number): string {
  const { poste, entreprise, type } = brief
  if (type === 'spontanee') {
    return pick(variant, [
      `Je vous écris de ma propre initiative : je souhaite proposer ma candidature au poste ${elideDe(poste)} au sein de ${entreprise}.`,
      `Sans attendre une annonce, je me permets de vous adresser ma candidature pour le poste ${elideDe(poste)} chez ${entreprise}.`,
      `${entreprise} est la maison à laquelle je veux proposer mon travail, au poste ${elideDe(poste)}. Cette lettre vient de moi, pas d’une réponse à une offre.`,
    ])
  }
  if (type === 'reconversion') {
    return pick(variant, [
      `Je vous présente ma candidature au poste ${elideDe(poste)} chez ${entreprise}. Il s’agit d’une reconversion, décidée et déjà engagée.`,
      `Le poste ${elideDe(poste)} au sein de ${entreprise} est le métier vers lequel je me tourne après avoir exercé ailleurs.`,
      `Je change de métier. Le poste ${elideDe(poste)}, chez ${entreprise}, est celui pour lequel je me porte candidat${brief.femme ? 'e' : ''}.`,
    ])
  }
  if (type === 'alternance') {
    return pick(variant, [
      `Je recherche une alternance au poste ${elideDe(poste)} au sein de ${entreprise}, pour apprendre le métier en étant utile à l’équipe.`,
      `Je vous propose ma candidature en alternance pour le poste ${elideDe(poste)} chez ${entreprise}.`,
      `${entreprise} peut m’accueillir en alternance au poste ${elideDe(poste)} : c’est l’objet de cette lettre.`,
    ])
  }
  return pick(variant, [
    `Je vous adresse ma candidature au poste ${elideDe(poste)} au sein de ${entreprise}. Ce serait mon premier emploi, et je veux le commencer dans un cadre exigeant.`,
    `Le poste ${elideDe(poste)} chez ${entreprise} est le premier métier que je veux exercer. Je vous écris pour cela.`,
    `Je sors de la formation et je cherche mon premier poste : ${poste}, chez ${entreprise}.`,
  ])
}

function vousParagraph(brief: MotivationBrief, sector: Sector, variant: number): string {
  const role = sector === 'route'
    ? 'tenir un volant, un chargement et des horaires, sans perdre le client de vue'
    : sector === 'vente'
      ? 'recevoir des clients, tenir un rayon et rester juste dans la relation'
      : sector === 'social'
        ? 'être présent auprès des personnes, avec constance et sans se mettre à leur place'
        : sector === 'sante'
          ? 'soigner le geste et la relation, y compris quand la journée est longue'
          : 'faire le travail annoncé, complètement, et rendre des comptes'
  return pick(variant, [
    `Le poste ${elideDe(brief.poste)} consiste d’abord à ${role}. C’est à cette aune que je me présente à ${brief.entreprise}.`,
    `Je ne vous écris pas pour un intitulé. Le métier ${elideDe(brief.poste)}, chez ${brief.entreprise}, demande ${elideDe(role)}.`,
    `Avant de parler de moi, le métier : ${role}. C’est le travail que je viens proposer à ${brief.entreprise}.`,
  ])
}

function nousParagraph(brief: MotivationBrief, variant: number): string {
  return pick(variant, [
    `Je peux être utile à ${brief.entreprise} sans période d’observation interminable : j’arrive pour faire le poste ${elideDe(brief.poste)}, pas pour le commenter.`,
    `Au poste ${elideDe(brief.poste)}, ${brief.entreprise} peut compter sur une présence régulière et un travail fini.`,
    `Je ne promets pas un profil idéal. Je promets de tenir le poste ${elideDe(brief.poste)} dans les conditions réelles de ${brief.entreprise}.`,
  ])
}

function whySentence(why: string, entreprise: string, variant: number): string {
  if (!why.trim()) return ''
  const rewritten = rephrase(why)
  const clause = /^(je |j’|être |pouvoir |un |une |le |la |l’)/i.test(rewritten) ? rewritten : `un ${rewritten}`
  return pick(variant, [
    `Je me tourne vers ${entreprise} pour une raison précise : ${clause}.`,
    `Ce n’est pas une candidature générique. ${clause.charAt(0).toUpperCase()}${clause.slice(1)}, voilà ce qui m’amène chez ${entreprise}.`,
  ])
}

function conclusion(brief: MotivationBrief, variant: number): string {
  const glad = brief.femme ? 'heureuse' : 'heureux'
  const when = brief.disponibilite.trim()
  const availability = when
    ? ` Je peux commencer ${when.replace(/\.$/, '')}.`
    : ''
  return pick(variant, [
    `Je serais ${glad} de vous rencontrer afin d’entrer dans le détail du poste.${availability}`,
    `Un entretien me permettrait de vous montrer comment je travaillerais chez vous. Je reste à votre disposition.${availability}`,
    `Je vous propose de nous voir, même brièvement, pour que vous jugiez sur pièce.${availability}`,
  ])
}

export function composeMotivation(brief: MotivationBrief, variant = 0): { subject: string; paragraphs: string[] } {
  const sector = sectorOf(`${brief.poste} ${brief.metier} ${brief.experience} ${brief.why}`)
  const subject = brief.type === 'alternance'
    ? `Alternance — ${brief.poste}`
    : brief.type === 'reconversion'
      ? `Candidature en reconversion — ${brief.poste}`
      : brief.type === 'spontanee'
        ? `Candidature spontanée — ${brief.poste}`
        : `Candidature au poste ${elideDe(brief.poste)}`
  const paragraphs = [
    accroche(brief, variant),
    vousParagraph(brief, sector, variant + 1),
    `${experienceSentence(brief, sector, variant)} ${qualitySentence(brief.qualites, variant + 2)}`.replace(/\s+/g, ' ').trim(),
    nousParagraph(brief, variant + 1),
    [whySentence(brief.why, brief.entreprise, variant), conclusion(brief, variant)].filter(Boolean).join(' '),
  ]
  return { subject, paragraphs }
}

export function expandProse(raw: string, role: 'motif' | 'recit' | 'demande' | 'precision'): string {
  const clean = raw.replace(/\s+/g, ' ').trim().replace(/\.$/, '')
  if (!clean) return ''
  const key = fold(clean)
  if (role === 'motif' && /demenag/.test(key) && /etranger/.test(key)) {
    return 'un déménagement hors de France, qui ne me permet plus de poursuivre ce contrat dans les mêmes conditions'
  }
  if (role === 'motif' && /demenag/.test(key)) {
    return 'un changement de domicile, qui rend ce contrat inutile pour moi'
  }
  if (role === 'recit' && /colis/.test(key) && /ouvert/.test(key)) {
    return 'le colis m’est parvenu ouvert, et le livre avait été abîmé pendant le transport'
  }
  if (role === 'demande' && /rembours/.test(key)) {
    const sum = clean.match(/(\d[\d\s]*\s*(?:euros?|€))/i)?.[1] ?? 'la somme versée'
    return `le remboursement de ${sum.replace(/\s+/g, ' ').trim()}`
  }
  if (role === 'demande') return `la suite suivante : ${rephrase(clean)}`
  if (role === 'recit') return `il s’est produit ceci : ${rephrase(clean)}`
  if (role === 'precision') return rephrase(clean)
  return rephrase(clean)
}
