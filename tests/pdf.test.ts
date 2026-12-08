import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ehPDF } from '../src/pdf'

test('ehPDF detecta arquivo PDF corretamente', () => {
  const pdfBlob = new Blob(['fake pdf'], { type: 'application/pdf' })
  const imageBlob = new Blob(['fake image'], { type: 'image/jpeg' })
  
  assert.equal(ehPDF(pdfBlob), true, 'Deve detectar PDF')
  assert.equal(ehPDF(imageBlob), false, 'Não deve detectar imagem como PDF')
})

test('ehPDF aceita File com tipo PDF', () => {
  const pdfFile = new File(['fake pdf'], 'comprovante.pdf', { type: 'application/pdf' })
  const imageFile = new File(['fake image'], 'foto.jpg', { type: 'image/jpeg' })
  
  assert.equal(ehPDF(pdfFile), true, 'Deve detectar File PDF')
  assert.equal(ehPDF(imageFile), false, 'Não deve detectar File de imagem como PDF')
})

import { detectarPDF, montarLinhasPDF, normalizarArquivo } from '../src/pdf'

test('detectarPDF reconhece PDF sem tipo (WhatsApp/Drive) pela assinatura e pela extensão', async () => {
  assert.equal(await detectarPDF(new Blob(['%PDF-1.7\n...'])), true)
  assert.equal(await detectarPDF(new File(['qualquer'], 'comprovante.PDF', { type: '' })), true)
  assert.equal(await detectarPDF(new Blob(['%PDF-1.7'], { type: 'application/octet-stream' })), true)
  assert.equal(await detectarPDF(new Blob(['\xff\xd8\xff'], { type: 'image/jpeg' })), false)
  assert.equal(await detectarPDF(new Blob(['texto'])), false)
  const n = await normalizarArquivo(new File(['%PDF-1.4'], 'arquivo', { type: '' }))
  assert.equal(n.type, 'application/pdf')
})

test('montarLinhasPDF remonta as linhas na ordem (antes virava uma linha só)', () => {
  const it = (str: string, x: number, y: number) => ({ str, transform: [10, 0, 0, 10, x, y], width: str.length * 5 })
  const txt = montarLinhasPDF([it('R$ 50,00', 300, 700), it('Valor', 40, 700), it('Comprovante de Pix', 40, 740), it('06/11/2026 10:30', 40, 650)])
  assert.equal(txt, 'Comprovante de Pix\nValor R$ 50,00\n06/11/2026 10:30')
})
