import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  ajustarNatureza, ehComprovante, ehTransferenciaRecebida, ehViaEstabelecimento,
  interpretarComprovante, montarDescricaoComprovante,
} from '../src/comprovante.ts'
import { interpretarLeitura } from '../src/nota.ts'
import { cieloCredito, cieloViaEstabelecimento, stoneViaEstabelecimento } from './fixtures-maquininhas.ts'
import { bradescoTed, itauTedRecebida, bradescoTedRecebida, casosBancos } from './fixtures-carteira-bancos.ts'
import { stoneLimpo } from './fixtures.ts'

const opts = { hoje: new Date(2026, 10, 28, 12, 0, 0) }

describe('TED / transferência recebida', () => {
  it('não trata TED enviada como recebida', () => {
    assert.equal(ehTransferenciaRecebida(bradescoTed), false)
    const c = interpretarComprovante(bradescoTed, opts)
    assert.equal(c.natureza, 'despesa')
    assert.equal(c.tipo, 'transferencia')
  })

  for (const caso of [itauTedRecebida, bradescoTedRecebida].map((texto) => casosBancos.find((x) => x.texto === texto)!)) {
    it(`${caso.banco}: transferência recebida vira receita`, () => {
      assert.equal(ehComprovante(caso.texto), true)
      assert.equal(ehTransferenciaRecebida(caso.texto), true)
      const c = interpretarComprovante(caso.texto, opts)
      const l = interpretarLeitura(caso.texto, opts)
      assert.equal(c.tipo, 'transferencia')
      assert.equal(c.natureza, 'receita')
      assert.equal(c.valor, caso.valor)
      assert.equal(c.data, caso.data)
      assert.equal(c.hora, caso.hora)
      assert.match(c.favorecido ?? '', caso.favorecido)
      assert.match(c.descricao, /transfer[eê]ncia recebida/i)
      assert.ok(l.comprovante)
      assert.equal(l.comprovante!.natureza, 'receita')
      assert.equal(l.itens.length, 0)
    })
  }
})

describe('via do estabelecimento (venda na maquininha → receita)', () => {
  it('Cielo via estabelecimento é receita e não usa AUT/DOC como valor', () => {
    assert.equal(ehViaEstabelecimento(cieloViaEstabelecimento), true)
    assert.equal(ehComprovante(cieloViaEstabelecimento), true)
    const c = interpretarComprovante(cieloViaEstabelecimento, opts)
    assert.equal(c.natureza, 'receita')
    assert.equal(c.tipo, 'credito')
    assert.equal(c.valor, 87.5)
    assert.equal(c.data, '2026-11-28')
    assert.equal(c.hora, '14:32')
    assert.notEqual(c.valor, 654321)
    assert.match(c.favorecido ?? '', /padaria exemplo/i)
    assert.match(c.descricao, /venda no cr[eé]dito.*padaria exemplo/i)
  })

  it('Stone via estabelecimento é receita', () => {
    assert.equal(ehViaEstabelecimento(stoneViaEstabelecimento), true)
    const c = interpretarComprovante(stoneViaEstabelecimento, opts)
    assert.equal(c.natureza, 'receita')
    assert.equal(c.valor, 19.63)
    assert.equal(c.data, '2026-11-07')
    assert.match(c.descricao, /venda no cr[eé]dito/i)
  })

  it('via do cliente continua despesa', () => {
    assert.equal(ehViaEstabelecimento(cieloCredito), false)
    assert.equal(interpretarComprovante(cieloCredito, opts).natureza, 'despesa')
    assert.equal(interpretarComprovante(stoneLimpo, opts).natureza, 'despesa')
    assert.match(interpretarComprovante(stoneLimpo, opts).descricao, /compra no cr[eé]dito/i)
  })
})

describe('contexto Receita não vira despesa', () => {
  it('Pix recebido continua receita (sem contexto e com contexto)', () => {
    const pix = casosBancos.find((c) => c.banco === 'Nubank' && c.tipoDoc === 'pix_recebido')!
    assert.equal(interpretarComprovante(pix.texto, opts).natureza, 'receita')
    assert.equal(interpretarComprovante(pix.texto, { ...opts, natureza: 'receita' }).natureza, 'receita')
    assert.match(interpretarComprovante(pix.texto, opts).descricao, /pix recebido/i)
  })

  it('via do cliente lida no contexto de receita fica receita (não vira despesa)', () => {
    const c = interpretarComprovante(cieloCredito, { ...opts, natureza: 'receita' })
    assert.equal(c.natureza, 'receita')
    assert.equal(c.valor, 87.5)
    assert.match(c.descricao, /venda no cr[eé]dito/i)
    const l = interpretarLeitura(cieloCredito, { natureza: 'receita', ...opts })
    assert.equal(l.comprovante?.natureza, 'receita')
  })

  it('ajustarNatureza troca o rótulo na revisão, sem reler o texto', () => {
    const d = interpretarComprovante(cieloCredito, opts)
    assert.equal(d.natureza, 'despesa')
    const r = ajustarNatureza(d, 'receita')
    assert.equal(r.natureza, 'receita')
    assert.match(r.descricao, /venda no cr[eé]dito/i)
    const deNovo = ajustarNatureza(r, 'despesa')
    assert.equal(deNovo.natureza, 'despesa')
    assert.match(deNovo.descricao, /compra no cr[eé]dito/i)
  })

  it('montarDescricaoComprovante usa pagador/estabelecimento na descrição da receita', () => {
    assert.match(montarDescricaoComprovante('pix', 'receita', 'Ana Exemplo'), /PIX recebido - Ana Exemplo/)
    assert.match(montarDescricaoComprovante('transferencia', 'receita', 'Pedro Exemplo'), /Transferência recebida - Pedro Exemplo/)
    assert.match(montarDescricaoComprovante('credito', 'receita', 'Padaria Exemplo', undefined, 3), /Venda no crédito \(3x\) - Padaria Exemplo/)
  })
})
