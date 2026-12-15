import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { chaveValida, corrigirDataPelaChave, interpretarTextoOCR } from '../src/nota'

// Chave fictícia com dígito verificador válido (AAMM = 2612 → dezembro/2026)
function chaveFicticia(aamm: string) {
  const base = '35' + aamm + '12345678000195' + '65001' + '000123456' + '1' + '00012345'
  let s = 0, p = 2
  for (let i = 42; i >= 0; i--) { s += +base[i] * p; p = p === 9 ? 2 : p + 1 }
  const dv = s % 11 < 2 ? 0 : 11 - (s % 11)
  return base + dv
}

describe('data da nota conferida com a chave de acesso', () => {
  const chave = chaveFicticia('2612')
  it('chave de teste é válida', () => assert.equal(chaveValida(chave), true))

  it('ano lido errado pelo OCR (2028) volta para o ano da chave (2026)', () => {
    assert.equal(corrigirDataPelaChave('2028-12-15', chave), '2026-12-15')
  })
  it('ano 2020 lido errado também é corrigido', () => {
    assert.equal(corrigirDataPelaChave('2020-12-15', chave), '2026-12-15')
  })
  it('mês diferente do da chave é corrigido, mantendo o dia', () => {
    assert.equal(corrigirDataPelaChave('2026-11-15', chave), '2026-12-15')
  })
  it('data que bate com a chave não muda', () => {
    assert.equal(corrigirDataPelaChave('2026-12-15', chave), '2026-12-15')
  })
  it('sem chave válida ou sem data, não mexe', () => {
    assert.equal(corrigirDataPelaChave('2028-12-15', undefined), '2028-12-15')
    assert.equal(corrigirDataPelaChave('2028-12-15', chave.slice(0, 43) + ((+chave[43] + 1) % 10)), '2028-12-15')
    assert.equal(corrigirDataPelaChave(undefined, chave), undefined)
  })
  it('dia impossível no mês da chave é limitado ao último dia', () => {
    assert.equal(corrigirDataPelaChave('2028-12-31', chaveFicticia('2602')), '2026-02-28')
  })
  it('OCR com ano 2028 numa linha de emissão é lido como 2028 e corrigido pela chave', () => {
    const t = interpretarTextoOCR('MERCADO EXEMPLO LTDA\nCNPJ: 12.345.678/0001-95\nValor a pagar R$: 40,07\nEmissão: 15/12/2028 19:08:00')
    assert.equal(t.data, '2028-12-15')
    assert.equal(corrigirDataPelaChave(t.data, chave), '2026-12-15')
  })
})
