import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'

const base = process.env.APP_URL || 'http://127.0.0.1:4179/'
const out = '/opt/cursor/artifacts'
await mkdir(out, { recursive: true })

const browser = await chromium.launch({
  executablePath: '/usr/local/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu'],
})

const desktop = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1280, height: 900 }, acceptDownloads: true })
const page = await desktop.newPage()
page.setDefaultTimeout(30000)
await page.goto(base, { waitUntil: 'networkidle' })
await page.locator('#correct-input').fill('Le texte corrigé est prêt à être enregistré.')
await page.locator('#correct-transfer .format').selectOption('txt')
const [txt] = await Promise.all([
  page.waitForEvent('download'),
  page.locator('#correct-transfer [data-act="save"]').click(),
])
const txtPath = `${out}/texte-corrige.txt`
await txt.saveAs(txtPath)
const saved = await txt.createReadStream()
const chunks = []
for await (const chunk of saved) chunks.push(chunk)
const body = Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '')
if (!body.includes('texte corrigé')) throw new Error(`txt inattendu: ${body}`)
if (txt.suggestedFilename() !== 'texte-corrige.txt') throw new Error(txt.suggestedFilename())
console.log('navigateur txt', txt.suggestedFilename())

await page.locator('#correct-transfer .format').selectOption('pdf')
const [pdf] = await Promise.all([
  page.waitForEvent('download'),
  page.locator('#correct-transfer [data-act="save"]').click(),
])
const pdfPath = `${out}/texte-corrige.pdf`
await pdf.saveAs(pdfPath)
const pdfBuf = Buffer.from(await (await import('node:fs/promises')).readFile(pdfPath))
if (!pdfBuf.subarray(0, 5).toString().startsWith('%PDF')) throw new Error('pdf invalide')
console.log('navigateur pdf', pdf.suggestedFilename(), pdfBuf.length)

await page.locator('#correct-transfer .format').selectOption('docx')
const [docx] = await Promise.all([
  page.waitForEvent('download'),
  page.locator('#correct-transfer [data-act="save"]').click(),
])
console.log('navigateur docx', docx.suggestedFilename())
await page.screenshot({ path: `${out}/11-telecharger-corriger.png` })

await page.locator('[data-tab="courriers"]').click()
const fill = async (name, value) => {
  const field = page.locator(`[name="${name}"]`)
  const tag = await field.evaluate((node) => node.tagName)
  if (tag === 'SELECT') await field.selectOption(value)
  else await field.fill(value)
}
await fill('prenom', 'Marc')
await fill('nom', 'Leclerc')
await fill('adresse', '1 rue du Port')
await fill('codePostal', '69007')
await fill('ville', 'Lyon')
await fill('destinataire', 'Transports Martin')
await fill('destAdresse', '12 avenue du Rhône')
await fill('destCp', '69003')
await fill('destVille', 'Lyon')
await fill('poste', 'chauffeur poids lourd')
await fill('entreprise', 'Transports Martin')
await fill('metier', 'transport routier')
await fill('experience', '10 ans, livraisons nationales')
await fill('qualites', 'rigoureux, ponctuel')
await fill('typeLettre', 'spontanee')
const preview = await page.locator('.sheet').innerText()
if (!preview.includes('dix ans') || preview.includes('rigoureux, ponctuel')) {
  throw new Error(`aperçu inattendu: ${preview.slice(0, 400)}`)
}
await page.screenshot({ path: `${out}/12-lettre-chauffeur.png` })
await page.locator('#prepare-letter').click()
await page.waitForFunction(() => /rédigée/i.test(document.querySelector('#letter-status')?.textContent || ''))
const letter = await page.locator('#letter-text').inputValue()
if (!letter.includes('dix ans') || letter.includes('rigoureux, ponctuel')) throw new Error('éditeur inattendu')
await page.locator('#letter-transfer .format').selectOption('docx')
const [letterDoc] = await Promise.all([
  page.waitForEvent('download'),
  page.locator('#letter-transfer [data-act="save"]').click(),
])
console.log('courrier', letterDoc.suggestedFilename())
await page.screenshot({ path: `${out}/13-lettre-editeur.png` })
await desktop.close()

const android = await browser.newContext({ locale: 'fr-FR', viewport: { width: 390, height: 844 }, acceptDownloads: true })
const apk = await android.newPage()
await apk.addInitScript(() => {
  window.__nativeCalls = []
  window.CapacitorCustomPlatform = { name: 'android' }
  window.Capacitor = {
    PluginHeaders: [
      { name: 'Filesystem', methods: [
        { name: 'requestPermissions', rtype: 'promise' },
        { name: 'writeFile', rtype: 'promise' },
        { name: 'getUri', rtype: 'promise' },
      ] },
      { name: 'Share', methods: [{ name: 'share', rtype: 'promise' }] },
    ],
    nativePromise: async (plugin, method, options) => {
      window.__nativeCalls.push({
        plugin,
        method,
        path: options?.path,
        directory: options?.directory,
        hasData: Boolean(options?.data),
        files: options?.files,
      })
      if (method === 'requestPermissions') return { publicStorage: 'granted' }
      return { uri: `file:///storage/emulated/0/Documents/${options?.path || ''}` }
    },
  }
})
await apk.goto(base, { waitUntil: 'networkidle' })
await apk.locator('#correct-input').fill('Enregistrement dans l’application Android.')
await apk.locator('#correct-transfer .format').selectOption('txt')
await apk.locator('#correct-transfer [data-act="save"]').click()
await apk.waitForFunction(() => (window.__nativeCalls || []).some((call) => call.method === 'writeFile'))
const calls = await apk.evaluate(() => window.__nativeCalls)
const write = calls.find((call) => call.method === 'writeFile')
if (write.directory !== 'DOCUMENTS' || !String(write.path).startsWith('Correcteur Pro/')) {
  throw new Error(`écriture Android inattendue ${JSON.stringify(write)}`)
}
const toast = await apk.locator('#toast').innerText()
if (!toast.includes('Documents/Correcteur Pro/')) throw new Error(`toast: ${toast}`)
console.log('apk', JSON.stringify(write), toast)
await apk.screenshot({ path: `${out}/14-apk-telechargement.png` })
await apk.locator('#correct-transfer [data-act="share"]').click()
await apk.waitForFunction(() => (window.__nativeCalls || []).some((call) => call.method === 'share'))
console.log('apk partage ok')
await browser.close()
console.log('parcours téléchargement terminé')
