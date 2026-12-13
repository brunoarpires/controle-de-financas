/**
 * Preparo de FOTO de celular (cupom em cima da mesa) para OCR e QR.
 * Funções puras em arrays de cinza (testáveis no Node) + helpers de canvas.
 * Tudo local e gratuito: nada sai do aparelho.
 */

/** Pontua um texto lido: prefere o link da NFC-e (p=chave|...) a outros QRs do cupom (promoção, Pix). */
export function pontuarQR(t: string): number {
  if (/[?&]p=\s*\d{44}/i.test(t) || /chNFe=\d{44}/i.test(t)) return 3
  if (/(?:\d\s?){44}/.test(t)) return 2
  if (/nfc-?e|fazenda|sefaz/i.test(t)) return 1
  return 0
}

/** RGBA → cinza (luma). */
export function paraCinza(rgba: ArrayLike<number>, w: number, h: number): Uint8ClampedArray {
  const g = new Uint8ClampedArray(w * h)
  for (let i = 0, p = 0; p < w * h; i += 4, p++) g[p] = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]
  return g
}

/** Limiar de Otsu (0–255). */
export function limiarOtsu(gray: ArrayLike<number>): number {
  const hist = new Array(256).fill(0)
  for (let i = 0; i < gray.length; i++) hist[gray[i] | 0]++
  const n = gray.length
  let soma = 0; for (let t = 0; t < 256; t++) soma += t * hist[t]
  let sB = 0, wB = 0, melhor = 0, lim = 127
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue
    const wF = n - wB; if (!wF) break
    sB += t * hist[t]
    const mB = sB / wB, mF = (soma - sB) / wF
    const v = wB * wF * (mB - mF) ** 2
    if (v > melhor) { melhor = v; lim = t }
  }
  return lim
}

export interface RegiaoPapel {
  /** caixa (coordenadas da imagem analisada) */
  x: number; y: number; w: number; h: number
  /** inclinação do eixo principal do papel, em graus (−45..45), para endireitar */
  angulo: number
  /** fração da imagem ocupada pelo papel */
  fracao: number
}

/**
 * Acha o papel (região clara contínua maior) numa imagem pequena (~500 px).
 * Retorna null se não houver fundo visível (print, documento escaneado ou papel ocupando tudo).
 */
/** Média em janela (2r+1)² via imagem integral. */
function mediaJanela(g: ArrayLike<number>, w: number, h: number, r: number): Float32Array {
  const I = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) { let lin = 0; for (let x = 0; x < w; x++) { lin += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + lin } }
  const out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1)
    out[y * w + x] = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0))
  }
  return out
}

/**
 * Acha o cupom numa foto pequena (~500 px) pela região com TEXTO (detalhe fino e denso),
 * e não pela cor do papel: funciona com mesa clara, sombra e luz desigual.
 * Retorna null se não houver "fundo" (print, escaneado ou cupom ocupando a foto toda).
 */
export function acharPapel(gray: Uint8ClampedArray, w: number, h: number): RegiaoPapel | null {
  // 1) detalhe local = |pixel − média 9x9|: texto e QR têm muito, mesa/papel liso têm pouco
  const media = mediaJanela(gray, w, h, 4)
  const det = new Float32Array(w * h)
  for (let i = 0; i < det.length; i++) det[i] = Math.abs(gray[i] - media[i])
  const ord = Float32Array.from(det).sort()
  const lim = Math.max(10, ord[Math.floor(ord.length * 0.5)] * 4)
  // 2) densidade de detalhe numa janela ~ 1 linha de texto: junta letras e linhas num bloco só
  const marca = new Float32Array(w * h)
  for (let i = 0; i < det.length; i++) marca[i] = det[i] > lim ? 1 : 0
  const dens = mediaJanela(marca, w, h, Math.max(4, Math.round(Math.max(w, h) / 70)))
  const m = new Uint8Array(w * h)
  for (let i = 0; i < m.length; i++) m[i] = dens[i] > 0.06 ? 1 : 0
  // 3) maior componente conexo
  const rot = new Int32Array(w * h)
  let melhorId = 0, melhorN = 0, id = 0
  const fila = new Int32Array(w * h)
  for (let s0 = 0; s0 < w * h; s0++) {
    if (!m[s0] || rot[s0]) continue
    id++; let ini = 0, fim = 0; fila[fim++] = s0; rot[s0] = id; let n = 0
    while (ini < fim) {
      const i = fila[ini++]; n++
      const x = i % w, y = (i / w) | 0
      if (x > 0 && m[i - 1] && !rot[i - 1]) { rot[i - 1] = id; fila[fim++] = i - 1 }
      if (x < w - 1 && m[i + 1] && !rot[i + 1]) { rot[i + 1] = id; fila[fim++] = i + 1 }
      if (y > 0 && m[i - w] && !rot[i - w]) { rot[i - w] = id; fila[fim++] = i - w }
      if (y < h - 1 && m[i + w] && !rot[i + w]) { rot[i + w] = id; fila[fim++] = i + w }
    }
    if (n > melhorN) { melhorN = n; melhorId = id }
  }
  const fracao = melhorN / (w * h)
  if (fracao < 0.04 || fracao > 0.9) return null
  let x0 = w, y0 = h, x1 = 0, y1 = 0, sx = 0, sy = 0
  for (let i = 0; i < w * h; i++) if (rot[i] === melhorId) {
    const x = i % w, y = (i / w) | 0
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
    sx += x; sy += y
  }
  // a caixa encostando nas 4 bordas = não há fundo de verdade
  if (x0 <= 1 && y0 <= 1 && x1 >= w - 2 && y1 >= h - 2) return null
  const cx = sx / melhorN, cy = sy / melhorN
  let mxx = 0, myy = 0, mxy = 0
  for (let i = 0; i < w * h; i++) if (rot[i] === melhorId) {
    const dx = (i % w) - cx, dy = ((i / w) | 0) - cy
    mxx += dx * dx; myy += dy * dy; mxy += dx * dy
  }
  // eixo principal (PCA); só confia se o papel for alongado
  const a = 0.5 * Math.atan2(2 * mxy, mxx - myy) * 180 / Math.PI // ângulo do eixo maior em relação a x
  const tr = mxx + myy, dt = mxx * myy - mxy * mxy
  const l1 = tr / 2 + Math.sqrt(Math.max(0, tr * tr / 4 - dt)), l2 = tr / 2 - Math.sqrt(Math.max(0, tr * tr / 4 - dt))
  let angulo = 0
  if (l2 > 0 && l1 / l2 > 1.35) {
    // leva o eixo maior para o vertical ou horizontal mais próximo
    let d = a
    while (d > 45) d -= 90
    while (d < -45) d += 90
    angulo = Math.abs(d) >= 1.5 ? d : 0
  }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, angulo, fracao }
}

/**
 * Remove sombra e luz desigual: divide cada pixel pelo "fundo" local (máximo em blocos, suavizado).
 * Texto escuro em papel claro fica uniforme mesmo com sombra de mão/celular.
 */
export function normalizarIluminacao(gray: Uint8ClampedArray, w: number, h: number, bloco?: number): Uint8ClampedArray {
  const b = Math.max(8, bloco ?? Math.round(Math.max(w, h) / 48))
  const bw = Math.ceil(w / b), bh = Math.ceil(h / b)
  let fundo = new Float32Array(bw * bh)
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    // percentil alto (≈ papel) por bloco: o máximo é sensível a ruído, usa média dos 2 maiores níveis de um histograma curto
    let mx1 = 0, mx2 = 0
    for (let y = by * b; y < Math.min(h, by * b + b); y += 2) for (let x = bx * b; x < Math.min(w, bx * b + b); x += 2) {
      const v = gray[y * w + x]; if (v > mx1) { mx2 = mx1; mx1 = v } else if (v > mx2) mx2 = v
    }
    fundo[by * bw + bx] = (mx1 + mx2) / 2
  }
  // suaviza o fundo (1 passada de média 3x3; a interpolação bilinear faz o resto)
  for (let it = 0; it < 1; it++) {
    const n = new Float32Array(bw * bh)
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      let s = 0, c = 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const yy = y + dy, xx = x + dx
        if (yy >= 0 && yy < bh && xx >= 0 && xx < bw) { s += fundo[yy * bw + xx]; c++ }
      }
      n[y * bw + x] = s / c
    }
    fundo = n
  }
  const out = new Uint8ClampedArray(w * h)
  for (let y = 0; y < h; y++) {
    const fy = Math.min(bh - 1, Math.max(0, (y + 0.5) / b - 0.5)), y0 = Math.floor(fy), y1 = Math.min(bh - 1, y0 + 1), ty = fy - y0
    for (let x = 0; x < w; x++) {
      const fx = Math.min(bw - 1, Math.max(0, (x + 0.5) / b - 0.5)), x0 = Math.floor(fx), x1 = Math.min(bw - 1, x0 + 1), tx = fx - x0
      const f = (fundo[y0 * bw + x0] * (1 - tx) + fundo[y0 * bw + x1] * tx) * (1 - ty) + (fundo[y1 * bw + x0] * (1 - tx) + fundo[y1 * bw + x1] * tx) * ty
      out[y * w + x] = Math.min(255, gray[y * w + x] * 255 / Math.max(24, f))
    }
  }
  return out
}

/** Estica o contraste cortando cutoffPct% em cada ponta do histograma. */
export function esticarContraste(gray: Uint8ClampedArray, cutoffPct = 1) {
  const hist = new Array(256).fill(0)
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++
  const cut = Math.floor(gray.length * cutoffPct / 100)
  let lo = 0, acc = 0; while (lo < 255 && acc < cut) acc += hist[lo++]
  let hi = 255; acc = 0; while (hi > lo && acc < cut) acc += hist[hi--]
  const span = Math.max(1, hi - lo)
  for (let i = 0; i < gray.length; i++) gray[i] = Math.max(0, Math.min(255, Math.round((gray[i] - lo) * 255 / span)))
  return gray
}

/** Foto de câmera (não print de app): proporção de câmera e resolução de sensor. */
export function pareceFotoDeCamera(w: number, h: number) {
  const r = Math.max(w, h) / Math.max(1, Math.min(w, h))
  return r < 1.9 && Math.max(w, h) >= 1600
}

/**
 * Print do app (alto e estreito, ex.: tela de detalhe do Google Carteira): região do TOPO (loja, valor grande, data, cartão)
 * e a escala para relê-la ampliada (~1600 px de largura), sem o mapa e o rodapé que confundem o OCR.
 */
export function regiaoTopoPrint(w: number, h: number): { y: number; h: number; k: number } | null {
  if (h / Math.max(1, w) < 1.6) return null
  const alt = Math.round(h * 0.42)
  const k = Math.min(2.5, Math.max(1, 1600 / w))
  return { y: 0, h: alt, k }
}

/* ---------- canvas (navegador) ---------- */

/** Abre a imagem respeitando a orientação EXIF (foto "deitada" do celular). */
export async function abrirImagem(img: Blob): Promise<ImageBitmap> {
  try { return await createImageBitmap(img, { imageOrientation: 'from-image' }) } catch { return createImageBitmap(img) }
}

export function canvas(w: number, h: number) {
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h))
  return c
}

export function pixels(fonte: CanvasImageSource & { width: number; height: number }, maxLado: number) {
  const k = Math.min(1, maxLado / Math.max(fonte.width, fonte.height))
  const c = canvas(fonte.width * k, fonte.height * k)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(fonte, 0, 0, c.width, c.height)
  return { data: ctx.getImageData(0, 0, c.width, c.height), k }
}

/**
 * Recorta o cupom da foto, endireita a inclinação e devolve o recorte em boa resolução.
 * Se não achar o papel (print/escaneado), devolve null.
 */
export function recortarPapel(bmp: ImageBitmap | HTMLCanvasElement): HTMLCanvasElement | null {
  const { data, k } = pixels(bmp, 520)
  const g = paraCinza(data.data, data.width, data.height)
  const reg = acharPapel(g, data.width, data.height)
  if (!reg) return null
  const margem = 0.03 * Math.max(reg.w, reg.h)
  const x = Math.max(0, (reg.x - margem) / k), y = Math.max(0, (reg.y - margem) / k)
  const w = Math.min(bmp.width - x, (reg.w + 2 * margem) / k), h = Math.min(bmp.height - y, (reg.h + 2 * margem) / k)
  const rad = -reg.angulo * Math.PI / 180
  const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad))
  const c = canvas(w * cos + h * sin, w * sin + h * cos)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
  ctx.translate(c.width / 2, c.height / 2); ctx.rotate(rad)
  ctx.drawImage(bmp, x, y, w, h, -w / 2, -h / 2, w, h)
  return c
}
