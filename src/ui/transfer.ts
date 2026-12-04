import { pdfFromText } from '../lib/export-pdf'
import { transferFile, type TransferMode } from '../lib/save-file'
import { copyText, toast } from './toast'

export type FileFormat = 'docx' | 'pdf' | 'txt'

async function buildFile(text: string, format: FileFormat, baseName: string): Promise<{ blob: Blob; filename: string }> {
  if (format === 'txt') {
    return {
      blob: new Blob([`\uFEFF${text}`], { type: 'text/plain;charset=utf-8' }),
      filename: `${baseName}.txt`,
    }
  }
  if (format === 'pdf') {
    return { blob: pdfFromText(text), filename: `${baseName}.pdf` }
  }
  const { docxFromText } = await import('../lib/export-docx')
  return { blob: await docxFromText(text), filename: `${baseName}.docx` }
}

export function mountTransfer(
  host: HTMLElement,
  options: { baseName: () => string; getText: () => Promise<string | null> },
): void {
  host.classList.add('transfer')
  host.innerHTML = `
    <label class="format-label">Format
      <select class="format" aria-label="Format du fichier">
        <option value="docx">Word (.docx)</option>
        <option value="pdf">PDF</option>
        <option value="txt">Texte (.txt)</option>
      </select>
    </label>
    <button type="button" class="btn primary" data-act="save">Télécharger</button>
    <button type="button" class="btn" data-act="share">Partager</button>
  `
  const format = host.querySelector<HTMLSelectElement>('.format')!
  host.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-act]')
    if (!button) return
    void run(button.dataset.act === 'share' ? 'share' : 'save')
  })

  async function run(mode: TransferMode) {
    const text = (await options.getText())?.trim() ?? ''
    if (!text) {
      toast('Il n’y a rien à enregistrer pour le moment.')
      return
    }
    const chosen = format.value as FileFormat
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('button')]
    buttons.forEach((button) => { button.disabled = true })
    try {
      const file = await buildFile(text, chosen, options.baseName())
      const message = await transferFile(file.blob, file.filename, mode, text)
      if (message) toast(message, 6500)
      else {
        const copied = await copyText(text)
        toast(copied ? 'Partage impossible ici. Le texte a été copié.' : 'Le partage et la copie ont échoué.')
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        toast('Opération annulée.')
      } else {
        const copied = await copyText(text)
        toast(copied
          ? 'L’enregistrement a échoué. Le texte a été copié.'
          : 'L’enregistrement a échoué.')
      }
    } finally {
      buttons.forEach((button) => { button.disabled = false })
    }
  }
}
