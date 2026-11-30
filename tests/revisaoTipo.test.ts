import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  rotuloContaPorNatureza, rotuloSalvarPorNatureza, tipoLinhaPlanilha,
  categoriasDoTipo, categoriaAposTrocaTipo,
} from '../src/revisaoTipo.ts'
import { ajustarNatureza, interpretarComprovante } from '../src/comprovante.ts'
import { cieloCredito } from './fixtures-maquininhas.ts'
import { itauTedRecebida } from './fixtures-carteira-bancos.ts'

const cats = [
  { id: 'd1', tipo: 'despesa' as const, nome: 'Mercado' },
  { id: 'd2', tipo: 'despesa' as const, nome: 'Outros' },
  { id: 'r1', tipo: 'receita' as const, nome: 'Salário' },
  { id: 'r2', tipo: 'receita' as const, nome: 'Outras receitas' },
]
const opts = { hoje: new Date(2026, 10, 28, 12, 0, 0) }

describe('revisão Receita ↔ Despesa no comprovante', () => {
  it('rótulo da conta e do botão de salvar acompanham o tipo', () => {
    assert.equal(rotuloContaPorNatureza('receita'), 'Recebido em')
    assert.equal(rotuloContaPorNatureza('despesa'), 'Pago com')
    assert.equal(rotuloSalvarPorNatureza('receita'), 'Salvar receita')
    assert.equal(rotuloSalvarPorNatureza('despesa'), 'Salvar despesa')
  })

  it('a lista de categorias é só do tipo escolhido', () => {
    assert.deepEqual(categoriasDoTipo(cats, 'receita').map((c) => c.nome), ['Salário', 'Outras receitas'])
    assert.deepEqual(categoriasDoTipo(cats, 'despesa').map((c) => c.nome), ['Mercado', 'Outros'])
  })

  it('ao trocar o tipo, a categoria antiga sai e entra uma do novo tipo', () => {
    assert.equal(categoriaAposTrocaTipo(cats, 'receita', 'd1'), 'r2') // Outras receitas
    assert.equal(categoriaAposTrocaTipo(cats, 'despesa', 'r1'), 'd2') // Outros
    assert.equal(categoriaAposTrocaTipo(cats, 'despesa', 'd1'), 'd1') // ainda serve
    assert.equal(categoriaAposTrocaTipo(cats, 'receita', 'd1', 'r1'), 'r1') // sugerida
  })

  it('na revisão, uma TED recebida pode virar despesa (e o contrário) antes de salvar', () => {
    const lida = interpretarComprovante(itauTedRecebida, opts)
    assert.equal(lida.natureza, 'receita')
    const trocada = ajustarNatureza(lida, 'despesa')
    assert.equal(trocada.natureza, 'despesa')
    assert.equal(rotuloContaPorNatureza(trocada.natureza), 'Pago com')
    assert.equal(rotuloSalvarPorNatureza(trocada.natureza), 'Salvar despesa')
    const deVolta = ajustarNatureza(trocada, 'receita')
    assert.equal(deVolta.natureza, 'receita')
    assert.equal(rotuloContaPorNatureza(deVolta.natureza), 'Recebido em')
  })

  it('uma via do cliente (despesa) pode ser salva como receita na revisão', () => {
    const lida = interpretarComprovante(cieloCredito, opts)
    assert.equal(lida.natureza, 'despesa')
    const trocada = ajustarNatureza(lida, 'receita')
    assert.equal(trocada.natureza, 'receita')
    assert.equal(rotuloContaPorNatureza(trocada.natureza), 'Recebido em')
    assert.equal(rotuloSalvarPorNatureza(trocada.natureza), 'Salvar receita')
  })
})

describe('importação de planilha: receita e despesa', () => {
  it('no modo sinal, valor negativo é despesa e positivo é receita', () => {
    assert.equal(tipoLinhaPlanilha('sinal', -1850), 'despesa')
    assert.equal(tipoLinhaPlanilha('sinal', 6500), 'receita')
  })

  it('os modos “todas despesas” e “todas receitas” forçam o tipo, independentemente do sinal', () => {
    assert.equal(tipoLinhaPlanilha('despesa', 6500), 'despesa')
    assert.equal(tipoLinhaPlanilha('receita', -1850), 'receita')
  })

  it('na conferência, trocar o tipo da linha troca a lista de categorias', () => {
    const salario = categoriaAposTrocaTipo(cats, tipoLinhaPlanilha('sinal', 6500), undefined)
    assert.equal(salario, 'r2')
    const depois = categoriaAposTrocaTipo(cats, 'despesa', salario)
    assert.equal(depois, 'd2')
    assert.ok(categoriasDoTipo(cats, 'despesa').some((c) => c.id === depois))
    assert.ok(!categoriasDoTipo(cats, 'despesa').some((c) => c.id === salario))
  })
})
