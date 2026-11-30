import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { caminhoRota, tipoImportarNota } from '../src/rota.ts'

describe('rota do leitor de comprovante', () => {
  it('caminhoRota ignora a query string', () => {
    assert.equal(caminhoRota('/importar/nota?tipo=receita'), '/importar/nota')
    assert.equal(caminhoRota('#/importar/nota?tipo=despesa'), '/importar/nota')
    assert.equal(caminhoRota('/importar/nota/receita'), '/importar/nota/receita')
  })

  it('tipoImportarNota lê ?tipo= e o sufixo da rota', () => {
    assert.equal(tipoImportarNota('/importar/nota?tipo=receita'), 'receita')
    assert.equal(tipoImportarNota('#/importar/nota?tipo=despesa'), 'despesa')
    assert.equal(tipoImportarNota('/importar/nota/receita'), 'receita')
    assert.equal(tipoImportarNota('/importar/nota'), undefined)
    assert.equal(tipoImportarNota('/importar'), undefined)
  })
})
