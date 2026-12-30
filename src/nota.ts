import { abrirImagem, canvas as novoCanvas, esticarContraste, normalizarIluminacao, paraCinza, pareceFotoDeCamera, recortarPapel, regiaoTopoPrint } from './fotoPreparo'
import { db, type ItemNota } from './db'
import { ehCartaoBancario, ehCarteiraGoogleDetalhe, ehComprovante, interpretarComprovante, type DadosComprovante, type OpcoesComprovante } from './comprovante'
import { lerDetalheCartao, pagamentoDetalheCartao, pareceDetalheBanco } from './cartaoDetalhe'
import { aplicarSefaz, consultarNfceSefaz, ocrSpaceFallback, ultimoErroSefaz } from './nfceApi'
import { cnpjValido, formatarCNPJ, parseDataBR, parseValorBR } from './utils'
import { detectarPDF, prepararPDFParaAnalise } from './pdf'

export interface DadosNota {
  estabelecimento?: string; razaoSocial?: string; cnpj?: string; endereco?: string; cnae?: string
  data?: string; total?: number; itens: ItemNota[]; chave?: string; url?: string
  pagamento?: FormaPagamento; hora?: string
  comprovante?: DadosComprovante // preenchido quando a foto é um comprovante bancário
  fontes: string[] // de onde veio cada informação (QR, OCR, BrasilAPI)
  aviso?: string // explica o que não deu certo na leitura (mostrado na revisão)
}

export type FormaPagamento = 'credito' | 'debito' | 'pix' | 'dinheiro' | 'outro'
const TPAG: Record<string, FormaPagamento> = { '01': 'dinheiro', '02': 'outro', '03': 'credito', '04': 'debito', '05': 'credito', '10': 'outro', '11': 'outro', '12': 'outro', '13': 'outro', '15': 'outro', '16': 'outro', '17': 'pix', '18': 'outro', '19': 'outro', '90': 'outro', '99': 'outro' }
/** Detecta a forma de pagamento no texto do cupom (prioriza o bloco "FORMA DE PAGAMENTO"). */
export function detectarPagamento(texto: string): FormaPagamento | undefined {
  const norm = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const i = norm.search(/forma\s*(de)?\s*pagamento|forma\s*pagto/)
  const trecho = i >= 0 ? norm.slice(i, i + 400) : norm
  const tp = trecho.match(/tpag\D{0,3}(\d{2})/)?.[1]; if (tp && TPAG[tp]) return TPAG[tp]
  const testes: [RegExp, FormaPagamento][] = [
    [/cart\w*\s*(de)?\s*cred|cred[i1l]to|master\s?card|visa|elo\b|amex|hipercard|diners/, 'credito'],
    [/cart\w*\s*(de)?\s*deb|deb[i1l]to|maestro|electron/, 'debito'],
    [/\bpix\b/, 'pix'],
    [/dinheiro|especie/, 'dinheiro'],
  ]
  for (const [re, f] of testes) if (re.test(trecho)) return f
  if (i >= 0) for (const [re, f] of testes) if (re.test(norm)) return f
  if (!/nfc-?e|documento auxiliar|nota fiscal|chave de acesso|consumidor final/.test(norm)) return pagamentoDetalheCartao(texto)
  return undefined
}

/* ---------- QR Code da NFC-e ---------- */
async function rotacionarBitmap(bmp: ImageBitmap, graus: 0 | 90 | 180 | 270): Promise<ImageBitmap> {
  if (graus === 0) return bmp
  const rad = (graus * Math.PI) / 180
  const trocar = graus === 90 || graus === 270
  const c = document.createElement('canvas')
  c.width = trocar ? bmp.height : bmp.width
  c.height = trocar ? bmp.width : bmp.height
  const ctx = c.getContext('2d')!
  ctx.translate(c.width / 2, c.height / 2)
  ctx.rotate(rad)
  ctx.drawImage(bmp, -bmp.width / 2, -bmp.height / 2)
  return createImageBitmap(c)
}

/** QR da NFC-e: leitor nativo → ZXing (wasm) → jsQR, com escalas, recorte e pedaços da foto. */
export async function lerQRCode(img: Blob): Promise<string | null> {
  const { lerQRCodeFoto } = await import('./qrLeitura') // carrega o leitor (wasm) só quando precisa
  return lerQRCodeFoto(img)
}

/** Interpreta a URL do QR da NFC-e (versões 1, 2 e 3). */
export function interpretarQR(url: string): Partial<DadosNota> {
  const out: Partial<DadosNota> = { url }
  const chave = (url.match(/(?:\d[\s]?){44}/)?.[0] ?? '').replace(/\D/g, '')
  if (chave.length === 44) out.chave = chave
  let p = ''
  try { p = new URL(url).searchParams.get('p') ?? '' } catch { p = url.match(/[?&]p=([^&]+)/)?.[1] ?? '' }
  const partes = decodeURIComponent(p).split('|')
  // v2/v3 offline: chave|versao|amb|dia|vNF|digVal|idCSC|hash  (online tem só 5 partes)
  if (partes.length >= 7) {
    const v = parseValorBR(partes[4]); if (v) out.total = v
    if (out.chave && /^\d{1,2}$/.test(partes[3])) out.data = `20${out.chave.slice(2, 4)}-${out.chave.slice(4, 6)}-${partes[3].padStart(2, '0')}`
  }
  // v1: ...&chNFe=...&dhEmi=<hex>&vNF=...
  const vNF = url.match(/vNF=([\d.]+)/i)?.[1]; if (vNF) out.total = parseFloat(vNF)
  const dh = url.match(/dhEmi=([0-9a-f]+)/i)?.[1]
  if (dh) { try { const s = dh.match(/../g)!.map((h) => String.fromCharCode(parseInt(h, 16))).join(''); const d = parseDataBR(s); if (d) out.data = d; const h = s.match(/T(\d{2}):(\d{2})/); if (h) out.hora = `${h[1]}:${h[2]}` } catch { /* ignora */ } }
  return out
}

/**
 * Confere a data lida (foto/OCR) com o ano e o mês gravados na chave de acesso da NFC-e (posições 3–6: AAMM).
 * Quando a SEFAZ não responde, a data vem só do OCR, que pode confundir dígitos do ano (ex.: "2026" lido "2028").
 * Se o ano/mês da data não batem com a chave, usa o ano e o mês da chave e mantém o dia lido.
 */
export function corrigirDataPelaChave(data: string | undefined, chave: string | undefined): string | undefined {
  if (!data || !chave || !chaveValida(chave)) return data
  const ano = 2000 + Number(chave.slice(2, 4))
  const mes = Number(chave.slice(4, 6))
  if (mes < 1 || mes > 12) return data
  const m = data.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return data
  if (Number(m[1]) === ano && Number(m[2]) === mes) return data
  const ultimoDia = new Date(ano, mes, 0).getDate()
  const dia = Math.min(Math.max(Number(m[3]), 1), ultimoDia)
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

/** Dígito verificador (mód. 11) da chave de acesso de 44 dígitos. */
export function chaveValida(c: string) {
  if (!/^\d{44}$/.test(c)) return false
  let s = 0, p = 2; for (let i = 42; i >= 0; i--) { s += +c[i] * p; p = p === 9 ? 2 : p + 1 }
  const r = s % 11; return (r < 2 ? 0 : 11 - r) === +c[43] && cnpjValido(c.slice(6, 20)) && /^(1[1-7]|2[1-9]|3[1-35]|4[1-3]|5[0-3])$/.test(c.slice(0, 2))
}
// confusões comuns do OCR em cupons térmicos
const TROCAS: Record<string, string> = { '0': '68', '6': '058', '8': '0369', '3': '8', '5': '6', '1': '7', '7': '1', '9': '8' }
/** Tenta corrigir um CNPJ lido errado trocando 1 dígito; só aceita se houver uma única correção válida. */
export function corrigirCNPJ(c: string): string | undefined {
  if (cnpjValido(c)) return c
  const ok = new Set<string>()
  for (let i = 0; i < 14; i++) for (const t of TROCAS[c[i]] ?? '') { const n = c.slice(0, i) + t + c.slice(i + 1); if (cnpjValido(n)) ok.add(n) }
  return ok.size === 1 ? [...ok][0] : undefined
}

export const cnpjDaChave = (chave: string) => chave.slice(6, 20)

/* ---------- BrasilAPI (CNPJ) com cache local ---------- */
export async function consultarCNPJ(cnpj: string): Promise<any | null> {
  const c = cnpj.replace(/\D/g, '')
  const cache = await db.cnpjCache.get(c)
  if (cache) return cache.dados
  try {
    const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${c}`)
    if (!r.ok) return null
    const dados = await r.json()
    await db.cnpjCache.put({ cnpj: c, dados, ts: Date.now() })
    return dados
  } catch { return null }
}
const titulo = (s: string) => s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_m, a, b) => a + b.toUpperCase())
export function resumoCNPJ(d: any) {
  const end = [d.descricao_tipo_de_logradouro, d.logradouro].filter(Boolean).join(' ')
  const endereco = [end && `${end}${d.numero ? ', ' + d.numero : ''}`, d.bairro, d.municipio].filter(Boolean).join(' - ')
  return { estabelecimento: titulo(d.nome_fantasia || d.razao_social || ''), razaoSocial: d.razao_social, endereco: titulo(endereco) + (d.uf ? `/${d.uf}` : ''), cnae: String(d.cnae_fiscal ?? ''), cnaeDescricao: d.cnae_fiscal_descricao }
}

/* ---------- OCR (tesseract.js, português) ---------- */
const RE_TOTAL_LINHA = /(valor\s+(total|a\s+pagar|pago)|total\s*(r\$|a\s+pagar)?|vl\.?\s*total|^valor\s*:)/i

/** Pontua qualidade estrutural do texto OCR (orientação / retry). */
export function pontuarTextoOCR(texto: string): number {
  const t = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  let s = 0
  if (/nfc-?e|documento auxiliar|chave de acesso|nota fiscal|consumidor/.test(t)) s += 50
  if (/cnpj/.test(t)) s += 20
  if (/valor\s+a\s+pagar|valor\s+pago|total\s+a\s+pagar/.test(t)) s += 40
  else if (/valor\s+total|total\s*r\$|^valor\s*:/.test(t)) s += 20
  if (/\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}/.test(t)) s += 15
  if (/forma\s*(de)?\s*pagamento|cartao|mastercard|visa|\bpix\b|comprovante|nome no extrato/.test(t)) s += 10
  if (/\d{1,2}\s*(de\s+)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)/.test(t)) s += 10
  if (/\d{2}[.,\s]?\d{3}[.,\s]?\d{3}\s?[/|l1i]\s?\d{4}/.test(t)) s += 15
  const letras = (texto.match(/[A-Za-zÀ-ú]/g) || []).length
  s += Math.min(40, Math.floor(letras / 25))
  return s
}

export async function executarOCR(img: Blob, progresso?: (p: number) => void): Promise<string> {
  const { createWorker, PSM } = await import('tesseract.js')
  const bmp0 = await abrirImagem(img)
  const worker = await createWorker('por', 1, { logger: (m: any) => m.status === 'recognizing text' && progresso?.(m.progress) })
  try {
    if (pareceFotoDeCamera(bmp0.width, bmp0.height)) {
      const t = await ocrFotoDeCamera(worker, PSM, bmp0)
      if (t) return t
    }
    let melhor = '', melhorPts = -1
    // 0° primeiro; se fraco, tenta 180° (foto invertida) e depois 90°/270°
    for (const graus of [0, 180, 90, 270] as const) {
      const bmp = await rotacionarBitmap(bmp0, graus)
      const { blob, captura } = await preprocessarBitmap(bmp)
      if (captura) await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_COLUMN })
      else await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO })
      const { data } = await worker.recognize(blob)
      let texto = data.text || ''
      if (captura && bmp.height > 2200) {
        const partes = await ocrEmFatias(worker, bmp)
        if (pontuarTextoOCR(partes) > pontuarTextoOCR(texto)) texto = partes
      }
      const pts = pontuarTextoOCR(texto) + pontosCartaoBancario(texto)
      if (pts > melhorPts) { melhor = texto; melhorPts = pts }
      // texto estruturado o bastante: não gasta OCR nas outras orientações
      if (melhorPts >= 90) break
      // 90/270 só se 0° e 180° falharam de verdade
      if (graus === 180 && melhorPts >= 55) break
    }
    return await complementarComTopo(worker, PSM, bmp0, melhor)
  } finally { await worker.terminate() }
}

/**
 * Foto de celular: recorta o cupom (tira a mesa), endireita, amplia/reduz para ~1400 px de largura,
 * remove sombra e lê como um bloco único (mantém descrição e preço na mesma linha).
 * Devolve '' se não conseguir texto bom (o fluxo antigo tenta em seguida).
 */
async function ocrFotoDeCamera(worker: any, PSM: any, bmp0: ImageBitmap): Promise<string> {
  const base: HTMLCanvasElement | ImageBitmap = recortarPapel(bmp0) ?? bmp0
  const deitado = base.width > base.height * 1.15
  const ordem: (0 | 90 | 180 | 270)[] = deitado ? [90, 270, 0, 180] : [0, 180, 90, 270]
  let melhor = '', melhorPts = -1
  for (const graus of ordem) {
    const blob = await prepararFotoOcr(base, graus)
    for (const psm of [PSM.SINGLE_BLOCK, PSM.SINGLE_COLUMN]) {
      await worker.setParameters({ tessedit_pageseg_mode: psm, preserve_interword_spaces: '1' })
      const { data } = await worker.recognize(blob)
      const texto = data.text || ''
      const pts = pontuarTextoOCR(texto)
      if (pts > melhorPts) { melhor = texto; melhorPts = pts }
      if (melhorPts >= 120) return melhor
      if (pts < 40) break // orientação errada: nem tenta o outro modo
    }
    if (melhorPts >= 90) return melhor
  }
  return melhorPts >= 40 ? melhor : ''
}

async function prepararFotoOcr(fonte: HTMLCanvasElement | ImageBitmap, graus: 0 | 90 | 180 | 270): Promise<Blob> {
  const trocar = graus === 90 || graus === 270
  const larg = trocar ? fonte.height : fonte.width, alt = trocar ? fonte.width : fonte.height
  let k = Math.min(3, Math.max(0.25, 1400 / larg))
  if (alt * k > 6000) k = Math.max(900 / larg, 6000 / alt)
  const c = novoCanvas(larg * k, alt * k)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
  ctx.translate(c.width / 2, c.height / 2); ctx.rotate(graus * Math.PI / 180); ctx.scale(k, k)
  ctx.drawImage(fonte, -fonte.width / 2, -fonte.height / 2)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  const d = ctx.getImageData(0, 0, c.width, c.height)
  let g = paraCinza(d.data, c.width, c.height)
  inverterSeEscuro(g)
  g = normalizarIluminacao(g, c.width, c.height)
  esticarContraste(g, 0.5)
  for (let i = 0, p = 0; p < g.length; i += 4, p++) d.data[i] = d.data[i + 1] = d.data[i + 2] = g[p]
  ctx.putImageData(d, 0, 0)
  return new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'))
}

async function ocrEmFatias(worker: { recognize: (b: Blob) => Promise<{ data: { text: string } }> }, bmp: ImageBitmap): Promise<string> {
  const fatiaH = Math.min(1800, Math.max(900, Math.floor(bmp.height / 3)))
  const overlap = 120
  const textos: string[] = []
  for (let y = 0; y < bmp.height; y += fatiaH - overlap) {
    const h = Math.min(fatiaH, bmp.height - y)
    if (h < 80) break
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = h
    c.getContext('2d')!.drawImage(bmp, 0, y, bmp.width, h, 0, 0, bmp.width, h)
    const { blob } = await preprocessarBitmap(await createImageBitmap(c), true)
    const { data } = await worker.recognize(blob)
    if (data.text?.trim()) textos.push(data.text.trim())
    if (y + h >= bmp.height) break
  }
  return textos.join('\n')
}

const RE_TEM_VALOR = /(?<![\w,.])r\s*[s$5§]\s*[$§]?\s*\d{1,3}(?:[.\s]\d{3})*[,.]\d{2}(?!\d)/i

/** Pré-processamento do recorte do topo (puro, testável): inverte se escuro e estica o contraste. */
export function prepararCinzaTopo(gray: Uint8ClampedArray) {
  inverterSeEscuro(gray)
  esticarContraste(gray, 0.5)
  return gray
}

function pontosCartaoBancario(texto: string) {
  if (!ehCartaoBancario(texto)) return 0
  const d = lerDetalheCartao(texto)
  return (d.valor != null ? 30 : 0) + (d.fav ? 20 : 0) + (d.data && d.hora ? 20 : 0) + (pagamentoDetalheCartao(texto) ? 20 : 0)
}

/**
 * Detalhe de compra em app bancário escuro: inverte, uniformiza os fundos e engrossa levemente
 * os traços finos, sem apagar os pixels mais claros do texto (sem corte por percentil).
 */
export function prepararCinzaCartao(original: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const g = new Uint8ClampedArray(original)
  const escuro = deveInverterOcr(mediaCinza(g))
  if (!escuro) { inverterSeEscuro(g); return g }
  // Fundo de cada linha: o cabeçalho cinza e o corpo preto ficam ambos claros depois do ajuste.
  for (let y = 0; y < h; y++) {
    const inicio = y * w
    let fundo = 0
    // Histograma simplificado por amostras; a mediana representa o fundo da linha.
    const amostras: number[] = []
    for (let x = 0; x < w; x += Math.max(1, Math.floor(w / 64))) amostras.push(original[inicio + x])
    amostras.sort((a, b) => a - b)
    fundo = amostras[Math.floor(amostras.length / 2)] ?? 0
    for (let x = 0; x < w; x++) {
      const p = inicio + x
      const contraste = (original[p] - fundo - 12) / Math.max(1, 235 - fundo - 12)
      g[p] = 255 - Math.round(255 * Math.max(0, Math.min(1, contraste * 1.35)))
    }
  }
  const out = new Uint8ClampedArray(g)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x
      const vizinho = Math.min(g[p - 1], g[p + 1], g[p - w], g[p + w])
      out[p] = Math.min(g[p], Math.round(g[p] * 0.5 + vizinho * 0.5))
    }
  }
  return out
}

async function complementarCartaoBancario(worker: any, PSM: any, bmp: ImageBitmap, texto: string): Promise<string> {
  const reg = regiaoTopoPrint(bmp.width, bmp.height)
  if (!reg) return texto
  try {
    const c = novoCanvas(bmp.width * reg.k, reg.h * reg.k)
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bmp, 0, reg.y, bmp.width, reg.h, 0, 0, c.width, c.height)
    const dados = ctx.getImageData(0, 0, c.width, c.height)
    const g = prepararCinzaCartao(paraCinza(dados.data, c.width, c.height), c.width, c.height)
    for (let i = 0, p = 0; p < g.length; i += 4, p++) dados.data[i] = dados.data[i + 1] = dados.data[i + 2] = g[p]
    ctx.putImageData(dados, 0, 0)
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'))
    let combinado = texto
    for (const psm of [PSM.SINGLE_BLOCK, PSM.SPARSE_TEXT]) {
      await worker.setParameters({ tessedit_pageseg_mode: psm })
      const { data } = await worker.recognize(blob)
      const topo = String(data.text || '').trim()
      const novo = lerDetalheCartao(topo)
      if (topo) {
        // O recorte ampliado tem prioridade; a imagem inteira completa os campos que faltarem.
        const candidato = [topo, texto].join('\n')
        const antes = lerDetalheCartao(texto)
        if ((novo.valor != null || antes.valor == null) && ehCartaoBancario(candidato)) {
          const juntos = lerDetalheCartao(candidato)
          if ((!antes.fav || juntos.fav) && (!antes.data || juntos.data)) combinado = candidato
        }
      }
      const atual = lerDetalheCartao(combinado)
      if (atual.valor != null && atual.fav && atual.data && atual.hora) break
    }
    return combinado
  } catch (e) { console.warn('OCR do detalhe do cartão falhou', e); return texto }
}

/**
 * Print do Google Carteira (ou print que virou comprovante sem valor): o valor grande e o nome da loja ficam no topo,
 * acima do mapa. Relê só o TOPO, ampliado e com alto contraste, e põe esse texto na frente do texto da imagem inteira.
 */
async function complementarComTopo(worker: any, PSM: any, bmp: ImageBitmap, texto: string): Promise<string> {
  try {
    if (ehCartaoBancario(texto)) return await complementarCartaoBancario(worker, PSM, bmp, texto)
    if (!ehComprovante(texto) && pareceDetalheBanco(texto) && regiaoTopoPrint(bmp.width, bmp.height)) {
      return await complementarCartaoBancario(worker, PSM, bmp, texto)
    }
    const reg = regiaoTopoPrint(bmp.width, bmp.height)
    if (!reg) return texto
    if (!(ehCarteiraGoogleDetalhe(texto) || (ehComprovante(texto) && !RE_TEM_VALOR.test(texto)))) return texto
    const c = novoCanvas(bmp.width * reg.k, reg.h * reg.k)
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bmp, 0, reg.y, bmp.width, reg.h, 0, 0, c.width, c.height)
    const d = ctx.getImageData(0, 0, c.width, c.height)
    const g = prepararCinzaTopo(paraCinza(d.data, c.width, c.height))
    for (let i = 0, p = 0; p < g.length; i += 4, p++) d.data[i] = d.data[i + 1] = d.data[i + 2] = g[p]
    ctx.putImageData(d, 0, 0)
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'))
    let topo = ''
    for (const psm of [PSM.AUTO, PSM.SINGLE_BLOCK]) {
      await worker.setParameters({ tessedit_pageseg_mode: psm })
      const { data } = await worker.recognize(blob)
      topo = data.text || ''
      if (RE_TEM_VALOR.test(topo)) break
    }
    let valorLinha = ''
    if (!RE_TEM_VALOR.test(topo)) {
      // última tentativa: só dígitos e símbolo de real
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, tessedit_char_whitelist: 'R$S0123456789,. ' })
      const { data } = await worker.recognize(blob)
      await worker.setParameters({ tessedit_char_whitelist: '' })
      valorLinha = (data.text || '').split('\n').find((l: string) => RE_TEM_VALOR.test(l)) ?? ''
    }
    if (!RE_TEM_VALOR.test(topo) && !valorLinha) return texto
    return [topo.trim(), valorLinha.trim(), texto].filter(Boolean).join('\n')
  } catch (e) { console.warn('OCR do topo falhou', e); return texto }
}

/** Média abaixo deste limiar (0–255) indica print em modo escuro; o Tesseract lê melhor texto escuro em fundo claro. */
export const LIMIAR_INVERSAO_OCR = 110
export function mediaCinza(gray: ArrayLike<number>) {
  let s = 0
  for (let i = 0; i < gray.length; i++) s += gray[i]
  return s / Math.max(1, gray.length)
}
export function deveInverterOcr(media: number) {
  return media < LIMIAR_INVERSAO_OCR
}
/** Inverte o cinza quando a imagem é predominantemente escura (Wallet / app em tema escuro). */
export function inverterSeEscuro(gray: Uint8ClampedArray) {
  if (!deveInverterOcr(mediaCinza(gray))) return gray
  for (let i = 0; i < gray.length; i++) gray[i] = 255 - gray[i]
  return gray
}

/** Captura estreita/alta (app bancário) vs foto de cupom térmico: escalas e contraste diferentes. */
function autoContraste(gray: Uint8ClampedArray, cutoffPct: number) {
  const hist = new Array(256).fill(0)
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++
  const n = gray.length, cut = Math.floor(n * cutoffPct / 100)
  let lo = 0, acc = 0; while (lo < 255 && acc < cut) acc += hist[lo++]
  let hi = 255; acc = 0; while (hi > lo && acc < cut) acc += hist[hi--]
  const span = Math.max(1, hi - lo)
  for (let i = 0; i < gray.length; i++) gray[i] = Math.max(0, Math.min(255, Math.round((gray[i] - lo) * 255 / span)))
}

async function preprocessarBitmap(bmp: ImageBitmap, forcarCaptura?: boolean): Promise<{ blob: Blob; captura: boolean }> {
  const w0 = bmp.width, h0 = bmp.height
  const captura = forcarCaptura || h0 / Math.max(1, w0) >= 2
  let k: number
  if (captura) {
    // cupom térmico longo: largura ~640–900 px; limita altura para Tesseract
    k = Math.max(1, 720 / w0)
    k = Math.min(k, 2.5)
    if (h0 * k > 3600) k = Math.max(0.5, 3600 / h0)
  } else {
    const maxDim = Math.max(w0, h0)
    k = maxDim > 2400 ? 2400 / maxDim : 1
  }
  const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k))
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, 0, 0, w, h)
  const imgd = ctx.getImageData(0, 0, w, h)
  const gray = new Uint8ClampedArray(w * h)
  for (let i = 0, p = 0; i < imgd.data.length; i += 4, p++) gray[p] = 0.299 * imgd.data[i] + 0.587 * imgd.data[i + 1] + 0.114 * imgd.data[i + 2]
  inverterSeEscuro(gray)
  autoContraste(gray, captura ? 0.5 : 2)
  if (captura) {
    // reforço leve sem binarizar (binarizar demais apaga texto fino do cupom)
    for (let i = 0; i < gray.length; i++) {
      const v = gray[i]
      gray[i] = v > 200 ? 255 : v < 60 ? 0 : v
    }
  } else {
    let mean = 0
    for (let i = 0; i < gray.length; i++) mean += gray[i]
    mean /= gray.length
    if (mean > 170) {
      for (let i = 0; i < gray.length; i++) gray[i] = gray[i] > 148 ? 255 : 0
    }
  }
  for (let i = 0, p = 0; i < imgd.data.length; i += 4, p++) imgd.data[i] = imgd.data[i + 1] = imgd.data[i + 2] = gray[p]
  ctx.putImageData(imgd, 0, 0)
  const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'))
  return { blob, captura }
}

/** Valor líquido da nota: prioriza "Valor a Pagar" / "VALOR PAGO" / cartão sobre "Valor total". */
export function extrairTotalNota(linhas: string[]): number | undefined {
  type Cand = { v: number; prio: number }
  const cands: Cand[] = []
  const add = (v: number | null | undefined, prio: number) => { if (v && v > 0 && v < 1e7) cands.push({ v, prio }) }
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const dinheiro = (s: string) => {
    const m = s.match(/\d{1,3}(?:[.\s]\d{3})*[,.]\s?\d{2}(?!\d)/g)
    if (!m) return null
    return parseValorBR(m[m.length - 1].replace(/\s/g, ''))
  }
  const ehCabecalho = (n: string) => /codigo|descricao|valor\s*un|qtde?\s*un|cul\s*tr|valor\s+total\s*$/.test(n) && !/r\s*\$|pagar|pago/.test(n)
  const ehItem = (s?: string) => !!s && /^\d{3}\s+\d{3,}/.test(s.trim())
  let bruto: number | undefined, desconto: number | undefined
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i]
    const n = norm(l)
    // Desconto total da nota (não o "Desconto sobre item NNN" / OCR "iten")
    if (/desconto\s+sobre\s+ite/.test(n)) continue
    if ((/descontos?\s*r\s*\$/.test(n) || (/^descontos?\b/.test(n) && !/sobre\s+ite/.test(n))) && !/economiz/.test(n)) {
      const d = dinheiro(l) ?? (linhas[i + 1] ? dinheiro(linhas[i + 1]) : null)
      if (d && d >= 0.01) desconto = Math.abs(d)
      continue
    }
    if (/tribut|economiz|quantidade\s+de\s+itens|qtde?\s+total\s+de\s+itens|subtotal/.test(n)) continue
    if (ehCabecalho(n)) continue
    let prio = 0
    // OCR: "Valor e Pagar", "Va1or a Pager", "VALOR PRGO"
    if (/valor\s+[ae12l]\s+pag[ae]r|va[l1]or\s+[ae12l]\s+pag[ae]r|total\s+[ae12l]\s+pag[ae]r|vl\.?\s*[ae12l]\s+pag[ae]r/.test(n)) prio = 100
    else if (/valor\s+p[ra]g[o0a]|va[l1]or\s+p[ra]g[o0a]|valor\s+prgo/.test(n)) prio = 95
    else if (/cart\w*\s*(de\s*)?cred|forma\s*pag/.test(n) && dinheiro(l)) prio = 88
    else if (/^valor\s*:/.test(n) || /\bvalor\s*:\s*\d/.test(n) || (/compr/i.test(n) && /\bvalor\b/.test(n))) prio = 50 // cupom cartão (OCR costuma errar dígito)
    else if (/valor\s+total|va[l1]or\s+total|vl\.?\s*total/.test(n)) prio = 35
    else if (/^total\b|total\s*r\s*\$/.test(n) && !/itens|qtd/.test(n)) prio = 30
    else continue
    const naLinha = dinheiro(l)
    if (prio === 35 && naLinha) bruto = naLinha
    const prox = linhas[i + 1]
    // Se a linha já tem dígitos (ex.: "Valor e Pager R$ 131," truncado), não herda o VALOR: do cupom de cartão
    const v = naLinha ?? (!/\d/.test(l) && !ehItem(prox) && prox && !ehCabecalho(norm(prox)) ? dinheiro(prox) : null)
    add(v, prio)
  }
  // fallback robusto: Valor total − Desconto = líquido (quando "a pagar" veio truncado no OCR)
  if (bruto != null && desconto != null && desconto > 0 && desconto < bruto) add(Math.round((bruto - desconto) * 100) / 100, 92)
  if (!cands.length) return undefined
  // empate: valor que aparece com maior prioridade; se vários no topo, o mais frequente entre prio>=80
  cands.sort((a, b) => b.prio - a.prio)
  const topo = cands[0].prio
  const fortes = cands.filter((c) => c.prio >= Math.min(80, topo))
  if (fortes.length > 1) {
    const freq = new Map<string, { v: number; n: number; prio: number }>()
    for (const c of fortes) {
      const k = c.v.toFixed(2)
      const cur = freq.get(k) ?? { v: c.v, n: 0, prio: c.prio }
      cur.n++; cur.prio = Math.max(cur.prio, c.prio)
      freq.set(k, cur)
    }
    const ranked = [...freq.values()].sort((a, b) => b.n - a.n || b.prio - a.prio)
    if (ranked[0].n > 1 || ranked[0].prio >= 90) return ranked[0].v
  }
  return cands[0].v
}

function extrairDataHoraNota(linhas: string[], tudo: string): { data?: string; hora?: string } {
  let data: string | undefined, hora: string | undefined
  const aplicarDt = (s: string) => {
    const d = parseDataBR(s)
    if (d) data ??= d
    const h = s.match(/\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}\D{0,4}([01]?\d|2[0-3])[:h.]([0-5]\d)/)
      ?? s.match(/\b([01]?\d|2[0-3])\s*[:h.]\s*([0-5]\d)(?::\d{2})?\b/)
    if (h) hora ??= `${h[1].padStart(2, '0')}:${h[2]}`
  }
  const preferidas = linhas.filter((l) => /emiss|autoriz|serie|nfc-?e|data/i.test(l) && /\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}/.test(l))
  for (const l of preferidas) aplicarDt(l)
  if (!data || !hora) {
    for (const l of linhas) {
      if (/\d{2}\.\d{3}\.\d{3}\/\d{4}/.test(l) || /cnpj/i.test(l)) continue
      if (/\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}/.test(l)) aplicarDt(l)
      if (data && hora) break
    }
  }
  if (!data || !hora) {
    const m = tudo.match(/(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{2,4})\s*[-–T]?\s*([01]?\d|2[0-3])[:h.]([0-5]\d)/)
    if (m) {
      data ??= parseDataBR(`${m[1]}/${m[2]}/${m[3]}`) ?? undefined
      hora ??= `${m[4].padStart(2, '0')}:${m[5]}`
    }
  }
  return { data, hora }
}

/** Extrai dados de um texto de cupom fiscal obtido por OCR. */
export function interpretarTextoOCR(texto: string): Partial<DadosNota> {
  const out: Partial<DadosNota> = { itens: [] }
  const linhas = texto.split('\n').map((l) => l.trim()).filter(Boolean)
  const tudo = linhas.join('\n')
  // CNPJ: procura padrões e valida dígitos
  const cands = [...tudo.matchAll(/\d{2}[.,\s]?\d{3}[.,\s]?\d{3}\s?[/|l1I]\s?\d{4}\s?[-–]?\s?\d{2}/g)].map((m) => m[0].replace(/[^\d]/g, ''))
    .map((s) => (s.length === 15 ? s.slice(0, 8) + s.slice(9) : s)) // "/" lido como 1
  const c14 = cands.filter((c) => c.length === 14)
  const cnpj = c14.find((c) => cnpjValido(c)) ?? c14.map(corrigirCNPJ).find(Boolean) ?? c14[0]
  if (cnpj) out.cnpj = formatarCNPJ(cnpj)
  // chave de acesso (44 dígitos, possivelmente em blocos de 4) — só uso local, sem API paga
  const digitos = tudo.replace(/[^\d]/g, '')
  for (let i = 0; i + 44 <= digitos.length; i++) {
    const c = digitos.slice(i, i + 44)
    if (chaveValida(c)) { out.chave = c; break }
  }
  if (!out.chave) {
    const blocos4 = [...tudo.matchAll(/(?:\d{4}[\s.-]*){10}\d{4}/g)].map((m) => m[0].replace(/\D/g, ''))
    for (const c of blocos4) if (c.length === 44 && chaveValida(c)) { out.chave = c; break }
  }
  if (out.chave && !out.cnpj) {
    const c = cnpjDaChave(out.chave)
    if (cnpjValido(c)) out.cnpj = formatarCNPJ(c)
  }
  const dh = extrairDataHoraNota(linhas, tudo)
  out.data = dh.data; out.hora = dh.hora
  out.total = extrairTotalNota(linhas)
  // estabelecimento: primeiras linhas com letras antes do CNPJ
  const idxCnpj = linhas.findIndex((l) => /cnpj/i.test(l))
  const cab = linhas.slice(0, idxCnpj > 0 ? idxCnpj : 3).filter((l) => /[a-z]{3,}/i.test(l) && !/documento|auxiliar|nota fiscal|consumidor|eletr/i.test(l))
    .map((l) => l.replace(/[^\p{L}\d &.'-]/gu, '').trim()).filter(nomeEstabelecimentoPlausivel)
  out.pagamento = detectarPagamento(tudo)
  if (cab[0]) out.estabelecimento = cab[0]
  // itens: linhas com código + descrição + ... + valor no fim
  const qtdLinha = /^(\d+(?:[,.]\d+)?)\s*(?:UN|KG|UND|PC|LT|L|CX|G)\b\.?\s*[xX*]\s*\d+[,.]\d{2}\s+(?:\S+\s+)?(\d{1,4}[,.]\d{2})$/i
  const usadas = new Set<number>()
  for (let i = 0; i + 1 < linhas.length; i++) {
    const q = linhas[i + 1].match(qtdLinha)
    const dm = linhas[i].match(/^(?:\d{1,3}\s+)?(?:\d{1,14}\s+)?([A-Za-zÀ-ú][A-Za-zÀ-ú0-9 .,/%-]{2,50}?)$/)
    if (q && dm && !/cnpj|total|pagamento|qtde|descri/i.test(linhas[i])) { out.itens!.push({ descricao: dm[1].trim(), quantidade: parseValorBR(q[1]), valor: parseValorBR(q[2]) }); usadas.add(i); usadas.add(i + 1); i++ }
  }
  for (const [k, l] of linhas.entries()) {
    if (usadas.has(k) || /^\d*[,.]?\d*\s*(UN|KG|UND|PC|LT|CX)\b/i.test(l)) continue
    if (RE_TOTAL_LINHA.test(l) || /cnpj|troco|desconto|forma|cart|dinheiro|tribut|subtotal|acr[eé]s|via cliente|sitef|autorizacao|stoneid|lancamento\s*:|caixa\s*:|credito a vista|mastercard|mastercar|economiz/i.test(l)) continue
    const m = l.match(/^(?:\d{1,3}\s+)?(?:\d{4,14}\s+)?([A-Za-zÀ-ú][A-Za-zÀ-ú0-9 .,/%-]{2,40}?)\s+(?:(\d+(?:[,.]\d+)?)\s*(?:UN|KG|UND|PC|LT|L|CX|G)?\s*[xX*]?\s*\d+[,.]\d{2}\s+)?(\d{1,4}[,.]\d{2})$/i)
    if (m) out.itens!.push({ descricao: m[1].trim(), quantidade: m[2] ? parseValorBR(m[2]) : null, valor: parseValorBR(m[3]) })
  }
  return out
}

/** Interpreta o texto já lido (OCR): comprovante bancário/maquininha ou cupom fiscal. Sem itens inventados em comprovante. */
export function interpretarLeitura(texto: string, opts: OpcoesComprovante = {}): DadosNota {
  const r: DadosNota = { itens: [], fontes: ['OCR'] }
  if (ehComprovante(texto)) {
    const c = interpretarComprovante(texto, opts)
    Object.assign(r, { comprovante: c, total: c.valor, data: c.data, hora: c.hora, estabelecimento: c.descricao, pagamento: c.pagamento, endereco: c.endereco })
    return r
  }
  const t = interpretarTextoOCR(texto)
  r.chave = t.chave; r.data = t.data; r.total = t.total; r.cnpj = t.cnpj
  r.estabelecimento = t.estabelecimento; r.pagamento = t.pagamento; r.hora = t.hora
  r.itens = t.itens ?? []
  return r
}

/** Duas consultas são da mesma nota se a chave é igual, ou se a chave de uma está no link da outra. */
export function mesmaNotaSefaz(a: { url?: string; chave?: string }, b: { url?: string; chave?: string }): boolean {
  const chaveDe = (x: { url?: string; chave?: string }) => x.chave?.replace(/\D/g, '') || (x.url ?? '').replace(/\D/g, '').match(/\d{44}/)?.[0]
  const ca = chaveDe(a), cb = chaveDe(b)
  if (ca && cb) return ca === cb
  if (a.url && b.url) return a.url.trim() === b.url.trim()
  return false
}

/**
 * Nome de loja lido pelo OCR parece de verdade? Rejeita "sujeira" do OCR, como
 * "o o o ns RARA SS RSS NO 55225 5 RU" (muitos pedaços de 1–2 letras e números soltos).
 */
export function nomeEstabelecimentoPlausivel(nome: string | undefined): boolean {
  const t = (nome ?? '').trim()
  const letras = (t.match(/\p{L}/gu) ?? []).length
  if (letras < 3) return false
  const tokens = t.split(/\s+/).filter(Boolean)
  const curtos = tokens.filter((x) => x.replace(/[^\p{L}\d]/gu, '').length <= 2).length
  const comDigito = tokens.filter((x) => /\d/.test(x)).length
  if (tokens.length >= 4 && curtos / tokens.length >= 0.5) return false
  if (comDigito >= 2 && comDigito / tokens.length >= 0.3) return false
  if (tokens.length >= 3 && !tokens.some((x) => (x.match(/\p{L}/gu) ?? []).length >= 4)) return false
  return true
}

/**
 * Nome final do estabelecimento. Se a SEFAZ trouxe o nome, ele fica. Se não, usa o nome do
 * cadastro do CNPJ (BrasilAPI: nome fantasia ou razão social) no lugar do palpite do OCR.
 * O OCR só fica quando nem a SEFAZ nem o CNPJ trouxeram nome, e só se não for sujeira.
 */
export function escolherEstabelecimento(atual: string | undefined, doCnpj: string | undefined, nomeDaSefaz: boolean): string | undefined {
  const ocr = atual && nomeEstabelecimentoPlausivel(atual) ? atual : undefined
  if (nomeDaSefaz && atual) return atual
  return doCnpj?.trim() || ocr
}

/** Mensagem simples para a tela de revisão quando a leitura não foi completa. */
export function avisoLeitura(r: DadosNota, foiImagem: boolean, erroSefaz?: string): string | undefined {
  if (r.comprovante || r.fontes.includes('SEFAZ')) return undefined
  const incompleto = r.total == null || !r.data
  if (r.fontes.includes('QR Code')) {
    const pq = erroSefaz && /internet|resposta/i.test(erroSefaz) ? 'a SEFAZ não respondeu (sem internet ou site fora do ar)'
      : erroSefaz && /captcha/i.test(erroSefaz) ? 'a SEFAZ pediu verificação (captcha)'
      : erroSefaz && /não suportada|allowlist/i.test(erroSefaz) ? 'a consulta automática ainda não funciona para o estado desta nota'
      : 'a SEFAZ não mostrou a nota agora (notas recentes podem levar alguns minutos)'
    return `Li o QR Code, mas ${pq}. Os dados abaixo vieram da leitura da foto: confira valor e data.`
  }
  if (foiImagem && incompleto) return 'Não achei o QR Code e não consegui ler tudo. Dica: foto de perto, com o cupom esticado, boa luz e sem reflexo — ou preencha o que faltar.'
  return undefined
}

function ocrFraco(r: DadosNota) {
  return r.total == null || !r.data
}

/** Processa arquivo (imagem ou PDF). PDF digital: usa o texto; escaneado: usa a imagem da 1ª página. */
async function processarArquivo(arquivo: Blob, etapa: (msg: string, p?: number) => void): Promise<{ tipo: 'pdf-texto' | 'pdf-imagem' | 'imagem'; texto?: string; img?: Blob; fontePDF?: string }> {
  if (await detectarPDF(arquivo)) {
    etapa('Lendo o PDF…')
    const { fonte, texto, imagem } = await prepararPDFParaAnalise(arquivo)
    return { tipo: fonte, texto: fonte === 'pdf-texto' ? texto : undefined, img: imagem, fontePDF: fonte === 'pdf-texto' ? 'PDF (texto)' : 'PDF (escaneado)' }
  }
  return { tipo: 'imagem', img: arquivo }
}

/** Fluxo completo: QR → SEFAZ → OCR (Tesseract) → OCR.space (opcional) → CNPJ. Aceita imagem ou PDF. */
export async function analisarNota(arquivo: Blob, etapa: (msg: string, p?: number) => void, opts: OpcoesComprovante = {}): Promise<DadosNota> {
  const r: DadosNota = { itens: [], fontes: [] }
  const { tipo, texto: textoPDF, img: imgPDF, fontePDF } = await processarArquivo(arquivo, etapa)
  if (fontePDF) r.fontes.push(fontePDF)
  const img: Blob | undefined = imgPDF

  // QR Code: foto, PDF escaneado e também a página renderizada do PDF digital (DANFE NFC-e tem QR)
  if (img) {
    etapa('Procurando o QR Code da nota…')
    const qr = await lerQRCode(img).catch(() => null)
    if (qr) { Object.assign(r, interpretarQR(qr)); r.fontes.push('QR Code') }
  }

  let erroSefaz: string | undefined
  let nomeDaSefaz = false
  // Consultas já feitas nesta leitura: a mesma nota não é consultada de novo depois do OCR
  const sefazConsultadas: { url?: string; chave?: string }[] = []
  const consultarSefazUmaVez = async () => {
    if (sefazConsultadas.some((c) => mesmaNotaSefaz(c, { url: r.url, chave: r.chave }))) return
    sefazConsultadas.push({ url: r.url, chave: r.chave })
    etapa('Consultando a nota na SEFAZ…')
    const sefaz = await consultarNfceSefaz({ url: r.url, chave: r.chave })
    if (sefaz?.total != null || sefaz?.data) { aplicarSefaz(r, sefaz); nomeDaSefaz = !!sefaz.estabelecimento }
    else erroSefaz = ultimoErroSefaz ?? 'sem dados'
  }
  if (r.url || r.chave) await consultarSefazUmaVez()

  const sefazOk = r.fontes.includes('SEFAZ') && r.total != null && !!r.data

  // Comprovantes bancários / OCR: só se SEFAZ não fechou a nota
  if (!sefazOk) {
    let texto: string
    
    if (textoPDF) {
      // Já temos o texto do PDF
      texto = textoPDF
    } else if (!img) {
      texto = ''
    } else {
      // Precisa fazer OCR na imagem
      etapa('Lendo o texto da nota (OCR)…', 0)
      texto = await executarOCR(img, (p) => etapa('Lendo o texto da nota (OCR)…', p))
    }
    
    try {
      if (!textoPDF) r.fontes.push('OCR')
      if (!r.fontes.includes('QR Code')) {
        const l = interpretarLeitura(texto, opts)
        if (l.comprovante) { const antes = r.fontes; Object.assign(r, l); r.fontes = [...new Set([...antes, ...(textoPDF ? [] : l.fontes)])]; return r }
      }
      const preencherOcr = (t: Partial<DadosNota>, sobrescrever = false) => {
        if (sobrescrever) {
          if (t.total != null) r.total = t.total
          if (t.data) r.data = t.data
          if (t.hora) r.hora = t.hora
          if (t.cnpj) r.cnpj = t.cnpj
          if (t.estabelecimento) r.estabelecimento = t.estabelecimento
          if (t.pagamento) r.pagamento = t.pagamento
          if (t.chave) r.chave = t.chave
          if (t.itens?.length) r.itens = t.itens
        } else {
          r.chave ??= t.chave; r.data ??= t.data; r.total ??= t.total; r.cnpj ??= t.cnpj
          r.estabelecimento ??= t.estabelecimento; r.pagamento ??= t.pagamento; r.hora ??= t.hora
          if (!r.itens.length && t.itens?.length) r.itens = t.itens
        }
      }
      preencherOcr(interpretarTextoOCR(texto), false)

      if (ocrFraco(r) && img && !textoPDF) {
        etapa('Tentando OCR reforçado…')
        const extra = await ocrSpaceFallback(img)
        if (extra) {
          texto = `${texto}\n${extra}`
          r.fontes.push('OCR.space')
          preencherOcr(interpretarTextoOCR(extra), true)
        }
      }

      // Só consulta se o OCR achou uma nota (chave/link) que ainda não foi consultada pelo QR
      if (!r.fontes.includes('SEFAZ') && (r.url || r.chave)) await consultarSefazUmaVez()
    } catch (e) { console.warn('OCR falhou', e) }
  }

  if (r.chave) r.data = corrigirDataPelaChave(r.data, r.chave)
  r.aviso = avisoLeitura(r, tipo !== 'pdf-texto', erroSefaz)
  if (r.chave && chaveValida(r.chave)) { const c = cnpjDaChave(r.chave); if (cnpjValido(c)) r.cnpj = formatarCNPJ(c) }
  if (r.cnpj) {
    etapa('Consultando o CNPJ do estabelecimento…')
    const d = await consultarCNPJ(r.cnpj)
    if (d) {
      const s = resumoCNPJ(d)
      // SEFAZ trouxe o nome: mantém. Senão, o nome do cadastro do CNPJ vale mais que o palpite do OCR
      r.razaoSocial ??= s.razaoSocial
      r.endereco ??= s.endereco
      r.cnae ??= s.cnae
      r.estabelecimento = escolherEstabelecimento(r.estabelecimento, s.estabelecimento, nomeDaSefaz)
      r.fontes.push('BrasilAPI (CNPJ)')
    }
  }
  return r
}
