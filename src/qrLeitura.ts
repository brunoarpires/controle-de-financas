/**
 * Leitura do QR Code da NFC-e em fotos de celular.
 * Ordem: leitor nativo do aparelho (BarcodeDetector, Android/Chrome) → ZXing (WebAssembly, local)
 * → jsQR. Cada leitor tenta a foto inteira, reduções, recorte do cupom e pedaços (QR pequeno no quadro).
 * Gratuito e offline: o .wasm vai junto com o app.
 */
import jsQR from 'jsqr'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'
import { abrirImagem, canvas, pixels, pontuarQR, recortarPapel } from './fotoPreparo'
export { pontuarQR }

type Zx = typeof import('zxing-wasm/reader')
let zxing: Promise<Zx | null> | null = null
function carregarZxing(): Promise<Zx | null> {
  zxing ??= import('zxing-wasm/reader').then((m) => {
    m.prepareZXingModule({ overrides: { locateFile: (p: string, prefixo: string) => (p.endsWith('.wasm') ? wasmUrl : prefixo + p) } })
    return m
  }).catch(() => null)
  return zxing
}

async function viaZxing(dados: ImageData): Promise<string[]> {
  const m = await carregarZxing(); if (!m) return []
  try {
    const r = await m.readBarcodes(dados, { formats: ['QRCode'], tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true, maxNumberOfSymbols: 4 })
    return r.filter((x) => x.isValid && x.text).map((x) => x.text)
  } catch { return [] }
}

type Detector = { detect: (s: ImageBitmapSource) => Promise<{ rawValue: string }[]> }
let nativo: Promise<Detector | null> | null = null
function detectorNativo(): Promise<Detector | null> {
  nativo ??= (async () => {
    const BD = (globalThis as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector
    if (!BD) return null
    try {
      const fmts = await BD.getSupportedFormats?.()
      if (fmts && !fmts.includes('qr_code')) return null
      return new BD({ formats: ['qr_code'] })
    } catch { return null }
  })()
  return nativo
}

function viaJsqr(d: ImageData): string[] {
  const r = jsQR(d.data, d.width, d.height, { inversionAttempts: 'attemptBoth' })
  return r?.data ? [r.data] : []
}

/** Pedaços sobrepostos (2x2 e 3x3) para QR pequeno numa foto grande. */
function pedacos(fonte: HTMLCanvasElement | ImageBitmap, grade: number, maxLado: number): ImageData[] {
  const out: ImageData[] = []
  const tw = fonte.width / grade * 1.5, th = fonte.height / grade * 1.5
  for (let gy = 0; gy < grade; gy++) for (let gx = 0; gx < grade; gx++) {
    const x = Math.max(0, Math.min(fonte.width - tw, gx * fonte.width / grade - tw / 6))
    const y = Math.max(0, Math.min(fonte.height - th, gy * fonte.height / grade - th / 6))
    const k = Math.min(1, maxLado / Math.max(tw, th))
    const c = canvas(tw * k, th * k)
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(fonte, x, y, tw, th, 0, 0, c.width, c.height)
    out.push(ctx.getImageData(0, 0, c.width, c.height))
  }
  return out
}

/** Lê o QR Code (texto). Devolve o melhor candidato (link da NFC-e primeiro) ou null. */
export async function lerQRCodeFoto(img: Blob): Promise<string | null> {
  const bmp = await abrirImagem(img)
  const achados: string[] = []
  const bom = () => achados.some((t) => pontuarQR(t) >= 2)
  const melhor = () => achados.length ? achados.reduce((a, b) => (pontuarQR(b) > pontuarQR(a) ? b : a)) : null

  // 1) leitor nativo (rápido, robusto a foco/perspectiva no Android)
  const det = await detectorNativo()
  if (det) {
    for (const fonte of [bmp, pixels(bmp, 1600).data]) {
      try { for (const r of await det.detect(fonte as ImageBitmapSource)) if (r.rawValue) achados.push(r.rawValue) } catch { /* ignora */ }
      if (bom()) return melhor()
    }
  }

  // 2) ZXing e jsQR em escalas diferentes (foto 12 MP: módulos do QR grandes demais/pequenos demais)
  const escalas = [1800, 1200, 2600, 800]
  for (const max of escalas) {
    const { data } = pixels(bmp, max)
    achados.push(...await viaZxing(data)); if (bom()) return melhor()
    achados.push(...viaJsqr(data)); if (bom()) return melhor()
  }

  // 3) recorte do cupom (tira a mesa e endireita) e pedaços da foto (QR pequeno no quadro)
  const papel = recortarPapel(bmp)
  const fontes: (HTMLCanvasElement | ImageBitmap)[] = papel ? [papel, bmp] : [bmp]
  for (const f of fontes) {
    if (f === papel) {
      for (const max of [1600, 2400]) { const { data } = pixels(f, max); achados.push(...await viaZxing(data)); if (bom()) return melhor() }
    }
    for (const grade of [2, 3]) {
      for (const d of pedacos(f, grade, 1400)) {
        achados.push(...await viaZxing(d)); if (bom()) return melhor()
        achados.push(...viaJsqr(d)); if (bom()) return melhor()
      }
    }
  }
  return melhor()
}
