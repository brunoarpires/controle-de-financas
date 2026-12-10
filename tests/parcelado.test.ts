import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { ehComprovante, interpretarComprovante, extrairParcelamento, extrairParcelas, ajustarNatureza } from '../src/comprovante.ts'
import { interpretarLeitura } from '../src/nota.ts'
import { escolherContaPorPagamento } from '../src/contaPagamento.ts'
import { parcelamentoLido, dicaParcelas, gerarParcelas } from '../src/parcelasNota.ts'
import type { Conta } from '../src/db.ts'
import * as fx from './fixtures-parcelado.ts'

const contas: Conta[] = [
  { id: '1', nome: 'Conta corrente', tipo: 'conta', icone: '🏦' },
  { id: '2', nome: 'Cartão de crédito', tipo: 'cartao', icone: '💳' },
  { id: '4', nome: 'Pix', tipo: 'pix', icone: '💠' },
]

describe('comprovante Ton parcelado (3X sem juros)', () => {
  it('lê o total, as parcelas, o estabelecimento, a data/hora com "•" e o cartão', () => {
    assert.equal(ehComprovante(fx.tonParcelado), true)
    const c = interpretarComprovante(fx.tonParcelado)
    assert.equal(c.tipo, 'credito')
    assert.equal(c.pagamento, 'credito')
    assert.equal(c.natureza, 'despesa')
    assert.equal(c.valor, 788.53) // total, não a parcela de 262,84
    assert.equal(c.parcelas, 3)
    assert.equal(c.data, '2026-12-09')
    assert.equal(c.hora, '10:53')
    assert.equal(c.favorecido, 'Clinica Exemplo') // não "Compra 09/12/2026 • 10:53"
    assert.equal(c.instituicao, 'Ton')
    assert.equal(c.bandeira, 'Mastercard')
    assert.equal(c.finalCartao, '1234')
    assert.equal(c.idTransacao, '112233')
    assert.match(c.descricao, /Compra no crédito \(3x\) - Clinica Exemplo/)
  })

  it('o total do lançamento é o da compra (via interpretarLeitura) e escolhe a conta do cartão', () => {
    const l = interpretarLeitura(fx.tonParcelado)
    assert.equal(l.total, 788.53)
    assert.equal(l.itens.length, 0)
    assert.equal(l.comprovante?.parcelas, 3)
    const conta = escolherContaPorPagamento(contas, l.comprovante!.pagamento, undefined, l.comprovante!.tipo)
    assert.equal(conta?.id, '2')
  })

  it('OCR ruidoso: "3 X", ponto decimal, sem moldura', () => {
    const c = interpretarComprovante(fx.tonParceladoRuidoso)
    assert.equal(c.valor, 788.53)
    assert.equal(c.parcelas, 3)
    assert.equal(c.hora, '10:53')
    assert.equal(c.favorecido, 'Clinica Exemplo')
  })

  it('valor da parcela na linha de baixo', () => {
    const c = interpretarComprovante(fx.tonParceladoValorAbaixo)
    assert.equal(c.valor, 788.53)
    assert.equal(c.parcelas, 3)
  })

  it('a soma das parcelas bate com o total (tolerância de centavos)', () => {
    const p = extrairParcelamento(fx.tonParcelado)!
    assert.equal(p.parcelas, 3)
    assert.equal(p.valorParcela, 262.84)
    assert.ok(Math.abs(3 * p.valorParcela! - 788.53) <= 0.03)
  })
})

describe('total x parcela', () => {
  it('só a quantidade e o valor da parcela: total = n × parcela', () => {
    const c = interpretarComprovante(fx.apenasParcela)
    assert.equal(c.parcelas, 3)
    assert.equal(c.valor, 300)
  })

  it('parcela impressa antes do total', () => {
    const c = interpretarComprovante(fx.parcelaAntesDoTotal)
    assert.equal(c.parcelas, 4)
    assert.equal(c.valor, 250)
  })

  it('só total e quantidade, sem valor da parcela', () => {
    const c = interpretarComprovante(fx.totalEQuantidade)
    assert.equal(c.parcelas, 3)
    assert.equal(c.valor, 90)
  })

  it('parcelado com juros: o valor passa a ser n × parcela (o que cai na fatura)', () => {
    const c = interpretarComprovante(fx.parceladoComJuros)
    assert.equal(c.parcelas, 6)
    assert.equal(c.valor, 1080)
  })
})

describe('outras maquininhas e carteiras parceladas', () => {
  for (const caso of fx.outrasMaquinas) {
    it(`${caso.maquina}: ${caso.parcelas}x, total ${caso.valor}`, () => {
      const c = interpretarComprovante(caso.texto)
      assert.equal(c.tipo, 'credito')
      assert.equal(c.parcelas, caso.parcelas)
      assert.equal(c.valor, caso.valor)
      assert.match(c.descricao, new RegExp(`\\(${caso.parcelas}x\\)`))
      assert.equal(interpretarLeitura(caso.texto).total, caso.valor)
    })
  }
})

describe('variações de texto da quantidade de parcelas', () => {
  const casos: [string, number | undefined][] = [
    ['3X', undefined], // sozinho, sem contexto: não é parcelamento
    ['CREDITO 3X', 3],
    ['CREDITO 3x', 3],
    ['CREDITO 3 X', 3],
    ['CREDITO 03X', 3],
    ['PARCELADO 3X', 3],
    ['CREDITO PARC 3X', 3],
    ['CREDITO PARC. 3X', 3],
    ['PARC. LOJA 3X', 3],
    ['PARCELADO LOJA 3X', 3],
    ['PARCELADO EMISSOR 3X', 3],
    ['PARCELADO EM 3', 3],
    ['PARC: 3X', 3],
    ['PARCELAS: 03', 3],
    ['QTD PARCELAS 3', 3],
    ['3 PARCELAS', 3],
    ['em 12 parcelas', 12],
    ['3X SEM JUROS DE R$ 10,00', 3],
    ['3X COM JUROS DE R$ 10,00', 3],
    ['3×  SEM JUROS', 3],
    ['3x de R$ 50,00', 3],
    ['CREDITO 1X', undefined],
    ['PARCELADO 1X', undefined],
    ['CREDITO A VISTA', undefined],
    ['CRÉDITO À VISTA 1X', undefined],
    ['CREDITO PARCELADO 30X', undefined], // além do limite razoável
    ['PARCELA 262,84', undefined],
    ['PARCELA 01/03', undefined],
    ['3x PASTEL', undefined], // quantidade de item
    ['2x COCA COLA 2L  R$ 14,00', undefined],
  ]
  for (const [txt, esperado] of casos) {
    it(`${JSON.stringify(txt)} → ${esperado ?? 'sem parcelas'}`, () => {
      assert.equal(extrairParcelas(txt), esperado)
    })
  }
})

describe('sem falso positivo de parcelamento', () => {
  it('crédito à vista (1X / à vista) não parcela e mantém o total', () => {
    for (const t of [fx.creditoAVistaTon, fx.creditoUmaVezComValor]) {
      const c = interpretarComprovante(t)
      assert.equal(c.parcelas, undefined)
      assert.ok(c.valor === 788.53 || c.valor === 120)
      assert.doesNotMatch(c.descricao, /\dx\)/)
    }
  })

  it('débito não parcela', () => {
    const c = interpretarComprovante(fx.debitoTon)
    assert.equal(c.tipo, 'debito')
    assert.equal(c.parcelas, undefined)
    assert.equal(c.valor, 55)
  })

  it('NFC-e com itens "3x" continua sendo nota (não comprovante) e não vira parcelamento', () => {
    assert.equal(ehComprovante(fx.nfceComItensEm3x), false)
    const l = interpretarLeitura(fx.nfceComItensEm3x)
    assert.equal(l.comprovante, undefined)
  })

  it('cupom à vista com item "3x PASTEL" não parcela', () => {
    const c = interpretarComprovante(fx.comprovanteComQuantidade)
    assert.equal(c.parcelas, undefined)
    assert.equal(c.valor, 18)
  })

  it('Pix e boleto nunca ganham parcelas', () => {
    const c = interpretarComprovante(`Comprovante do Pix\nPix realizado\nValor R$ 90,00\nPara\nMaria Exemplo\n3x sem juros de R$ 30,00`)
    assert.equal(c.tipo, 'pix')
    assert.equal(c.parcelas, undefined)
  })
})

describe('revisão e salvamento da compra parcelada', () => {
  it('abre a tela já com "Parcelado" marcado e o número de parcelas lido', () => {
    const c = interpretarComprovante(fx.tonParcelado)
    assert.deepEqual(parcelamentoLido(c, 'despesa'), { parcelado: true, nParcelas: '3' })
  })

  it('sem parcelas, débito, à vista ou receita: não marca parcelado', () => {
    const vazio = { parcelado: false, nParcelas: '2' }
    assert.deepEqual(parcelamentoLido(interpretarComprovante(fx.creditoAVistaTon), 'despesa'), vazio)
    assert.deepEqual(parcelamentoLido(interpretarComprovante(fx.debitoTon), 'despesa'), vazio)
    assert.deepEqual(parcelamentoLido(undefined, 'despesa'), vazio)
    const c = interpretarComprovante(fx.tonParcelado)
    assert.deepEqual(parcelamentoLido(ajustarNatureza(c, 'receita'), 'receita'), vazio)
  })

  it('mostra "3× de R$ 262,84 (a última, R$ 262,85)" e divide os centavos na última parcela', () => {
    assert.equal(dicaParcelas(788.53, 3), '3× de R$ 262,84 (a última, R$ 262,85)')
    assert.equal(dicaParcelas(300, 3), '3× de R$ 100,00')
  })

  it('gera uma parcela por mês a partir da data da compra e soma o total', () => {
    const ps = gerarParcelas(788.53, 3, '2026-12-09')
    assert.deepEqual(ps.map((p) => p.data), ['2026-12-09', '2027-01-09', '2027-02-09'])
    assert.deepEqual(ps.map((p) => p.numero), [1, 2, 3])
    assert.equal(Math.round(ps.reduce((s, p) => s + p.valor, 0) * 100), 78853)
  })

  it('o usuário pode mudar o número de parcelas: o total continua o mesmo', () => {
    const ps = gerarParcelas(788.53, 4, '2026-12-31')
    assert.equal(ps.length, 4)
    assert.equal(ps[1].data, '2027-01-31')
    assert.equal(ps[2].data, '2027-02-28')
    assert.equal(Math.round(ps.reduce((s, p) => s + p.valor, 0) * 100), 78853)
  })
})
