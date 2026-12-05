import * as pdfjsLib from 'pdfjs-dist'

// Configurar worker do PDF.js
if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`
}

export function ehPDF(file: File | Blob): boolean {
  return file.type === 'application/pdf'
}

/**
 * Extrai texto de um arquivo PDF.
 * Se o PDF não tiver texto (escaneado), retorna string vazia.
 */
export async function extrairTextoPDF(file: Blob): Promise<string> {
  try {
    const arrayBuffer = await file.arrayBuffer()
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
    
    let textoCompleto = ''
    const numPages = Math.min(pdf.numPages, 3) // Processa até 3 páginas
    
    for (let i = 1; i <= numPages; i++) {
      const page = await pdf.getPage(i)
      const textContent = await page.getTextContent()
      const textosPagina = textContent.items
        .map((item: any) => item.str || '')
        .filter(Boolean)
      
      textoCompleto += textosPagina.join(' ') + '\n'
    }
    
    return textoCompleto.trim()
  } catch (error) {
    console.error('Erro ao extrair texto do PDF:', error)
    return ''
  }
}

/**
 * Renderiza a primeira página do PDF como imagem (Blob JPEG).
 * Útil para PDFs escaneados sem texto ou para visualização.
 */
export async function renderizarPDFComoImagem(file: Blob, maxWidth = 1600): Promise<Blob> {
  try {
    const arrayBuffer = await file.arrayBuffer()
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
    const page = await pdf.getPage(1)
    
    const viewport = page.getViewport({ scale: 1 })
    const scale = Math.min(1, maxWidth / viewport.width)
    const scaledViewport = page.getViewport({ scale })
    
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')!
    canvas.width = scaledViewport.width
    canvas.height = scaledViewport.height
    
    const renderContext = {
      canvasContext: context,
      viewport: scaledViewport,
    }
    
    await page.render(renderContext as any).promise
    
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob!), 'image/jpeg', 0.85)
    })
  } catch (error) {
    console.error('Erro ao renderizar PDF como imagem:', error)
    throw error
  }
}

/**
 * Processa um arquivo PDF para análise de nota/comprovante.
 * Retorna: texto extraído (se houver) e imagem da primeira página (sempre).
 */
export async function processarPDF(file: Blob): Promise<{ texto: string; imagem: Blob }> {
  const [texto, imagem] = await Promise.all([
    extrairTextoPDF(file),
    renderizarPDFComoImagem(file),
  ])
  
  return { texto, imagem }
}

/**
 * Converte um PDF para o formato que o app espera (Blob de imagem para OCR).
 * Se o PDF tem texto, retorna o texto; caso contrário, usa a imagem renderizada.
 */
export async function prepararPDFParaAnalise(file: Blob): Promise<{ fonte: 'pdf-texto' | 'pdf-imagem'; dados: string | Blob }> {
  const { texto, imagem } = await processarPDF(file)
  
  // Se tem texto suficiente (mais de 50 caracteres), usa o texto
  if (texto.length > 50) {
    return { fonte: 'pdf-texto', dados: texto }
  }
  
  // Caso contrário, usa a imagem renderizada para OCR
  return { fonte: 'pdf-imagem', dados: imagem }
}
