import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  escolherEstabelecimento, interpretarTextoOCR, mesmaNotaSefaz, nomeEstabelecimentoPlausivel,
} from '../src/nota.ts'
import { consultarNfceSefaz } from '../src/nfceApi.ts'
import { conexaoDerrubada } from '../api/nfce.ts'

// Chave fictícia com dígito verificador válido (AAMM = 2612 → dezembro/2026)
function chaveFicticia(aamm: string) {
  const base = '35' + aamm + '12345678000195' + '65001' + '000123456' + '1' + '00012345'
  let s = 0, p = 2
  for (let i = 42; i >= 0; i--) { s += +base[i] * p; p = p === 9 ? 2 : p + 1 }
  const dv = s % 11 < 2 ? 0 : 11 - (s % 11)
  return base + dv
}
const chave = chaveFicticia('2612')
const urlQr = `https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=${chave}|2|1|1|ABCDEF`

describe('mesma nota na consulta à SEFAZ', () => {
  it('QR (link) e OCR (chave) da mesma nota são a mesma consulta', () => {
    assert.equal(mesmaNotaSefaz({ url: urlQr, chave }, { chave }), true)
    assert.equal(mesmaNotaSefaz({ url: urlQr }, { chave }), true)
  })
  it('notas diferentes não são a mesma consulta', () => {
    const outra = chaveFicticia('2611')
    assert.equal(mesmaNotaSefaz({ chave }, { chave: outra }), false)
  })
})

describe('nome do estabelecimento', () => {
  it('rejeita sujeira do OCR', () => {
    assert.equal(nomeEstabelecimentoPlausivel('o o o ns RARA SS RSS NO 55225 5 RU'), false)
    assert.equal(nomeEstabelecimentoPlausivel(''), false)
    assert.equal(nomeEstabelecimentoPlausivel('|| --'), false)
  })
  it('aceita nomes de verdade', () => {
    for (const n of ['MERCADO EXEMPLO LTDA', 'Padaria Pão Quente', 'Supermercado Varandas', 'DROGARIA SAO PAULO S.A.', 'Loja 12'])
      assert.equal(nomeEstabelecimentoPlausivel(n), true, n)
  })
  it('OCR descarta a linha sem sentido e usa a próxima linha boa', () => {
    const t = interpretarTextoOCR('o o o ns RARA SS RSS NO 55225 5 RU\nPADARIA EXEMPLO LTDA\nCNPJ: 12.345.678/0001-95\nVALOR TOTAL R$ 40,07')
    assert.equal(t.estabelecimento, 'PADARIA EXEMPLO LTDA')
  })
  it('OCR só com sujeira não preenche o estabelecimento', () => {
    const t = interpretarTextoOCR('o o o ns RARA SS RSS NO 55225 5 RU\nCNPJ: 12.345.678/0001-95\nVALOR TOTAL R$ 40,07')
    assert.equal(t.estabelecimento, undefined)
  })
  it('sem nome da SEFAZ, o nome do CNPJ (BrasilAPI) vale mais que o palpite do OCR', () => {
    assert.equal(escolherEstabelecimento('o o o ns RARA SS RSS NO 55225 5 RU', 'Padaria Exemplo Central Ltda', false), 'Padaria Exemplo Central Ltda')
    assert.equal(escolherEstabelecimento('Outro Nome Lido', 'Padaria Exemplo Central Ltda', false), 'Padaria Exemplo Central Ltda')
  })
  it('nome vindo da SEFAZ é mantido', () => {
    assert.equal(escolherEstabelecimento('Padaria da SEFAZ', 'Padaria Exemplo Central Ltda', true), 'Padaria da SEFAZ')
  })
  it('sem SEFAZ e sem CNPJ, fica o OCR, desde que não seja sujeira', () => {
    assert.equal(escolherEstabelecimento('Padaria Exemplo', '', false), 'Padaria Exemplo')
    assert.equal(escolherEstabelecimento('o o o ns RARA SS RSS NO 55225 5 RU', undefined, false), undefined)
  })
})

describe('consulta à SEFAZ sem repetição lenta', () => {
  const fetchOriginal = globalThis.fetch
  after(() => { globalThis.fetch = fetchOriginal })

  it('erro 502 do servidor: uma chamada só, sem repetir', async () => {
    let n = 0
    globalThis.fetch = (async () => { n++; return new Response(JSON.stringify({ erro: 'fetch failed' }), { status: 502 }) }) as typeof fetch
    assert.equal(await consultarNfceSefaz({ chave }), null)
    assert.equal(n, 1)
  })
  it('falha de rede: uma chamada só', async () => {
    let n = 0
    globalThis.fetch = (async () => { n++; throw new TypeError('fetch failed') }) as typeof fetch
    assert.equal(await consultarNfceSefaz({ chave }), null)
    assert.equal(n, 1)
  })
  it('só conexão derrubada (ECONNRESET) conta como falha rápida; timeout não', () => {
    const reset = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } })
    assert.equal(conexaoDerrubada(reset), true)
    const tempo = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' })
    assert.equal(conexaoDerrubada(tempo), false)
    assert.equal(conexaoDerrubada(new TypeError('fetch failed')), false)
  })
})

/*
 * Fluxo completo (QR → SEFAZ → OCR → CNPJ) em Node, com canvas do @napi-rs/canvas no lugar do navegador.
 * Nota fictícia com QR Code. Pulado se o canvas não estiver instalado.
 */
const raiz = dirname(fileURLToPath(import.meta.url))
let canvasMod: any = null
try { canvasMod = await import('@napi-rs/canvas') } catch { canvasMod = null }

describe('leitura completa da nota sem consultar a SEFAZ duas vezes', { skip: !canvasMod, timeout: 180_000 }, () => {
  let analisarNota: typeof import('../src/nota.ts').analisarNota
  const chamadas: string[] = []
  let respostaSefaz: () => Response

  before(async () => {
    const { createCanvas, loadImage } = canvasMod
    const g = globalThis as any
    // document como função: o tesseract.js continua no modo Node
    const doc: any = function () {}
    doc.createElement = (t: string) => {
      if (t !== 'canvas') throw new Error(t)
      const c: any = createCanvas(1, 1)
      // tesseract.js em Node lê Buffer, não Blob
      c.toBlob = (cb: (b: unknown) => void, tipo?: string) => cb(c.toBuffer(tipo === 'image/jpeg' ? 'image/jpeg' : 'image/png'))
      return c
    }
    g.document = doc
    g.createImageBitmap = async (b: Blob) => {
      const im = await loadImage(Buffer.from(await b.arrayBuffer()))
      const c: any = createCanvas(im.width, im.height)
      c.getContext('2d').drawImage(im, 0, 0)
      c.close = () => {}
      return c
    }
    // import ?url do Vite (zxing .wasm) vira o caminho do arquivo
    const loader = join(raiz, 'wasm-url-loader-teste.mjs')
    const { writeFileSync } = await import('node:fs')
    writeFileSync(loader, `export async function resolve(spec, ctx, next) {\n  const r = await next(spec.endsWith('?url') ? spec.slice(0, -4) : spec, ctx)\n  if (r.url.endsWith('.wasm')) return { url: 'file://${join(raiz, 'wasm-url-teste.mjs')}', shortCircuit: true }\n  return r\n}\n`)
    writeFileSync(join(raiz, 'wasm-url-teste.mjs'), `export default ${JSON.stringify(join(raiz, '../node_modules/zxing-wasm/dist/reader/zxing_reader.wasm'))}\n`)
    register(loader, import.meta.url)
    const { db } = await import('../src/db.ts')
    ;(db as any).cnpjCache = { get: async () => undefined, put: async () => {} }
    analisarNota = (await import('../src/nota.ts')).analisarNota
    g.fetch = async (u: any) => {
      const url = String(u)
      chamadas.push(url)
      if (url.includes('/api/nfce')) return respostaSefaz()
      if (url.includes('/api/ocr')) return new Response('', { status: 503 })
      if (url.includes('brasilapi.com.br')) return new Response(JSON.stringify({
        razao_social: 'PADARIA EXEMPLO CENTRAL LTDA', nome_fantasia: '', descricao_tipo_de_logradouro: 'RUA',
        logradouro: 'DAS FLORES', numero: '100', bairro: 'CENTRO', municipio: 'SANTOS', uf: 'SP',
      }), { status: 200 })
      return new Response('{}', { status: 404 })
    }
  })
  after(async () => {
    const { rmSync } = await import('node:fs')
    rmSync(join(raiz, 'wasm-url-teste.mjs'), { force: true })
    rmSync(join(raiz, 'wasm-url-loader-teste.mjs'), { force: true })
  })

  const ler = async (arquivo: string) => {
    chamadas.length = 0
    const r = await analisarNota(new Blob([readFileSync(join(raiz, 'fixtures', arquivo))], { type: 'image/png' }), () => {})
    return { r, sefaz: chamadas.filter((c) => c.includes('/api/nfce')).length }
  }

  it('SEFAZ falhou pelo QR e o OCR achou a mesma chave: consulta uma vez só', async () => {
    respostaSefaz = () => new Response(JSON.stringify({ erro: 'fetch failed' }), { status: 502 })
    const { r, sefaz } = await ler('nfce-sintetica-qr.png')
    assert.ok(r.fontes.includes('QR Code'), 'QR lido')
    assert.equal(r.chave, chave)
    assert.equal(sefaz, 1)
  })

  it('SEFAZ falhou: estabelecimento vem do cadastro do CNPJ, não da sujeira do OCR', async () => {
    respostaSefaz = () => new Response(JSON.stringify({ erro: 'fetch failed' }), { status: 502 })
    const { r, sefaz } = await ler('nfce-sintetica-ocr-lixo.png')
    assert.equal(sefaz, 1)
    assert.equal(r.estabelecimento, 'Padaria Exemplo Central Ltda')
    assert.ok(r.fontes.includes('BrasilAPI (CNPJ)'))
  })

  it('SEFAZ respondeu com o nome: mantém o nome da SEFAZ', async () => {
    respostaSefaz = () => new Response(JSON.stringify({ estabelecimento: 'Padaria da SEFAZ', total: 40.07, data: '2026-12-15', chave }), { status: 200 })
    const { r, sefaz } = await ler('nfce-sintetica-qr.png')
    assert.equal(sefaz, 1)
    assert.equal(r.estabelecimento, 'Padaria da SEFAZ')
  })
})
