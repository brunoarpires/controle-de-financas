import type { FormaPagamento } from './nota'
import { parseDataBR, parseValorBR } from './utils'
import { ehDetalheCartao, lerDetalheCartao } from './cartaoDetalhe'

export type TipoComprovante = 'pix' | 'transferencia' | 'boleto' | 'recarga' | 'debito' | 'credito'
export type NaturezaLancamento = 'receita' | 'despesa'
export interface DadosComprovante {
  tipo: TipoComprovante; valor?: number; data?: string; hora?: string
  favorecido?: string; documento?: string; instituicao?: string; telefone?: string
  bancoPagador?: string; idTransacao?: string; descricao: string; pagamento: FormaPagamento
  natureza: NaturezaLancamento
  parcelas?: number; bandeira?: string; finalCartao?: string
  /** Endereço da loja (tela de detalhe do Google Carteira). */
  endereco?: string
}
export interface OpcoesComprovante {
  hoje?: Date
  /** Se informado, o lançamento fica nesse tipo mesmo que o texto pareça despesa (ex.: leitor aberto em + Receita). */
  natureza?: NaturezaLancamento
}

export const ROTULO_COMPROVANTE: Record<TipoComprovante, string> = {
  pix: 'PIX', transferencia: 'Transferência', boleto: 'Boleto', recarga: 'Recarga',
  debito: 'Débito', credito: 'Crédito',
}
export const rotuloComprovante = (t: TipoComprovante) => ROTULO_COMPROVANTE[t]

const sem = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const NFCE = /nfc-?e|documento auxiliar|nota fiscal|chave de acesso|consumidor final/
const COMPROV = /comprovante|\bpix\b|transfer[eê]ncia|\bted\b|\bdoc\b|boleto|recarga|conta debitada|conta de origem|pagamento (efetuado|realizado|de conta|de boleto|de convenio)|recebedor|favorecido|quem recebeu|quem enviou|id da transa|codigo de barras|nome no extrato|cartao virtual|pix recebido|voce recebeu|voce enviou|compra aprovada|google (wallet|pay|pagamento)/
const POS = /via (do )?(cliente|estabelecimento)|stoneid|\bsitef\b|si\s*tef|autorizacao sem senha|credito a vista|credito parcelado|compra no credito|\bcielo\b|\bgetnet\b|\bsumup\b|pagseguro|moderninha|infinitepay|safrapay|safra pay|mercado pago point/
const PIX_STATUS = /pix\s*(realizado|em andamento|concluido|enviado|recebido|creditado)/
const RE_BRL = /r\s*[s$]\s*(\d{1,3}(?:[.\s]\d{3})*[,.]\d{2})/i
const RE_DINHEIRO = /(\d{1,3}(?:[.\s]\d{3})*[,.]\d{2})/
const IGNORAR_VALOR = /aut\s*:|auto\s*:|stoneid|cnpj|lancamento|sc\s*:|doc\s*:|caixa\s*:|autorizacao|identificacao no extrato|cartao virtual|final\s*[•*.]|\bnsu\b|\bcv\s*:|\bec\s*:|\baid\s*:|arqc|\bterm\s*:|\bmid\s*:|\btid\s*:|\bpos-/
const BANDEIRA = /mastercard|mastercar|visa\b|elo\b|hipercard|amex|diners/
const COMPRA_CARTAO = /cartao virtual|compra aprovada|compra no cartao|nome no extrato|para proteger sua compra|duvidas sobre esta transacao|contato com o emissor|google (wallet|pay|pagamento)/

/** É um comprovante bancário, de maquininha ou da carteira (e não uma nota fiscal)? */
export function ehComprovante(texto: string) {
  const t = sem(texto)
  // NFC-e com cupom de cartão (SiTef/Rede) no rodapé continua sendo nota fiscal
  if (NFCE.test(t)) return false
  if (ehCartaoBancario(texto)) return true
  if (POS.test(t) || PIX_STATUS.test(t) || COMPRA_CARTAO.test(t) || ehCarteiraGoogle(t)) return true
  if (BANDEIRA.test(t) && /cartao\b/.test(t)) return true
  return COMPROV.test(t)
}

/** Tela de detalhe do cartão no banco. Os formatos já reconhecidos continuam nos próprios leitores. */
export function ehCartaoBancario(texto: string) {
  if (!ehDetalheCartao(texto)) return false
  const t = sem(texto)
  return !(POS.test(t) || PIX_STATUS.test(t) || COMPRA_CARTAO.test(t) || ehCarteiraGoogle(t)
    || (BANDEIRA.test(t) && /cartao\b/.test(t)) || COMPROV.test(t) || ehMaquininha(t))
}

export function ehCarteiraGoogle(texto: string) {
  const t = sem(texto)
  return ehCarteiraGoogleDetalhe(t)
    || /nome no extrato/.test(t)
    || /cartao virtual/.test(t)
    || /para proteger sua compra/.test(t)
    || /duvidas sobre esta transacao/.test(t)
    || /entrar em contato com o emissor/.test(t)
    || /google (wallet|pay|pagamento)/.test(t)
}


const MES_RE = 'jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez|feb|apr|may|aug|sep|oct|dec'
/** "domingo, 13 de dez., às 09:53" (também "Sun, Dec 13" em inglês, sem o ano). */
const RE_LINHA_DATA_CARTEIRA = new RegExp('(?:seg|ter|qua|qui|sex|sab|dom|mon|tue|wed|thu|fri|sat|sun)\\w*[.,]?\\s*,?\\s*(?:\\d{1,3}\\s*(?:de\\s+)?(?:' + MES_RE + ')|(?:' + MES_RE + ')\\w*\\.?\\s*\\d{1,3})')
const RE_COMPRA_FEITA = /compra feita (?:em|no|na|pelo|pela)\b|purchase made (?:on|in|at|online)\b|\bpaid (?:on phone|online|in store)\b/
const RE_CHIP_CARTAO = /(?:cartao|card)\b[^\n]{0,40}?[•·*.\-–—]{1,3}\s*\d{4}\b/
const RE_LOJA_INCORRETA = /informacoes da loja (?:estao )?incorretas|store info(?:rmation)? (?:is )?incorrect|loja estao incorretas/

/**
 * Tela de DETALHE de uma transação do Google Carteira (print do app, claro ou escuro): nome da loja, valor grande,
 * "domingo, 13 de dez., às 09:53", "Compra feita em celular", chip "Cartão … ••1234", mapa e endereço.
 * Precisa de pelo menos 2 sinais, para o OCR ruidoso do mapa não confundir.
 */
export function ehCarteiraGoogleDetalhe(texto: string) {
  const t = sem(texto)
  const sinais = [RE_COMPRA_FEITA.test(t), RE_CHIP_CARTAO.test(t), RE_LOJA_INCORRETA.test(t), RE_LINHA_DATA_CARTEIRA.test(t) && /\d{1,2}\s*[:h]\s*\d{2}/.test(t), /map data|dados do mapa/.test(t)]
  return sinais.filter(Boolean).length >= 2 && (sinais[0] || sinais[1] || sinais[2])
}

const RE_VALOR_CARTEIRA = /(?<![\w,.])r\s*[s$5§]\s*[$§]?\s*(\d{1,3}(?:[.\s]\d{3})*[,.]\d{2})(?!\d)/i
const RE_VALOR_SOLTO = /^[^\w]*[s$5§]?\s*(\d{1,3}(?:\.\d{3})*,\d{2})[^\w]*$/i
const RE_ENDERECO = /^(?:r\.?|rua|av\.?|avenida|al\.?|alameda|tv\.?|travessa|pra[cç]a|p[cç]a\.?|rod\.?|rodovia|estr\.?|estrada|largo|lgo\.?|vila|street|st\.?|ave\.?)\s/i
const RE_CEP = /\b\d{5}\s*-?\s*\d{3}\b/
const RUIDO_TOPO = /^(?:<+|>+|[-–—_=|.\s]+|google|map data.*|dados do mapa.*|ligar|call|compra feita.*|purchase made.*)$/i

function nomeValido(l: string, n: string) {
  if (linhaBarraStatus(l) || RUIDO_TOPO.test(l.trim()) || RUIDO_TOPO.test(n.trim())) return false
  if (RE_LINHA_DATA_CARTEIRA.test(n) || RE_COMPRA_FEITA.test(n) || RE_CHIP_CARTAO.test(n) || RE_LOJA_INCORRETA.test(n)) return false
  if (RE_VALOR_CARTEIRA.test(l) || RE_VALOR_SOLTO.test(l.trim()) || RE_ENDERECO.test(l.trim()) || RE_CEP.test(l)) return false
  if (/map data|google|proteger sua compra|ligar$|^\d+$/.test(n)) return false
  const letras = (l.match(/\p{L}/gu) ?? []).length
  return letras >= 3 && l.length <= 60 && letras / l.replace(/\s/g, '').length >= 0.6
}

const limparNomeLoja = (l: string) => l.replace(/^[^\p{L}\d]+/u, '').replace(/[^\p{L}\d.)!&'*]+$/u, '').replace(/\s+/g, ' ').trim()

export interface DetalheCarteira { valor?: number; favorecido?: string; endereco?: string; data?: string; hora?: string; debito: boolean; finalCartao?: string; bandeira?: string }

/** Lê a tela de detalhe do Google Carteira ignorando status bar, rótulos do mapa e rodapé. */
export function lerCarteiraDetalhe(L: string[], N: string[], hoje?: Date): DetalheCarteira {
  const iData = N.findIndex((n) => RE_LINHA_DATA_CARTEIRA.test(n) && /\d{1,2}\s*[:h]\s*\d{2}/.test(n))
  const iCompra = N.findIndex((n) => RE_COMPRA_FEITA.test(n))
  const iChip = N.findIndex((n) => RE_CHIP_CARTAO.test(n))
  const fimTopo = [iData, iCompra, iChip].filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? Math.min(L.length, 8)
  // valor: o "R$ 33,24" grande, o último antes da linha da data (aceita R$33,24, RS 33,24, R5 33,24 e "33,24" sozinho na linha)
  let iValor = -1, valor: number | undefined
  for (let i = fimTopo - 1; i >= 0 && iValor < 0; i--) {
    if (linhaBarraStatus(L[i])) continue
    const m = L[i].match(RE_VALOR_CARTEIRA) ?? L[i].trim().match(RE_VALOR_SOLTO)
    const v = m ? parseValorBR(m[1]) : null
    if (v && v > 0 && v < 1e7) { valor = v; iValor = i }
  }
  if (valor == null) {
    // valor na mesma linha / logo depois da data (OCR embaralhou a ordem): primeiro "R$ x,xx" do texto
    for (let i = 0; i < L.length && valor == null; i++) {
      if (linhaBarraStatus(L[i])) continue
      const m = L[i].match(RE_VALOR_CARTEIRA)
      const v = m ? parseValorBR(m[1]) : null
      if (v && v > 0 && v < 1e7) { valor = v; iValor = i }
    }
  }
  // endereço: linha de rua com número/CEP DEPOIS da data (rótulos do mapa não têm número nem CEP)
  const ini = Math.max(0, Math.max(iCompra, iChip, iData) + 1)
  let iEnd = -1
  for (let i = ini; i < L.length; i++) {
    if (!RE_ENDERECO.test(L[i].trim())) continue
    if (RE_CEP.test(L[i]) || /,\s*\d{1,5}\b/.test(L[i]) || /-\s*[A-Za-z]{2}\b/.test(L[i])) { iEnd = i; break }
  }
  let endereco: string | undefined
  if (iEnd >= 0) {
    endereco = L[iEnd].trim()
    const prox = L[iEnd + 1]?.trim()
    // endereço quebrado em duas linhas pelo OCR
    if (prox && !RE_CEP.test(endereco) && (RE_CEP.test(prox) || /^[\p{L} ]+\s*-\s*[A-Za-z]{2}\b/u.test(prox)) && !/ligar|incorretas/i.test(sem(prox))) endereco += ' ' + prox
    endereco = endereco.replace(/\s+/g, ' ').replace(/\s+,/g, ',')
  }
  // loja: a linha de nome logo acima do valor; senão, a acima do endereço
  let favorecido: string | undefined
  for (let i = (iValor >= 0 ? iValor : fimTopo) - 1; i >= 0 && !favorecido; i--) if (nomeValido(L[i], N[i])) favorecido = limparNomeLoja(L[i])
  if (!favorecido && iEnd > 0) for (let i = iEnd - 1; i >= Math.max(0, iEnd - 3) && !favorecido; i--) if (nomeValido(L[i], N[i])) favorecido = limparNomeLoja(L[i])
  if (!favorecido && iData >= 0) for (let i = iData + 1; i < L.length && i < iData + 3 && !favorecido; i++) if (nomeValido(L[i], N[i])) favorecido = limparNomeLoja(L[i])
  // data/hora da linha "domingo, 13 de dez., às 09:53"
  let data: string | undefined, hora: string | undefined
  if (iData >= 0) {
    const ext = dataPorExtenso(L[iData], hoje)
    if (ext) { data = ext.data; hora = ext.hora }
    if (!hora) { const h = L[iData].match(/\b([01]?\d|2[0-3])\s*[:h.]\s*([0-5]\d)\b/); if (h) hora = h[1].padStart(2, '0') + ':' + h[2] }
  }
  const chip = iChip >= 0 ? L[iChip] : ''
  const finalCartao = chip.match(/[•·*.\-–—]{1,3}\s*(\d{4})\b/)?.[1]
  return { valor, favorecido, endereco, data, hora, debito: /d[eé]bito|debit/i.test(chip), finalCartao, bandeira: extrairBandeira(chip) }
}

/** Via do cliente / comprovante de maquininha (Cielo, Rede, Getnet, Stone, etc.). */
export function ehMaquininha(texto: string) {
  const t = sem(texto)
  if (POS.test(t) || /via (do )?(cliente|estabelecimento)/.test(t)) return true
  if (/\bcielo\b|\bgetnet\b|\bsumup\b|pagseguro|moderninha|infinitepay|safrapay|safra pay|mercado pago point/.test(t)) return true
  if (/(?:^|\n)\s*(?:via (?:do )?(?:cliente|estabelecimento)\s+)?ton\s*$/m.test(t) && /aut\b|\bnsu\b|via /.test(t)) return true
  if (/(?:^|\n)\s*rede\s*$/m.test(t) || /e-rede|\brede\b.*via |via .*\brede\b/.test(t)) return true
  if (/\bsicredi\b/.test(t) && /via (do )?cliente|\bnsu\b|aut\s*:/.test(t)) return true
  return false
}

export function ehPixRecebido(texto: string) {
  const t = sem(texto)
  if (/comprovante do pix|informacao para o pagador|valor pago/.test(t) && /dados do recebedor|\bpara\b/.test(t)) return false
  return /pix\s*(recebido|creditado)/.test(t)
    || (/voce\s+recebeu/.test(t) && /\bpix\b/.test(t))
    || /recebimento\s+(de\s+)?pix/.test(t)
    || /pix\s+recebido\s+de/.test(t)
}

/** TED, DOC ou transferência recebida (não Pix). */
export function ehTransferenciaRecebida(texto: string) {
  const t = sem(texto)
  if (ehPixRecebido(t) || /\bpix\b/.test(t)) return false
  const enviada = /conta debitada|voce\s+enviou|ted\s*(enviad|realizad)|transferencia\s+(enviada|realizada|efetuada)/.test(t)
  const recebida = /voce\s+recebeu/.test(t) || /transferencia\s+(recebida|creditada)/.test(t) || /ted\s*(recebido|creditado)/.test(t)
  if (enviada && !recebida) return false
  return /ted\s*(recebido|creditado)/.test(t)
    || /transferencia\s+(recebida|creditada)/.test(t)
    || /voce\s+recebeu(\s+uma)?\s+(ted|transferencia|\bdoc\b)/.test(t)
    || /recebimento\s+(de\s+)?(ted|transferencia|\bdoc\b)/.test(t)
    || (/(\bted\b|transferencia)/.test(t) && /(valor\s+)?creditado( em (sua )?conta)?/.test(t))
}

/** Via do estabelecimento da maquininha: venda do lojista (receita). A via do cliente continua despesa. */
export function ehViaEstabelecimento(texto: string) {
  const t = sem(texto)
  return /via (do )?estabelecimento/.test(t)
}

/** Monta a descrição do comprovante, com rótulo de compra ou de recebimento. */
export function montarDescricaoComprovante(
  tipo: TipoComprovante,
  natureza: NaturezaLancamento,
  favorecido?: string,
  telefone?: string,
  parcelas?: number,
) {
  let rotulo: string
  if (natureza === 'receita') {
    if (tipo === 'pix') rotulo = 'PIX recebido'
    else if (tipo === 'transferencia') rotulo = 'Transferência recebida'
    else if (tipo === 'boleto') rotulo = 'Recebimento de boleto'
    else if (tipo === 'debito') rotulo = 'Venda no débito'
    else if (tipo === 'credito') rotulo = 'Venda no crédito'
    else rotulo = ROTULO_COMPROVANTE[tipo]
  } else {
    rotulo = tipo === 'recarga' ? 'Recarga de celular' : tipo === 'debito' ? 'Compra no débito' : tipo === 'credito' ? 'Compra no crédito' : ROTULO_COMPROVANTE[tipo]
  }
  const rotuloParc = tipo === 'credito' && parcelas && parcelas >= 2 ? `${rotulo} (${parcelas}x)` : rotulo
  if (tipo === 'recarga' && telefone) return `${rotuloParc} - ${telefone}`
  return favorecido ? `${rotuloParc} - ${favorecido}` : rotuloParc
}

/** Recalcula descrição e natureza sem reler o texto (troca Despesa/Receita na revisão). */
export function ajustarNatureza(c: DadosComprovante, natureza: NaturezaLancamento): DadosComprovante {
  if (c.natureza === natureza) return c
  return { ...c, natureza, descricao: montarDescricaoComprovante(c.tipo, natureza, c.favorecido, c.telefone, c.parcelas) }
}

/** Ano da data sem ano no texto: ano corrente, ou o anterior se essa data ainda não chegou. */
export function anoImplicito(mes: number, dia: number, hoje = new Date()) {
  const y = hoje.getFullYear()
  const cand = new Date(y, mes - 1, dia)
  const ref = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
  return cand > ref ? y - 1 : y
}

/** Remove prefixos de adquirente (IFD*, MP*) e normaliza MAIÚSCULAS. Se o resultado ficar curto demais, devolve o original. */
export function limparNomeEstabelecimento(nome: string) {
  const orig = nome.trim()
  let s = orig.replace(/^[A-Z]{2,5}\s*\*\s*/i, '').replace(/\s+/g, ' ').trim()
  if (s.replace(/[^A-Za-zÀ-ú]/g, '').length < 3) return orig
  if (s === s.toUpperCase() && /[A-ZÀ-Ú]/.test(s)) {
    s = s.toLowerCase().replace(/(^|[\s/&.'-])(\p{L})/gu, (_, a, c) => a + c.toUpperCase())
  }
  return s
}

const MESES: Record<string, string> = { jan: '01', fev: '02', mar: '03', abr: '04', mai: '05', jun: '06', jul: '07', ago: '08', set: '09', out: '10', nov: '11', dez: '12' }

function limparBanco(s: string) {
  return s.replace(/^\d{3}\s*[-–.]?\s*/, '').replace(/\b(banco|s\.?a\.?|s\/a|ip|pagamentos?|instituicao|de|do|bco)\b/gi, ' ').replace(/[().]/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Layout "Comprovante do Pix" (Pix Cobrança): Valor pago, Dados do recebedor / Para, Valor original, Vencimento. */
function ehPixCobranca(tudo: string, N: string[]) {
  const temValorPago = /valor\s+pago/.test(tudo)
  const temRecebedor = /dados do recebedor/.test(tudo) || N.some((l) => /^para$/.test(l))
  const temMarca = /comprovante do pix/.test(tudo) || /informacao para o pagador/.test(tudo)
  return temValorPago && temRecebedor && temMarca
}

function ehRotuloCampo(n: string) {
  const t = n.replace(/[:.\s]+$/g, '').trim()
  return /^(para|de|nome|cnpj|cpf|cpe|instituicao|banco|agencia|conta|valor(?:\s+(original|pago|a\s+pagar))?|total|vencimento|validade|devedor|recebedor|favorecido|pagador|forma de pagamento|identificacao|informacao|informacoes|dados do|comprovante|id\/?transacao|data e hora|codigo de autenticacao|nome no extrato)$/.test(t)
    || /^(dados do|informacao|informacoes|forma de|identificacao do|codigo de|valor original|nome no extrato|id da transacao|duvidas sobre)\b/.test(t)
}

function proximoConteudo(L: string[], N: string[], de: number, ate: number) {
  for (let i = de; i < ate && i < de + 5; i++) {
    const l = L[i]
    if (!l || ehRotuloCampo(N[i]) || pareceId(l) || linhaBarraStatus(l)) continue
    if (l.length >= 3) return l
  }
}

export function interpretarComprovante(texto: string, opts: OpcoesComprovante = {}): DadosComprovante {
  if (ehCartaoBancario(texto)) {
    const d = lerDetalheCartao(texto)
    const natureza = opts?.natureza ?? 'despesa'
    return {
      tipo: d.pagamento, valor: d.valor, data: d.data, hora: d.hora, favorecido: d.fav,
      descricao: montarDescricaoComprovante(d.pagamento, natureza, d.fav, undefined, d.parcelas),
      pagamento: d.pagamento, natureza, parcelas: d.parcelas,
    }
  }
  const L = texto.split('\n').map((l) => l.trim()).filter(Boolean)
  const N = L.map(sem)
  const tudo = N.join('\n')
  const campo = (re: RegExp, de = 0, ate = L.length): string | undefined => {
    for (let i = de; i < ate; i++) {
      const m = N[i].match(re); if (!m || (m.index ?? 0) > 3) continue
      const resto = L[i].slice((m.index ?? 0) + m[0].length).replace(/^[\s:.-]+/, '').trim()
      if (resto.length >= 2 && !ehRotuloCampo(sem(resto))) return resto
      if (L[i + 1]) return L[i + 1]
    }
  }
  const secao = (re: RegExp) => { const i = N.findIndex((l) => re.test(l) && l.length < 50); return i < 0 ? -1 : i }

  const carteira = ehCarteiraGoogle(tudo)
  const detalhe = ehCarteiraGoogleDetalhe(tudo)
  const det = detalhe ? lerCarteiraDetalhe(L, N, opts.hoje) : undefined
  const recebido = ehPixRecebido(tudo)
  const tedRecebido = ehTransferenciaRecebida(tudo)
  const viaEstab = ehViaEstabelecimento(tudo)
  let tipo: TipoComprovante = 'transferencia'
  if (detalhe) tipo = det?.debito ? 'debito' : 'credito'
  else if (/recarga/.test(tudo)) tipo = 'recarga'
  else if (ehPixCobranca(tudo, N) || /\bpix\b/.test(tudo) || PIX_STATUS.test(tudo) || recebido) tipo = 'pix'
  else if (/boleto|codigo de barras|linha digitavel|pagamento de (conta|convenio|fatura)/.test(tudo)) tipo = 'boleto'
  else if (carteira || COMPRA_CARTAO.test(tudo) || ehMaquininha(tudo) || POS.test(tudo) || /compra no credito|cartao de credito/.test(tudo)) {
    const creditoExplicit = /credito a vista|credito parcelado|venda (no )?credito|compra no credito|cartao de credito/.test(tudo)
    const debitoExplicit = /venda (no )?debito|compra no debito|cartao de debito|(?:^|\n)[\s|]*debito(?:\s+a\s+vista)?(?:\s+(?:r\s*\$.*|onl\b.*|contactless.*))?[\s|]*(?=\n|$)/.test(tudo) || /\bdebito a vista\b/.test(tudo)
    if (!carteira && debitoExplicit && !creditoExplicit) tipo = 'debito'
    else tipo = 'credito'
  }
  else if (BANDEIRA.test(tudo) && /cartao\b/.test(tudo)) tipo = 'credito'
  else if ((BANDEIRA.test(tudo) && /via cliente|sitef|stone/.test(tudo))) tipo = 'credito'
  else if (/compra no debito|cartao de debito|\bdebito\b/.test(tudo) && !/conta debitada/.test(tudo)) tipo = 'debito'

  const parcelamento = extrairParcelamento(tudo)
  const lido = det?.valor ?? extrairValor(L, N, tudo)
  const { parcelas, valor } = tipo === 'credito' ? conciliarParcelamento(parcelamento, lido, tudo) : { parcelas: undefined, valor: lido }
  const lidoDH = extrairDataHora(L, N, tudo, campo, opts.hoje)
  const data = det?.data ?? lidoDH.data, hora = det?.hora ?? lidoDH.hora

  const iOrig = secao(/^(conta debitada|conta de origem|dados da origem|origem|quem pagou|quem enviou|dados do pagad|de|remetente)\b/)
  const iDest = secao(/^(destino|para|recebedor|favorecido|quem recebeu|destinatario|beneficiario|dados do (recebedor|favorecido|beneficiario)|nome no extrato)\b/)
  const iDevedor = secao(/^(devedor)\b/)
  const iInfoPag = secao(/^informacoes do pagament/)
  const fimDest = [iOrig, iDevedor, iInfoPag].filter((i) => i > (iDest >= 0 ? iDest : -1)).sort((a, b) => a - b)[0] ?? L.length
  let favorecido = campo(/^(operadora|recebedor|favorecido|beneficiario|destinatario|quem recebeu|quem enviou|para|de|nome do (recebedor|favorecido|beneficiario|pagador)|empresa|cedente|nome no extrato)\b/)
  if (favorecido && ehRotuloCampo(sem(favorecido))) favorecido = undefined
  if (recebido || tedRecebido) {
    const fimOrig = [iDest, iDevedor, iInfoPag].filter((i) => i > (iOrig >= 0 ? iOrig : -1)).sort((a, b) => a - b)[0] ?? L.length
    const ini = iOrig >= 0 ? iOrig : 0
    favorecido = campo(/^(nome|de|quem enviou|pagador|remetente)\b/, ini, fimOrig)
      ?? proximoConteudo(L, N, ini + (iOrig >= 0 ? 1 : 0), fimOrig)
      ?? favorecido
  } else if (iDest >= 0) {
    favorecido = campo(/^nome\b/, iDest, fimDest)
      ?? proximoConteudo(L, N, iDest + 1, fimDest)
      ?? favorecido
  }
  if (detalhe) favorecido = det?.favorecido ?? favorecido
  else if (carteira) favorecido = nomeCarteira(L, N) ?? favorecido
  else if (ehMaquininha(tudo) || tipo === 'credito') favorecido = nomeMaquininha(L, N) ?? favorecido
  if (tipo === 'pix' && !recebido) favorecido = nomePixDestino(L, N, iOrig, iDest, favorecido)
  if (favorecido) favorecido = limparNomeEstabelecimento(favorecido)

  const docRe = /(\*{3}\.?\d{3}\.?\d{3}-?\*{2}|[\d*•]{3}\.[\d*•]{3}\.[\d*•]{3}-[\d*•]{2}|\d{2}[.\s]*[*•\d]{2,4}[.\s]*[*•\d]*\s*\/\s*\d{4}\s*-\s*[*•\d]{1,2})/
  const trechoDest = (iDest >= 0 ? L.slice(iDest, fimDest) : L.filter((_, i) => iOrig < 0 || i < iOrig)).join('\n')
  const documento = trechoDest.match(docRe)?.[1]
  let instituicao = iDest >= 0 ? campo(/^(instituicao|banco)\b/, iDest, fimDest) : undefined
  if (!instituicao) instituicao = campo(/^(instituicao|banco)\b/, 0, fimDest)

  let bancoPagador = iOrig >= 0 ? campo(/^(banco|instituicao)\b/, iOrig) : undefined
  bancoPagador ??= campo(/^(pago via|instituicao (de origem|do pagador))\b/)
  if (bancoPagador) bancoPagador = limparBanco(bancoPagador)
  if (instituicao) instituicao = limparBanco(instituicao)
  instituicao ??= extrairAdquirente(tudo)
  if (bancoPagador && instituicao && sem(bancoPagador) === sem(instituicao) && iOrig >= 0) {
    const destBanco = campo(/^(banco|instituicao)\b/, 0, iOrig)
    if (destBanco) instituicao = limparBanco(destBanco)
  }

  let idTransacao: string | undefined
  const aut = (tipo === 'credito' || tipo === 'debito') ? texto.match(/\bAUT(?:O|ORIZACAO)?(?:\s+PAG(?:TO)?)?\s*[:.]\s*([A-Z0-9]{4,})/i) : null
  const idc = aut ? undefined : campo(/^(id da transacao|in da transacao|id\/?transacao|identificador|codigo da transacao|id\b|e2e|end ?to ?end|autenticacao|controle)\b/)
  if (idc && /^[A-Za-z0-9:.-]{10,}$/.test(idc.replace(/\s/g, ''))) idTransacao = idc.replace(/\s/g, '')
  if (!idTransacao) { const e2e = texto.replace(/\s/g, '').match(/E\d{8}[A-Za-z0-9]{20,}/); if (e2e) idTransacao = e2e[0] }
  if (aut) idTransacao = aut[1]
  else if (!idTransacao && (tipo === 'credito' || tipo === 'debito')) {
    const aut2 = texto.match(/\bAUT(?:O|ORIZACAO)?\s*[:.]?\s*([A-Z0-9]{4,})/i)
    if (aut2) idTransacao = aut2[1]
  }

  const bandeira = det?.bandeira ?? extrairBandeira(tudo)
  const finalCartao = det?.finalCartao ?? extrairFinalCartao(texto)
  const telefone = texto.match(/\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}/g)?.find((t) => /^\(?\d{2}\)?\s?9/.test(t) && !/^\(?0?800|^\(?300/.test(t))
  const pagamento: FormaPagamento = tipo === 'pix' ? 'pix' : tipo === 'credito' ? 'credito' : 'debito'
  let natureza: NaturezaLancamento = (recebido || tedRecebido || viaEstab) ? 'receita' : 'despesa'
  if (opts?.natureza) natureza = opts.natureza
  const descricao = montarDescricaoComprovante(tipo, natureza, favorecido, tipo === 'recarga' ? telefone : undefined, parcelas)
  return { tipo, valor, data, hora, favorecido, documento, instituicao, telefone: tipo === 'recarga' ? telefone : undefined, bancoPagador, idTransacao, descricao, pagamento, natureza, parcelas, bandeira, finalCartao, endereco: det?.endereco }
}

function extrairValor(L: string[], N: string[], tudo: string): number | undefined {
  type Cand = { v: number; prio: number }
  const candidatos: Cand[] = []
  const add = (v: number | null | undefined, prio: number) => {
    if (v && v > 0 && v < 1e7) candidatos.push({ v, prio })
  }
  const tentar = (s: string | undefined, prio: number) => {
    if (!s || IGNORAR_VALOR.test(sem(s))) return
    const m = s.match(RE_BRL) ?? s.match(RE_DINHEIRO)
    if (!m) return
    add(parseValorBR(m[1] ?? m[0]), prio)
  }
  for (let i = 0; i < L.length; i++) {
    const n = N[i]
    if (/tribut|economiz|desconto|quantidade|itens|subtotal|valor\s+total/.test(n) && !/valor\s+a\s+pagar|valor\s+pago|total\s+a\s+pagar/.test(n)) {
      if (/valor\s+total/.test(n)) {
        const resto = L[i].replace(/^valor\s+total\b/i, '').replace(/^[\s:.-]+/, '').trim()
        for (const cand of [resto, L[i + 1]]) tentar(cand, 20)
      }
      continue
    }
    let prio = 0
    if (/valor\s+a\s+pagar|valor\s+pago|total\s+a\s+pagar/.test(n)) prio = 100
    else if (/^valor\s*:/.test(n) || /\bvalor\s*:\s*\d/.test(n)) prio = 90
    else if (/^valor original\b/.test(n)) continue // nunca usar "Valor original" (pode ser 0,00 ou valor de boleto)
    else if (/^(valor|total)\b/.test(n)) prio = 70
    else continue
    const resto = L[i].replace(/^(valor(\s+(original|a\s+pagar|pago))?|total(\s+a\s+pagar)?)\b/i, '').replace(/^[\s:.-]+/, '').trim()
    for (const cand of [resto, L[i + 1], L[i + 2]]) {
      if (!cand) continue
      if (IGNORAR_VALOR.test(sem(cand))) continue
      if (RE_BRL.test(cand) || RE_DINHEIRO.test(cand)) { tentar(cand, prio); break }
    }
  }
  if (candidatos.length) {
    candidatos.sort((a, b) => b.prio - a.prio || a.v - b.v)
    return candidatos[0].v
  }
  const rs: number[] = []
  for (const m of tudo.matchAll(new RegExp(RE_BRL, 'gi'))) {
    const v = parseValorBR(m[1])
    if (v && v > 0 && v < 1e7) rs.push(v)
  }
  const uniq = [...new Set(rs.map((v) => v.toFixed(2)))]
  if (uniq.length === 1) return Number(uniq[0])
  if (rs.length) return rs[0]
  return undefined
}

function extrairDataHora(L: string[], N: string[], tudo: string, campo: (re: RegExp, de?: number, ate?: number) => string | undefined, hoje?: Date) {
  let data: string | undefined, hora: string | undefined
  const aplicar = (s?: string) => {
    if (!s) return
    const d = parseDataBR(s)
    if (d) data ??= d
    const h = s.match(/\b([01]?\d|2[0-3])\s*[:h.]\s*([0-5]\d)(?::\d{2})?\b/)
      ?? s.match(/\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}\s*[-–T]?\s*([01]?\d|2[0-3])[:h.]([0-5]\d)/)
    if (h) hora ??= `${h[1].padStart(2, '0')}:${h[2]}`
  }
  aplicar(campo(/^(data( e hora)?( da transacao| do pagamento| da compra| da autorizacao)?|autorizacao)\b/))
  const datas: string[] = []
  const datasComHora: string[] = []
  for (let i = 0; i < L.length; i++) {
    const l = L[i]
    const n = N[i] ?? sem(l)
    const prev = i > 0 ? (N[i - 1] ?? sem(L[i - 1])) : ''
    if (/\d{2}\.\d{3}\.\d{3}\/\d{4}/.test(l) || /cnpj|stoneid|aut\s*:/i.test(l)) continue
    if (/^vencimento\b/.test(n) || /^vencimento\b/.test(prev) || /validade apos/.test(n)) continue
    for (const m of l.matchAll(/(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{2,4})(?:\s*(?:[-–T•·|]|as|às)?\s*([01]?\d|2[0-3])[:h.]([0-5]\d))?/g)) {
      const iso = parseDataBR(`${m[1]}/${m[2]}/${m[3]}`); if (!iso) continue
      datas.push(iso)
      if (m[4]) {
        datasComHora.push(iso)
        if (!hora) hora = `${m[4].padStart(2, '0')}:${m[5]}`
      }
    }
    const ext = dataPorExtenso(n, hoje)
    if (ext) {
      datas.push(ext.data)
      if (ext.hora) {
        datasComHora.push(ext.data)
        hora ??= ext.hora
      }
    }
  }
  if (!data) {
    const pref = datasComHora.length ? datasComHora : datas
    if (pref.length) {
      const uniq = [...new Set(pref)]
      data = uniq.length === 1 ? uniq[0] : pref[0]
    }
  }
  if (!data) {
    const md = tudo.match(/(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{2,4})(?:\D{0,12}?(\d{2})\s*[:h.]\s*(\d{2}))?/)
    if (md) { data = parseDataBR(`${md[1]}/${md[2]}/${md[3]}`) ?? undefined; if (md[4]) hora ??= `${md[4]}:${md[5]}` }
  }
  if (!data) {
    const ext = dataPorExtenso(tudo, hoje)
    if (ext) { data = ext.data; if (ext.hora) hora ??= ext.hora }
  }
  if (!hora) {
    for (let i = 0; i < L.length; i++) {
      if (linhaBarraStatus(L[i])) continue
      const h = L[i].match(/\b([01]?\d|2[0-3])\s*[:h.]\s*([0-5]\d)(?::\d{2})?\b/)
      if (h) { hora = `${h[1].padStart(2, '0')}:${h[2]}`; break }
    }
  }
  return { data, hora }
}

const RE_DATA_EXT = /(?:(?:seg|ter|qua|qui|sex|sab|dom)\w*[.,]?\s+)?(\d{1,2})\s*(?:de\s+)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\w*\.?(?:\s*(?:de\s+)?(\d{4}))?(?:\s*[,.]?\s*(?:as|a[s]|-|•|·)\s*([01]?\d|2[0-3])\s*[:h.]\s*([0-5]\d))?/

/** "sábado, 28 de nov., às 09:42", "28 NOV 2026 - 10:30", "28 nov 2026 às 19:01". */
export function dataPorExtenso(texto: string, hoje?: Date): { data: string; hora?: string } | undefined {
  const t = sem(texto)
  const m = t.match(RE_DATA_EXT)
  if (!m) return
  const mes = MESES[m[2]]
  if (!mes) return
  if (Number(m[1]) < 1 || Number(m[1]) > 31) return
  const dia = m[1].padStart(2, '0')
  const ano = m[3] ?? String(anoImplicito(Number(mes), Number(m[1]), hoje))
  const hora = m[4] ? `${m[4].padStart(2, '0')}:${m[5]}` : undefined
  return { data: `${ano}-${mes}-${dia}`, hora }
}

/** Relógio / bateria da barra de status do Android — não é a hora da transação. */
export function linhaBarraStatus(l: string) {
  const n = sem(l).trim()
  if (/\d{1,3}\s*%/.test(n)) return true
  if (/^(?:[01]?\d|2[0-3])[:h.]\d{2}$/.test(n)) return true
  return /^bar+a de status/.test(n)
}

const PULAR_NOME = /^(c6\s?bank|nubank|itau|bradesco|banco|santander|caixa|inter|picpay|pagbank|mercado pago|pix|em andamento|andamento|realizado|codigo|autenticacao|autensacao|id da transacao|in da transacao|chave|cpf|cpe|cnpj|valor|data|identificacao|agencia|conta|comprovante|extrato|nome no extrato|master\s?card|visa\b|elo\b|hipercard|stone|via cliente|sitef|fiserv|autorizacao|caixa|lancamento|total|credito|debito|onl|nfc|si\s*tef|hora|sexta|sabado|domingo|segunda|terca|quarta|quinta|para$|de$|devedor|dados do|informacao|forma de pagamento|duvidas|emissor|proteger sua compra|contato com)/

function pareceId(l: string) {
  const s = l.replace(/\s/g, '')
  return !/\s/.test(l) && s.length >= 10 && /^[A-Za-z0-9-]+$/.test(s) && /\d/.test(s)
}

function nomePixDestino(L: string[], N: string[], iOrig: number, iDest: number, atual?: string): string | undefined {
  if (atual && ehRotuloCampo(sem(atual))) atual = undefined
  if (iDest >= 0 && atual && atual.length >= 3 && !PULAR_NOME.test(sem(atual))) return atual
  const fim = iOrig >= 0 ? iOrig : L.length
  const nomesAntesBanco = (ate: number) => {
    const iBanco = N.findIndex((l, i) => i < ate && /^(banco|instituicao)\s*:/.test(l))
    const nomes: string[] = []
    const ini = iBanco > 0 ? Math.max(0, iBanco - 4) : 0
    const fimNomes = iBanco > 0 ? iBanco : ate
    for (let i = ini; i < fimNomes; i++) {
      const n = N[i], l = L[i]
      if (PULAR_NOME.test(n) || linhaBarraStatus(l)) continue
      if (/banco\s*:/.test(n) || /r\s*[s$]/.test(n) || /\d{2}\s*[/-]\s*\d{2}\s*[/-]/.test(n)) continue
      if (pareceId(l) || /^\d[\d\s.,/*-]*$/.test(l)) continue
      if (/[a-zà-ú]{3,}/i.test(l) && l.length >= 4 && l.length < 80) nomes.push(l.replace(/^[\s•\-_|]+/, '').trim())
    }
    return nomes.filter((s) => s.replace(/[^A-Za-zÀ-ú]/g, '').length >= 6)
  }
  const antes = nomesAntesBanco(fim)
  if (antes.length) return antes[antes.length - 1]
  return atual
}

function nomeMaquininha(L: string[], N: string[]): string | undefined {
  const skip = /stone|via (do )?(cliente|estabelecimento)|mastercard|mastercar|visa\b|elo\b|hipercard|amex|diners|credito|debito|nfc|sitef|fiserv|autorizacao|caixa|lancamento|total|doc[:;]|aut[:;]|auto[:;]|sc[:;]|onl|cnpj|\d{2}[.,]\d{3}|nome no extrato|id da transacao|cartao virtual|proteger sua compra|duvidas sobre|contato com o emissor|google (wallet|pay)|compra aprovada|final\s*[•*.]|nubank|itau|bradesco|santander|\binter\b|picpay|pagbank|mercado pago|c6\s?bank|voce (pagou|enviou|recebeu)|\bcielo\b|\bgetnet\b|\bsumup\b|pagseguro|moderninha|infinitepay|safrapay|sicredi|\bton\b|\brede\b|\bpoint\b|\bnsu\b|^valor\b|^aut\b|^auto\b|^doc\b|^cv\b|\br\s*[s$](?=\s*\d)|favorecido|^(compra|venda|pagamento)\b|\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{2,4}|^parcel|aprovad|^ec\b|^id\b|^sn\b|^rrn\b|comprovante|estabelecimento|endereco|^(rua|r\.|av\.|avenida|alameda|travessa|al\.|rodovia|estrada|cep|praca)\b/
  const nomes: string[] = []
  for (let i = 0; i < Math.min(L.length, 20); i++) {
    if (skip.test(N[i]) || linhaBarraStatus(L[i])) continue
    if (/^[\d\s.,/:*#%-]+$/.test(L[i])) continue
    if (/[-–]\s*[a-z]{2}$/.test(N[i]) || /\/\s*[a-z]{2}$/.test(N[i])) continue // CIDADE - SP
    if (/^(rua|r\.|av\.?|avenida|alameda|travessa|al\.|rodovia|estrada|cep|praca)\b/.test(N[i])) continue
    if (/transacao aprovada|aprovada|uso de senha|^aid\b|^arqc\b|^term\b|^ec\b/.test(N[i])) continue
    if (!/[A-Za-zÀ-ú]{3,}/.test(L[i]) || L[i].length < 4 || L[i].length > 60) continue
    const limpo = L[i].replace(/^[^\p{L}]+/gu, '').replace(/[^\p{L}\d &.'*-]+$/gu, '').trim()
    if (limpo.length >= 4) nomes.push(limpo)
  }
  const juridico = nomes.filter((s) => /ltda|eireli|\bme\b|s\/?a\b|comercio/i.test(sem(s)))
  if (juridico.length) return juridico[0]
  if (nomes.length >= 2) return nomes[1]
  return nomes[0]
}

function nomeCarteira(L: string[], N: string[]): string | undefined {
  const i = N.findIndex((n) => /^nome no extrato/.test(n))
  if (i >= 0) {
    const resto = L[i].replace(/nome no extrato/i, '').replace(/^[\s:.-]+/, '').trim()
    if (resto.length >= 3) return resto
    const prox = proximoConteudo(L, N, i + 1, Math.min(L.length, i + 4))
    if (prox) return prox
  }
  return nomeMaquininha(L, N)
}

export interface Parcelamento {
  parcelas: number
  /** Valor de cada parcela impresso no comprovante ("3X SEM JUROS DE R$ 262,84"), quando existe. */
  valorParcela?: number
  /** A linha diz "parcelado/parcelas/juros/crédito"? Sem isso, "3x R$ 5,99" pode ser só a quantidade de um item. */
  confirmado: boolean
  /** "3X COM JUROS": o valor da parcela já embute os juros. */
  comJuros: boolean
}

const RE_VALOR_LINHA = /(\d{1,3}(?:[.\s]\d{3})*[,.]\d{2})(?!\d)/g
const lerValorLinha = (s: string) => {
  const todos = [...s.matchAll(RE_VALOR_LINHA)].map((m) => parseValorBR(m[1])).filter((v): v is number => !!v && v > 0)
  return todos.length ? todos[todos.length - 1] : undefined
}
const entreParcelas = (n: number) => Number.isInteger(n) && n >= 2 && n <= 24

/**
 * Lê "3X SEM JUROS DE R$ 262,84", "PARCELADO LOJA 3X", "CREDITO PARC 3X", "PARC: 3X", "3 PARCELAS",
 * "PARCELADO EM 3", "QTD PARCELAS: 03", "3x de R$ 50,00"... Ignora "1X"/à vista e quantidades de itens.
 */
export function extrairParcelamento(texto: string): Parcelamento | undefined {
  const t = sem(texto).replace(/[×✕✖]/g, 'x')
  if (/\ba vista\b/.test(t) && !/parcelad|parcelas|\b\d{1,2}\s*x\s*(sem|com)\s+juros/.test(t)) return undefined
  const linhas = t.split('\n').map((l) => l.replace(/[|+_=]+/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const achados: Parcelamento[] = []
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i]
    const comJuros = /\bcom juros\b/.test(l) || /\bjuros do emissor\b/.test(l)
    const kw = /parcel|\bparc\b|\bparc[.:]|juros|\bcred(?:ito)?\b/.test(l)
    const forte = /parcel|\bparc\b|\bparc[.:]|juros/.test(l)
    const valorProx = () => {
      const prox = linhas[i + 1]
      // só quando a linha termina em "... DE" (o valor desceu para a linha de baixo)
      return /\b(?:de|x)$/.test(l) && prox && /^(?:r\s*[s$]\s*)?\d{1,3}(?:[.\s]\d{3})*[,.]\d{2}$/.test(prox) ? lerValorLinha(prox) : undefined
    }
    // "3X SEM JUROS DE R$ 262,84", "CREDITO 2X", "PARC: 3X", "3 X"
    for (const m of l.matchAll(/(?<![\d,./-])0?(\d{1,2})\s*x(?![a-z0-9])\s*(.*)$/g)) {
      const n = Number(m[1])
      if (!entreParcelas(n)) continue
      const resto = m[2] ?? ''
      const valorImediato = /^(?:de\s+)?(?:r\s*[s$]\s*)?\d{1,3}(?:[.\s]\d{3})*[,.]\d{2}(?!\d)/.test(resto)
      const valorParcela = (kw || valorImediato ? lerValorLinha(resto) : undefined) ?? valorProx()
      if (kw || valorImediato) achados.push({ parcelas: n, valorParcela, confirmado: kw, comJuros })
      break
    }
    // "3 PARCELAS", "em 12 parcelas"
    const mp = l.match(/(?<![\d,./-])0?(\d{1,2})\s*parcelas?\b/)
    if (mp && entreParcelas(Number(mp[1]))) achados.push({ parcelas: Number(mp[1]), valorParcela: lerValorLinha(l.slice((mp.index ?? 0) + mp[0].length)) ?? valorProx(), confirmado: true, comJuros })
    // "PARCELADO EM 3", "PARCELAS: 03", "QTD PARCELAS 3", "PARCELADO LOJA 03"
    const mq = l.match(/\b(?:parcelas|parcelado|parcelamento|parc)\b[a-z\s.]{0,22}?[:.-]?\s*(?:em\s+)?0?(\d{1,2})(?![\d,./])\b/)
    if (mq && entreParcelas(Number(mq[1])) && forte) achados.push({ parcelas: Number(mq[1]), valorParcela: undefined, confirmado: true, comJuros })
  }
  if (!achados.length) return undefined
  // Prefere o achado que traz o valor da parcela; depois o confirmado por palavra-chave.
  const melhor = achados.find((a) => a.valorParcela != null && a.confirmado) ?? achados.find((a) => a.valorParcela != null)
    ?? achados.find((a) => a.confirmado) ?? achados[0]
  // "CREDITO PARCELADO 3X" numa linha e "3X R$ 100,00" na outra descrevem o mesmo parcelamento
  const mesmos = achados.filter((a) => a.parcelas === melhor.parcelas)
  return { ...melhor, confirmado: mesmos.some((a) => a.confirmado), comJuros: mesmos.some((a) => a.comJuros) && !/sem juros/.test(t) }
}

export function extrairParcelas(texto: string): number | undefined {
  return extrairParcelamento(texto)?.parcelas
}

/**
 * Casa o parcelamento com o valor lido: o comprovante imprime o TOTAL ("CRÉDITO R$ 788,53") e a parcela
 * ("3X SEM JUROS DE R$ 262,84"). O lançamento guarda o total; a parcela só confirma a leitura.
 */
function conciliarParcelamento(parc: Parcelamento | undefined, valor: number | undefined, tudo: string): { parcelas?: number; valor?: number } {
  if (!parc) return { valor }
  const { parcelas: n, valorParcela: p } = parc
  if (p == null) return { parcelas: n, valor }
  const soma = Math.round(n * p * 100) / 100
  const tol = n * 0.01 + 0.005
  const bate = (v?: number) => v != null && Math.abs(v - soma) <= tol
  if (bate(valor)) return { parcelas: n, valor }
  const candidatos = [...tudo.matchAll(new RegExp(RE_BRL, 'gi'))].map((m) => parseValorBR(m[1])).filter((v): v is number => !!v)
  const total = candidatos.find(bate)
  if (total) return { parcelas: n, valor: total }
  // valor lido é o da própria parcela, ou não há total impresso: usa n × parcela
  if (valor == null || Math.abs(valor - p) <= 0.005) return { parcelas: n, valor: soma }
  // "3X COM JUROS DE R$ …": a fatura recebe n × parcela, que passa do valor da compra
  if (parc.comJuros && soma > valor && soma <= valor * 1.5) return { parcelas: n, valor: soma }
  // valor da parcela não bate com nada: só mantém o parcelamento se o texto diz que é parcelado
  return { parcelas: parc.confirmado ? n : undefined, valor }
}

export function extrairBandeira(texto: string): string | undefined {
  const t = sem(texto)
  if (/hipercard/.test(t)) return 'Hipercard'
  if (/amex|american express/.test(t)) return 'Amex'
  if (/diners/.test(t)) return 'Diners'
  if (/\belo\b/.test(t)) return 'Elo'
  if (/mastercard|master\s?card|mastercar/.test(t)) return 'Mastercard'
  if (/\bvisa\b|\bvlsa\b|\bv1sa\b|\bvis0\b/.test(t)) return 'Visa'
}

export function extrairFinalCartao(texto: string): string | undefined {
  const m = texto.match(/\*{4,}\s*(\d{4})/)
    || texto.match(/\bfinal\s*[•*.]{0,4}\s*(\d{4})\b/i)
    || texto.match(/\bxxxx\s*(\d{4})\b/i)
    || texto.match(/(?:cartao|card)\s+[•*.x]{2,}\s*(\d{4})\b/i)
  return m?.[1]
}

export function extrairAdquirente(texto: string): string | undefined {
  const t = sem(texto)
  const pares: [RegExp, string][] = [
    [/pagseguro|moderninha/, 'PagBank'],
    [/mercado pago point/, 'Mercado Pago Point'],
    [/infinitepay/, 'InfinitePay'],
    [/safrapay|safra pay/, 'SafraPay'],
    [/\bsicredi\b/, 'Sicredi'],
    [/\bgetnet\b/, 'Getnet'],
    [/\bcielo\b/, 'Cielo'],
    [/\bsumup\b/, 'SumUp'],
    [/(?:^|\n)\s*(?:via (?:do )?(?:cliente|estabelecimento)\s+)?ton\s*$/m, 'Ton'],
    [/\bstone\b|stoneid/, 'Stone'],
    [/(?:^|\n)\s*rede\s*$|e-rede|\brede\b.*via |via .*\brede\b/m, 'Rede'],
  ]
  for (const [re, nome] of pares) if (re.test(t)) return nome
}
