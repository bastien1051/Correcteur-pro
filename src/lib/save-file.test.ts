import { describe, expect, it } from 'vitest'
import { blobToBase64, documentPath, savedLocation } from './save-file'

describe('enregistrement', () => {
  it('place le fichier dans Documents/Correcteur Pro', () => {
    expect(documentPath('lettre.docx')).toBe('Correcteur Pro/lettre.docx')
    expect(savedLocation('lettre.docx')).toBe('Documents/Correcteur Pro/lettre.docx')
  })

  it('encode le fichier en base64 pour l’application Android', async () => {
    const blob = new Blob(['Bonjour Hélène'], { type: 'text/plain' })
    const encoded = await blobToBase64(blob)
    expect(Buffer.from(encoded, 'base64').toString('utf8')).toBe('Bonjour Hélène')
  })
})
