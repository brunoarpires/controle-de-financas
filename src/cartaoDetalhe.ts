/** Detalhe de uma compra no cartão no app do banco (ex.: C6): loja e data no topo, valor isolado e parcela. */
import { parseValorBR } from './utils'

const sem = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const DATA = new RegExp(String.raw`(\d{1,2})\s+de\s+(@MESES@)\s+de\s+(\d{4})(?:\s*[,.;]?\s*(?:as\s*)?([01]?\d|2[0-3])\s*[:h.]\s*([0-5]\d)(?::[0-5]\d)?)?`.replace('@MESES@', MESES.join('|')), 'i')
const PARCELA = /\bparc[e]?la\s*[:.]?\s*(\d{1,2}|[il])\s*(?:de|\/)\s*(\d{1,2}|[il])\b/i
const CONTESTAR = /\bcontestar\s+(?:esta|essa|a)\s+(?:compra|transacao)\b/
const VALOR = /^(?:r\s*[$s5§]?\s*[$§]?|[$§]|s\s*)?\s*(\d{1,3}(?:\.\d{3})+|\d{1,6})\s*([,.])\s?(\d{2})$/i
const COM_MOEDA = /(?<![\p{L}\d,.])r\s*[$s5§]\s*[$§]?\s*(\d{1,3}(?:\.\d{3})+|\d{1,6})\s*([,.])\s?(\d{2})(?!\d)/iu

const numero = (s: string) => /^[il]$/i.test(s) ? 1 : Number(s)
function parcela(t: string) {
  for (const l of t.split('\n')) {
    const m = l.match(PARCELA)
    if (!m) continue
    const atual = numero(m[1]), total = numero(m[2])
    if (atual >= 1 && total >= atual && total <= 48) return { atual, total }
  }
}
function dataDe(l: string) {
  const m = sem(l).match(DATA)
  if (!m) return
  const dia = Number(m[1]), mes = MESES.indexOf(m[2]) + 1, ano = Number(m[3])
  const d = new Date(Date.UTC(ano, mes - 1, dia))
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return
  return {
    data: m[3] + '-' + String(mes).padStart(2, '0') + '-' + String(dia).padStart(2, '0'),
    hora: m[4] != null ? m[4].padStart(2, '0') + ':' + m[5] : undefined,
    indice: m.index ?? 0,
  }
}
function dinheiro(inteiro: string, dec: string) {
  const v = parseValorBR(inteiro + ',' + dec)
  return v && v > 0 && v < 1e7 ? v : undefined
}
function valorIsolado(l: string, semMoeda = false) {
  // Remove apenas bordas que o OCR confunde com símbolos; não usa uma parte de outro número.
  const limpo = l.trim().replace(/^[^\p{L}\d$§]+/u, '').replace(/[^\p{L}\d]+$/u, '')
  const m = limpo.match(VALOR)
  if (m && (semMoeda || !/^\d/.test(limpo))) return dinheiro(m[1], m[3])
  return undefined
}

/** Sinais de compra no cartão de crédito, mesmo sem a palavra "crédito" ou "cartão". */
export function pagamentoDetalheCartao(texto: string): 'credito' | 'debito' | undefined {
  const t = sem(texto)
  if (!parcela(t) && !CONTESTAR.test(t)) return undefined
  // Merchant name is above the date: don't let a shop name containing "débito" change the payment.
  const L = t.split('\n').map(l => l.trim()).filter(Boolean)
  const iData = L.findIndex(l => dataDe(l))
  const relevantes = iData > 0 ? L.filter((_, i) => i !== iData - 1) : L
  return relevantes.some(l => /\bdeb[i1l]to\b/.test(l)) ? 'debito' : 'credito'
}

const OUTROS = /nfc-?e|documento auxiliar|nota fiscal|chave de acesso|consumidor final|comprovante|\bpix\b|transferencia|\bted\b|boleto|recebedor|favorecido|via (?:do )?(?:cliente|estabelecimento)/

/** Indício para reler o topo quando o OCR perdeu o selo da parcela (rodapé ou valor cortados). */
export function pareceDetalheBanco(texto: string) {
  const t = sem(texto)
  if (OUTROS.test(t)) return false
  return t.split('\n').some(l => dataDe(l)?.hora != null)
}

export function ehDetalheCartao(texto: string) {
  const t = sem(texto)
  if (OUTROS.test(t)) return false
  if (parcela(t) || CONTESTAR.test(t)) return true
  // Sem os dois rótulos: só reconhece o layout completo, com a loja logo acima da data.
  const L = texto.split('\n').map(l => l.trim()).filter(Boolean)
  const i = L.findIndex(l => dataDe(l)?.hora != null)
  if (i < 1 || !nomeLoja(L[i - 1])) return false
  return L.slice(i + 1, i + 5).some(l => valorIsolado(l) != null)
}

function nomeLoja(l: string | undefined): string | undefined {
  if (!l) return undefined
  const n = sem(l).trim()
  if (!l || linhaStatus(l) || dataDe(l) || PARCELA.test(n) || CONTESTAR.test(n)) return undefined
  if (valorIsolado(l, true) != null || COM_MOEDA.test(l)) return undefined
  const limpo = l.replace(/^[^\p{L}\d]+/u, '').replace(/[^\p{L}\d).&'*]+$/u, '').replace(/\s+/g, ' ').trim()
  const letras = (limpo.match(/\p{L}/gu) ?? []).length
  if (letras < 2 || limpo.length > 80 || letras / limpo.replace(/\s/g, '').length < 0.5) return undefined
  if (/^(?:c6\s?bank|c6|detalhes?(?: da compra)?|voltar|credito|debito)$/i.test(sem(limpo))) return undefined
  return limpo
}
function linhaStatus(l: string) {
  return /\d{1,3}\s*%/.test(l) || /^\s*(?:[01]?\d|2[0-3])[:h.]\d{2}\s*$/.test(l)
}

export interface DetalheCartao {
  valor?: number; fav?: string; data?: string; hora?: string
  pagamento: 'credito' | 'debito'; parcelas?: number
}

export function lerDetalheCartao(texto: string): DetalheCartao {
  const L = texto.split('\n').map(l => l.trim()).filter(Boolean)
  let data: string | undefined, hora: string | undefined, fav: string | undefined
  for (let i = 0; i < L.length; i++) {
    const d = dataDe(L[i])
    if (!d) continue
    if (!data) { data = d.data; hora = d.hora }
    else if (data === d.data && !hora) hora = d.hora
    if (data !== d.data || fav) continue
    // Às vezes o OCR junta a loja e a data na mesma linha.
    if (d.indice > 0) {
      const original = L[i].match(/\d{1,2}\s+de\s+/i)
      if (original?.index) fav = nomeLoja(L[i].slice(0, original.index))
    }
    if (!fav && i > 0) {
      // The lower slice and the top crop may repeat the date; only use the line directly above.
      fav = nomeLoja(L[i - 1])
    }
  }

  let valor: number | undefined
  // Prefer the standalone amount immediately above the installment badge.
  for (let i = 0; i < L.length && valor == null; i++) {
    if (!PARCELA.test(sem(L[i]))) continue
    const resto = sem(L[i]).replace(PARCELA, ' ')
    const junto = resto.match(COM_MOEDA)
    if (junto) { valor = dinheiro(junto[1], junto[3]); break }
    for (let j = i - 1; j >= Math.max(0, i - 2) && valor == null; j--) {
      if (dataDe(L[j]) || linhaStatus(L[j])) break
      valor = valorIsolado(L[j], j === i - 1)
    }
  }
  for (const l of L) {
    if (valor != null) break
    if (!linhaStatus(l)) valor = valorIsolado(l)
  }
  // Currency symbol on its own line.
  for (let i = 0; i + 1 < L.length && valor == null; i++) {
    if (/^r\s*[$s5§]?$/i.test(L[i])) valor = valorIsolado(L[i + 1], true)
  }
  for (const l of L) {
    if (valor != null) break
    if (/desconto|limite|cashback|saldo|tribut|cash\s*back/i.test(sem(l))) continue
    const m = l.match(COM_MOEDA)
    if (m) valor = dinheiro(m[1], m[3])
  }
  for (const l of L) {
    if (valor != null) break
    valor = valorIsolado(l, true)
  }

  const p = parcela(sem(texto))
  const pagamento = pagamentoDetalheCartao(texto) ?? (L.some(l => /\bdebito\b/.test(sem(l))) ? 'debito' : 'credito')
  return { valor, fav, data, hora, pagamento, parcelas: pagamento === 'credito' && p && p.total >= 2 ? p.total : undefined }
}
