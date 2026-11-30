import type { Tipo } from './db'

/** Rótulo da conta na revisão do comprovante, conforme o tipo do lançamento. */
export function rotuloContaPorNatureza(tipo: Tipo) {
  return tipo === 'receita' ? 'Recebido em' : 'Pago com'
}

export function rotuloSalvarPorNatureza(tipo: Tipo) {
  return tipo === 'receita' ? 'Salvar receita' : 'Salvar despesa'
}

/** Como a planilha classifica cada linha, segundo o modo escolhido na importação. */
export type ModoTipoPlanilha = 'sinal' | 'despesa' | 'receita'

export function tipoLinhaPlanilha(modo: ModoTipoPlanilha, valor: number): Tipo {
  if (modo === 'despesa' || modo === 'receita') return modo
  return valor < 0 ? 'despesa' : 'receita'
}

export function categoriasDoTipo<T extends { tipo: Tipo }>(cats: T[], tipo: Tipo) {
  return cats.filter((c) => c.tipo === tipo)
}

/** Ao trocar Receita/Despesa na revisão, mantém a categoria se ainda servir; senão escolhe uma do novo tipo. */
export function categoriaAposTrocaTipo<T extends { id: string; tipo: Tipo; nome: string }>(
  cats: T[],
  tipo: Tipo,
  categoriaAtual?: string,
  sugerida?: string,
) {
  const doTipo = categoriasDoTipo(cats, tipo)
  if (categoriaAtual && doTipo.some((c) => c.id === categoriaAtual)) return categoriaAtual
  if (sugerida && doTipo.some((c) => c.id === sugerida)) return sugerida
  return doTipo.find((c) => /outr/i.test(c.nome))?.id ?? doTipo[0]?.id
}
