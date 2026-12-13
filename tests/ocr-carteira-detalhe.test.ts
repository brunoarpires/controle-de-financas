import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { inverterSeEscuro, prepararCinzaTopo, interpretarLeitura } from '../src/nota.ts'
import { regiaoTopoPrint } from '../src/fotoPreparo.ts'
import { pixelsDoPng, escreverPngCinza } from './ocr-util.ts'
import { HOJE_DETALHE } from './fixtures-carteira-detalhe.ts'

const raiz = dirname(fileURLToPath(import.meta.url))
const png = join(raiz, 'fixtures/google-wallet-detalhe-escuro.png')
const tmp = join(tmpdir(), 'financas-ocr-carteira-detalhe')
mkdirSync(tmp, { recursive: true })

/** Versão "difícil" do print: texto mais apagado, desfocado e reduzido (como um print comprimido). */
function degradar(origem: string, destino: string) {
  execFileSync('python3', ['-c', `
import sys
from PIL import Image, ImageFilter, ImageEnhance
im = Image.open(sys.argv[1]).convert('RGB')
im = ImageEnhance.Brightness(im).enhance(0.7).filter(ImageFilter.GaussianBlur(1.3))
w, h = im.size
im = im.resize((int(w*0.72), int(h*0.72)), Image.BILINEAR).resize((w, h), Image.BILINEAR)
im.save(sys.argv[2], 'JPEG', quality=45)
`, origem, destino])
}

function recortarTopo(origem: string, destino: string) {
  const { gray, w, h } = pixelsDoPng(origem)
  const reg = regiaoTopoPrint(w, h)!
  execFileSync('python3', ['-c', `
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('L')
y, h, k = int(sys.argv[3]), int(sys.argv[4]), float(sys.argv[5])
c = im.crop((0, y, im.size[0], y + h)); c = c.resize((int(c.size[0]*k), int(c.size[1]*k)), Image.LANCZOS)
c.save(sys.argv[2])
`, origem, destino, String(reg.y), String(reg.h), String(reg.k)])
  void gray
  return pixelsDoPng(destino)
}

async function lerComoApp(origem: string) {
  const { createWorker, PSM } = await import('tesseract.js')
  const worker = await createWorker('por', 1)
  try {
    // 1) imagem inteira (mesmo caminho de antes: inverte se escuro, contraste, coluna única)
    const { gray, w, h } = pixelsDoPng(origem)
    inverterSeEscuro(gray)
    const inteira = join(tmp, 'inteira.png'); escreverPngCinza(inteira, gray, w, h)
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_COLUMN })
    const principal = (await worker.recognize(inteira)).data.text || ''
    // 2) topo ampliado
    const t = recortarTopo(origem, join(tmp, 'topo-bruto.png'))
    prepararCinzaTopo(t.gray)
    const topoPng = join(tmp, 'topo.png'); escreverPngCinza(topoPng, t.gray, t.w, t.h)
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO })
    const topo = (await worker.recognize(topoPng)).data.text || ''
    return { principal, topo }
  } finally { await worker.terminate() }
}

describe('OCR do detalhe do Google Carteira (print escuro sintético, 1080x2400)', { timeout: 240_000 }, () => {
  it('regiaoTopoPrint só vale para print alto e pega o topo', () => {
    assert.equal(regiaoTopoPrint(1600, 1200), null)
    const r = regiaoTopoPrint(1080, 2400)!
    assert.equal(r.y, 0); assert.equal(r.h, 1008); assert.ok(r.k > 1.4 && r.k < 1.6)
  })

  it('print limpo: valor, loja, endereço, data, hora, tipo e bandeira', async () => {
    const { principal, topo } = await lerComoApp(png)
    const r = interpretarLeitura([topo.trim(), principal].join('\n'), { hoje: HOJE_DETALHE })
    console.log('limpo →', JSON.stringify({ total: r.total, desc: r.estabelecimento, end: r.endereco, data: r.data, hora: r.hora, band: r.comprovante?.bandeira }))
    assert.equal(r.total, 33.24)
    assert.equal(r.comprovante?.favorecido, 'Queijaria Exemplo')
    assert.match(r.endereco ?? '', /Exemplo Norte, 100/)
    assert.equal(r.data, '2026-12-13'); assert.equal(r.hora, '09:53')
    assert.equal(r.comprovante?.tipo, 'credito'); assert.equal(r.comprovante?.bandeira, 'Mastercard')
    assert.equal(r.estabelecimento, 'Compra no crédito - Queijaria Exemplo')
  })

  it('print degradado (apagado, borrado, comprimido): o topo ampliado ainda traz o valor', async () => {
    const dif = join(tmp, 'dificil.jpg'); degradar(png, dif)
    const { principal, topo } = await lerComoApp(dif)
    const r = interpretarLeitura([topo.trim(), principal].join('\n'), { hoje: HOJE_DETALHE })
    console.log('degradado →', JSON.stringify({ total: r.total, desc: r.estabelecimento, end: r.endereco, data: r.data, hora: r.hora }))
    assert.equal(r.total, 33.24)
    assert.match(r.estabelecimento ?? '', /Queijaria Exemplo/)
    assert.equal(r.data, '2026-12-13')
  })
})
