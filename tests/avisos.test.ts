import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { alertasOrcamento, avisosAtivos, isoMaisDias, parcelasNoPeriodo } from '../src/avisos.ts'

const cats = [
  { id: 'mercado', nome: 'Mercado', icone: '🛒' },
  { id: 'lazer', nome: 'Lazer', icone: '🎉' },
]
const orcs = [
  { categoriaId: 'mercado', limite: 400 },
  { categoriaId: 'lazer', limite: 100 },
]

describe('avisos de orçamento, parcelas e mês vazio', () => {
  it('não alerta abaixo de 80% e alerta perto e estourado', () => {
    const gastos = new Map([['mercado', 200], ['lazer', 150]])
    const a = alertasOrcamento(orcs, cats, gastos)
    assert.deepEqual(a.map((x) => x.categoriaId), ['lazer']) // 150% primeiro
    const lista = avisosAtivos({ alertasOrcamento: alertasOrcamento(orcs, cats, new Map([['mercado', 320], ['lazer', 150]])) })
    assert.equal(lista[0].tipo, 'orcamento-estourado')
    assert.match(lista[0].titulo, /Lazer/)
    assert.equal(lista[1].tipo, 'orcamento-perto')
    assert.match(lista[1].titulo, /Mercado/)
    assert.ok(lista.every((x) => x.destino === '#/orcamento'))
  })

  it('agrupa parcelas dos próximos 7 dias e ignora as que já passaram ou não são parceladas', () => {
    const hoje = '2026-12-01'
    const txs = [
      { id: 'a', tipo: 'despesa', descricao: 'Geladeira', data: '2026-12-03', valor: 200, parcelaNumero: 2, parcelaTotal: 6 },
      { id: 'b', tipo: 'despesa', descricao: 'Curso', data: '2026-12-07', valor: 80, parcelaNumero: 3, parcelaTotal: 4 },
      { id: 'c', tipo: 'despesa', descricao: 'Passada', data: '2026-11-30', valor: 50, parcelaNumero: 1, parcelaTotal: 3 },
      { id: 'd', tipo: 'despesa', descricao: 'Mercado', data: '2026-12-02', valor: 40 },
      { id: 'e', tipo: 'receita', descricao: 'Salário', data: '2026-12-05', valor: 1000, parcelaNumero: 1, parcelaTotal: 2 },
    ]
    const p = parcelasNoPeriodo(txs, hoje, isoMaisDias(hoje, 7))
    assert.deepEqual(p.map((x) => x.id), ['a', 'b'])
    const lista = avisosAtivos({ parcelasProximas: p })
    assert.equal(lista.length, 1)
    assert.equal(lista[0].tipo, 'parcela-proxima')
    assert.match(lista[0].titulo, /2 parcelas/)
    assert.match(lista[0].corpo, /Geladeira/)
  })

  it('mês sem lançamentos só aparece se já houve lançamentos em meses anteriores', () => {
    const vazioNovo = avisosAtivos({ transacoesDoMes: 0, transacoesAnteriores: 0, mes: '2026-12' })
    assert.equal(vazioNovo.some((a) => a.tipo === 'mes-sem-lancamentos'), false)
    const vazioComHistoria = avisosAtivos({ transacoesDoMes: 0, transacoesAnteriores: 12, mes: '2026-12' })
    assert.equal(vazioComHistoria[0].tipo, 'mes-sem-lancamentos')
    assert.match(vazioComHistoria[0].corpo, /12\/2026/)
    assert.equal(avisosAtivos({ transacoesDoMes: 1, transacoesAnteriores: 12, mes: '2026-12' }).length, 0)
  })

  it('atualização vem primeiro na lista', () => {
    const lista = avisosAtivos({
      atualizacao: { versao: '1.5.1', buildId: 'bbb', novidades: 'Novidades da 1.5.1.' },
      transacoesDoMes: 0,
      transacoesAnteriores: 2,
      mes: '2026-12',
    })
    assert.equal(lista[0].id, 'atualizacao')
    assert.equal(lista[0].assinatura, '1.5.1:bbb')
    assert.equal(lista[1].tipo, 'mes-sem-lancamentos')
  })
})
