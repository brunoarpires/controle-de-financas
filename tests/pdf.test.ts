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
