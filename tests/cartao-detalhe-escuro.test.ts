import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { detectarPagamento, executarOCR, interpretarLeitura, prepararCinzaCartao } from '../src/nota.ts'
import { ehCartaoBancario } from '../src/comprovante.ts'
import { parcelamentoLido } from '../src/parcelasNota.ts'
import { pixelsDoPng } from './ocr-util.ts'

// Todos os dados são fictícios.
const print = (valor = 'R$ 54,90', parcela = 'Parcela 1 de 1') => [
  '10:12  83%', '←', 'DROGARIA EXEMPLO          CIDADE',
  '30 de dezembro de 2026, 03:05', 'Assistência médica e odontológica',
  valor, parcela, 'Contestar esta compra >',
].filter(Boolean).join('\n')

describe('detalhe de compra no cartão de crédito (app do banco)', () => {
  it('lê valor isolado, crédito, loja, data e hora, mesmo nas variações do OCR', () => {
    for (const valor of ['R$ 54,90', 'RS 54,90', 'R$54,90', 'RS54,90', 'R$ 54.90', '54,90']) {
      const r = interpretarLeitura(print(valor))
      assert.equal(r.total, 54.9, valor)
      assert.equal(r.pagamento, 'credito', valor)
      assert.equal(r.comprovante?.favorecido, 'DROGARIA EXEMPLO CIDADE', valor)
      assert.equal(r.data, '2026-12-30', valor)
      assert.equal(r.hora, '03:05', valor)
      assert.deepEqual(r.itens, [])
      assert.equal(parcelamentoLido(r.comprovante, 'despesa').parcelado, false)
    }
  })

  it('valor com milhar', () => {
    assert.equal(interpretarLeitura(print('R$ 1.234,56')).total, 1234.56)
  })

  it('reconhece cada sinal separadamente', () => {
    const semContestar = print().replace('Contestar esta compra >', '')
    assert.equal(interpretarLeitura(semContestar).pagamento, 'credito')
    const semParcela = print('RS 54,90', '')
    assert.equal(interpretarLeitura(semParcela).pagamento, 'credito')
    assert.equal(interpretarLeitura(semParcela).total, 54.9)
    const soLayout = semParcela.replace('Contestar esta compra >', '').replace('RS 54,90', 'R$ 54,90')
    assert.equal(ehCartaoBancario(soLayout), true)
    assert.equal(interpretarLeitura(soLayout).total, 54.9)
  })

  it('débito explícito prevalece', () => {
    const r = interpretarLeitura(print() + '\nDébito')
    assert.equal(r.pagamento, 'debito')
    assert.equal(r.total, 54.9)
    assert.equal(detectarPagamento(print() + '\nDébito'), 'debito')
    assert.equal(detectarPagamento(print()), 'credito')
  })

  it('compra em várias parcelas usa o total indicado', () => {
    const r = interpretarLeitura(print('R$ 120,00', 'Parcela 1 de 3'))
    assert.equal(r.total, 120)
    assert.equal(r.pagamento, 'credito')
    assert.equal(r.comprovante?.parcelas, 3)
    assert.deepEqual(parcelamentoLido(r.comprovante, 'despesa'), { parcelado: true, nParcelas: '3' })
  })

  it('ignora data inválida e não usa o relógio do celular como hora da compra', () => {
    const r = interpretarLeitura(print().replace('30 de dezembro de 2026, 03:05', '31 de fevereiro de 2026, 03:05'))
    assert.equal(r.data, undefined)
    assert.equal(r.hora, undefined)
  })

  it('mantém os leitores existentes', () => {
    const nota = 'DROGARIA EXEMPLO LTDA\nDOCUMENTO AUXILIAR DA NOTA FISCAL DE CONSUMIDOR ELETRONICA NFC-e\nVALOR TOTAL R$ 54,90\nParcela 1 de 1'
    assert.equal(ehCartaoBancario(nota), false)
    assert.equal(interpretarLeitura(nota).comprovante, undefined)
    assert.equal(detectarPagamento(nota + '\nFORMA DE PAGAMENTO\nDinheiro'), 'dinheiro')

    const pix = 'Comprovante de Pix\nValor R$ 20,00\nRecebedor: Pessoa Exemplo\n30 de dezembro de 2026, 03:05'
    assert.equal(ehCartaoBancario(pix), false)
    assert.equal(interpretarLeitura(pix).pagamento, 'pix')

    const wallet = 'Loja Exemplo\nR$ 33,24\ndomingo, 13 de dez., às 09:53\nCompra feita em celular\nCartão Banco Exemplo Mastercard ••1234'
    assert.equal(ehCartaoBancario(wallet), false)
    assert.equal(interpretarLeitura(wallet).comprovante?.favorecido, 'Loja Exemplo')

    const ton = 'VIA CLIENTE ton\nAUT: 123456\nCREDITO PARCELADO 3X\nVALOR: R$ 90,00\nParcela 1 de 3'
    assert.equal(ehCartaoBancario(ton), false)
    assert.equal(interpretarLeitura(ton).total, 90)
    assert.equal(interpretarLeitura(ton).comprovante?.parcelas, 3)

    assert.equal(ehCartaoBancario('LOJA EXEMPLO\n30/12/2026\nR$ 10,00'), false)
  })

  it('pré-processamento do print escuro preserva texto fino e fraco', () => {
    const w = 20, h = 20
    const g = new Uint8ClampedArray(w * h)
    g[10 * w + 10] = 255
    g[12 * w + 10] = 90
    const p = prepararCinzaCartao(g, w, h)
    assert.equal(p[0], 255)
    assert.equal(p[10 * w + 10], 0)
    assert.ok(p[12 * w + 10] < 180)
    assert.ok(p[10 * w + 9] < 255)
  })
})

let canvasMod: any = null
try { canvasMod = await import('@napi-rs/canvas' as string) } catch { canvasMod = null }
const raiz = dirname(fileURLToPath(import.meta.url))

describe('OCR completo do print escuro sintético de compra no cartão', { skip: !canvasMod, timeout: 240_000 }, () => {
  it('extrai valor e crédito da imagem 1080x2400, inclusive comprimida', async () => {
    const { createCanvas, loadImage } = canvasMod
    const g = globalThis as any
    const docAntes = g.document, bmpAntes = g.createImageBitmap
    const doc: any = function () {}
    doc.createElement = (t: string) => {
      if (t !== 'canvas') throw new Error(t)
      const c: any = createCanvas(1, 1)
      c.toBlob = (cb: (b: unknown) => void, tipo?: string) => cb(c.toBuffer(tipo === 'image/jpeg' ? 'image/jpeg' : 'image/png'))
      return c
    }
    g.document = doc
    g.createImageBitmap = async (b: any) => {
      if (b?.width && !Buffer.isBuffer(b) && !b.arrayBuffer) return b
      const im = await loadImage(Buffer.isBuffer(b) ? b : Buffer.from(await b.arrayBuffer()))
      const c: any = createCanvas(im.width, im.height)
      c.getContext('2d').drawImage(im, 0, 0)
      c.close = () => {}
      return c
    }
    const tmp = mkdtempSync(join(tmpdir(), 'financas-cartao-'))
    try {
      const png = join(raiz, 'fixtures/cartao-detalhe-escuro.png')
      const jpg = join(tmp, 'comprimido.jpg')
      execFileSync('python3', ['-c', [
        'import sys',
        'from PIL import Image, ImageFilter, ImageEnhance',
        'im = Image.open(sys.argv[1]).convert("RGB")',
        'im = ImageEnhance.Brightness(im).enhance(0.75).filter(ImageFilter.GaussianBlur(0.8))',
        'im.save(sys.argv[2], "JPEG", quality=55)',
      ].join('\n'), png, jpg])
      const px = pixelsDoPng(png)
      assert.equal(px.w, 1080); assert.equal(px.h, 2400)
      for (const arquivo of [png, jpg]) {
        const texto = await executarOCR(new Blob([readFileSync(arquivo)], { type: arquivo === png ? 'image/png' : 'image/jpeg' }))
        const r = interpretarLeitura(texto)
        console.log('print escuro →', JSON.stringify({ total: r.total, pagamento: r.pagamento, loja: r.comprovante?.favorecido, data: r.data, hora: r.hora }))
        assert.equal(r.total, 54.9, texto)
        assert.equal(r.pagamento, 'credito', texto)
        assert.equal(r.comprovante?.favorecido, 'DROGARIA EXEMPLO CIDADE', texto)
        assert.equal(r.data, '2026-12-30', texto)
        assert.equal(r.hora, '03:05', texto)
        assert.equal(parcelamentoLido(r.comprovante, 'despesa').parcelado, false)
      }
    } finally {
      g.document = docAntes; g.createImageBitmap = bmpAntes
      rmSync(tmp, { recursive: true, force: true })
    }
  })
})
