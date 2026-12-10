import type { DadosComprovante } from './comprovante'
import { addMeses, dividirParcelas } from './utils'

const fmt = (v: number) => v.toFixed(2).replace('.', ',')

/** Parcelamento lido do comprovante (crédito em 2x ou mais) já pronto para a tela de revisão. */
export function parcelamentoLido(comp: DadosComprovante | undefined, natureza: 'receita' | 'despesa'): { parcelado: boolean; nParcelas: string } {
  const n = comp?.parcelas
  if (natureza === 'despesa' && comp?.tipo === 'credito' && n && n >= 2 && n <= 48) return { parcelado: true, nParcelas: String(n) }
  return { parcelado: false, nParcelas: '2' }
}

/** "3× de R$ 262,84 (a última, R$ 262,85)" — a sobra dos centavos vai para a última parcela. */
export function dicaParcelas(total: number, n: number): string {
  const vals = dividirParcelas(total, n)
  const ultima = vals[vals.length - 1]
  return `${n}× de R$ ${fmt(vals[0])}${ultima !== vals[0] ? ` (a última, R$ ${fmt(ultima)})` : ''}`
}

/** Valor e data de cada parcela (uma por mês, a partir da data da compra). */
export function gerarParcelas(total: number, n: number, dataInicial: string) {
  return dividirParcelas(total, n).map((valor, i) => ({ valor, data: addMeses(dataInicial, i), numero: i + 1 }))
}
