/**
 * PDF de comprovante/nota: extrai o texto (PDF digital) ou renderiza a 1ª página para OCR (escaneado).
 * O pdf.js e o worker vão junto com o app (antes o worker vinha de um CDN num endereço que não existe
 * mais na versão 6 → toda leitura de PDF falhava).
 */

type PdfJs = typeof import('pdfjs-dist')
let pdfjs: Promise<PdfJs> | null = null
function carregarPdfJs(): Promise<PdfJs> {
  // worker local (mesma origem, entra no cache offline do PWA); import dinâmico para não pesar a abertura do app
  pdfjs ??= Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(([m, w]) => { m.GlobalWorkerOptions.workerSrc = w.default; return m })
  return pdfjs
}

/** PDF pelo tipo informado (síncrono). Para arquivos vindos do celular, prefira `detectarPDF`. */
export function ehPDF(file: File | Blob): boolean {
  return file.type === 'application/pdf'
}

/**
 * Detecta PDF mesmo quando o celular manda sem tipo ou como "application/octet-stream"
 * (WhatsApp, Drive, Arquivos do iPhone): olha a extensão e a assinatura "%PDF".
 */
export async function detectarPDF(file: File | Blob): Promise<boolean> {
  if (file.type === 'application/pdf') return true
  if (file.type.startsWith('image/')) return false
  if ('name' in file && /\.pdf$/i.test(file.name)) return true
  try {
    const cab = new Uint8Array(await file.slice(0, 1024).arrayBuffer())
    const s = String.fromCharCode(...cab)
    return s.includes('%PDF-')
  } catch { return false }
}

/** Devolve o arquivo com o tipo certo (application/pdf) quando for PDF. */
export async function normalizarArquivo<T extends Blob>(file: T): Promise<T | Blob> {
  if (file.type === 'application/pdf') return file
  if (await detectarPDF(file)) {
    const nome = 'name' in file ? String((file as unknown as File).name || 'comprovante.pdf') : 'comprovante.pdf'
    return typeof File !== 'undefined' ? new File([file], nome, { type: 'application/pdf' }) : new Blob([file], { type: 'application/pdf' })
  }
  return file
}

type ItemTexto = { str?: string; transform?: number[]; hasEOL?: boolean; width?: number }

/**
 * Remonta as LINHAS do PDF (o leitor de nota/comprovante trabalha linha a linha).
 * Agrupa por altura (y) e ordena por x; antes tudo virava uma linha só.
 */
export function montarLinhasPDF(itens: ItemTexto[]): string {
  const comPos = itens.filter((i) => i.str !== undefined)
  if (!comPos.length) return ''
  if (!comPos.some((i) => i.transform)) return comPos.map((i) => i.str + (i.hasEOL ? '\n' : ' ')).join('').trim()
  const linhas: { y: number; partes: { x: number; s: string; w: number }[] }[] = []
  for (const i of comPos) {
    const s = i.str ?? ''
    if (!s.trim()) continue
    const x = i.transform?.[4] ?? 0, y = i.transform?.[5] ?? 0
    const alt = Math.abs(i.transform?.[3] ?? 10) || 10
    let l = linhas.find((ln) => Math.abs(ln.y - y) <= alt * 0.5)
    if (!l) { l = { y, partes: [] }; linhas.push(l) }
    l.partes.push({ x, s, w: i.width ?? 0 })
  }
  linhas.sort((a, b) => b.y - a.y) // PDF: y cresce para cima
  return linhas.map((l) => l.partes.sort((a, b) => a.x - b.x).map((p) => p.s.trim()).join(' ').replace(/\s+/g, ' ').trim()).join('\n')
}

/** Extrai texto (até 3 páginas). PDF escaneado devolve ''. */
export async function extrairTextoPDF(file: Blob): Promise<string> {
  try {
    const lib = await carregarPdfJs()
    const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
    const paginas: string[] = []
    for (let i = 1; i <= Math.min(pdf.numPages, 3); i++) {
      const page = await pdf.getPage(i)
      const tc = await page.getTextContent()
      paginas.push(montarLinhasPDF(tc.items as ItemTexto[]))
    }
    return paginas.join('\n').trim()
  } catch (error) {
    console.error('Erro ao extrair texto do PDF:', error)
    return ''
  }
}

/**
 * Renderiza a 1ª página como imagem com ~2000 px de largura (escaneado precisa de resolução
 * para o OCR; antes saía com ~600 px, ilegível).
 */
export async function renderizarPDFComoImagem(file: Blob, largura = 2000): Promise<Blob> {
  const lib = await carregarPdfJs()
  const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const page = await pdf.getPage(1)
  const base = page.getViewport({ scale: 1 })
  const scale = Math.max(0.5, Math.min(4, largura / base.width))
  const vp = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvas, canvasContext: ctx, viewport: vp } as never).promise
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao gerar imagem do PDF'))), 'image/png'))
}

/** Texto (se houver) e imagem da 1ª página (para QR Code e OCR). */
export async function prepararPDFParaAnalise(file: Blob): Promise<{ fonte: 'pdf-texto' | 'pdf-imagem'; texto: string; imagem?: Blob }> {
  const texto = await extrairTextoPDF(file)
  const imagem = await renderizarPDFComoImagem(file).catch((e) => { console.error('Erro ao renderizar PDF:', e); return undefined })
  if (texto.replace(/\s/g, '').length > 40) return { fonte: 'pdf-texto', texto, imagem }
  if (!imagem) throw new Error('Não consegui abrir este PDF. Ele pode estar protegido por senha ou corrompido.')
  return { fonte: 'pdf-imagem', texto, imagem }
}
