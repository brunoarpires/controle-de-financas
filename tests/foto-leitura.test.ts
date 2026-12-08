import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { acharPapel, esticarContraste, limiarOtsu, normalizarIluminacao, pareceFotoDeCamera, pontuarQR } from '../src/fotoPreparo.ts'
import { montarUrlConsulta, normalizarUrlQr, notaSemDados, parseHtmlNfce, hostPermitido } from '../api/lib/nfce-parse.ts'
import { avisoLeitura } from '../src/nota.ts'

const dir = dirname(fileURLToPath(import.meta.url))

/** Mesa escura com um cupom claro inclinado e linhas de "texto". */
function fotoSintetica(w: number, h: number, anguloGraus: number) {
  const g = new Uint8ClampedArray(w * h).fill(70)
  const cx = w / 2, cy = h / 2, a = anguloGraus * Math.PI / 180
  const pw = w * 0.35, ph = h * 0.75
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x - cx, dy = y - cy
    const u = dx * Math.cos(a) + dy * Math.sin(a), v = -dx * Math.sin(a) + dy * Math.cos(a)
    if (Math.abs(u) < pw / 2 && Math.abs(v) < ph / 2) g[y * w + x] = (Math.floor(v + ph / 2) % 12 < 3 && Math.abs(u) < pw * 0.4) ? 40 : 225
  }
  return g
}

describe('preparo de foto de celular', () => {
  it('Otsu separa mesa e papel', () => {
    const g = new Uint8ClampedArray(1000); g.fill(60, 0, 500); g.fill(220, 500)
    const t = limiarOtsu(g)
    assert.ok(t >= 60 && t < 220, `limiar ${t}`)
  })

  it('acha o cupom na mesa e mede a inclinação', () => {
    const w = 300, h = 400
    const reg = acharPapel(fotoSintetica(w, h, 8), w, h)
    assert.ok(reg, 'deveria achar o papel')
    assert.ok(reg!.fracao > 0.15 && reg!.fracao < 0.5, `fração ${reg!.fracao}`)
    assert.ok(reg!.x > 60 && reg!.x + reg!.w < 260, `caixa x ${reg!.x}..${reg!.x + reg!.w}`)
    // eixo maior ~ vertical inclinado 8° → endireita girando ~8°
    assert.ok(Math.abs(Math.abs(reg!.angulo) - 8) < 2.5, `ângulo ${reg!.angulo}`)
  })

  it('não recorta quando o texto ocupa a imagem toda ou não há texto', () => {
    const w = 200, h = 300
    const cheio = new Uint8ClampedArray(w * h).fill(235)
    for (let y = 0; y < h; y += 6) for (let x = 0; x < w; x++) if (x % 5 < 3) cheio[y * w + x] = 30
    assert.equal(acharPapel(cheio, w, h), null)
    assert.equal(acharPapel(new Uint8ClampedArray(w * h).fill(200), w, h), null)
  })

  it('tira sombra: papel fica uniforme e o texto continua escuro', () => {
    const w = 240, h = 240
    const g = new Uint8ClampedArray(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const luz = 0.45 + 0.55 * (x / w) // sombra forte à esquerda
      const texto = y % 20 < 4 && x % 30 < 20
      g[y * w + x] = Math.round((texto ? 50 : 230) * luz)
    }
    const n = esticarContraste(normalizarIluminacao(g, w, h, 24), 0.5)
    const papelEsq = n[10 * w + 15 + 3 * w * 2], papelDir = n[10 * w + 225 + 3 * w * 2]
    assert.ok(Math.abs(papelEsq - papelDir) < 30, `papel esq ${papelEsq} dir ${papelDir}`)
    assert.ok(n[1 * w + 5] < 110 && n[1 * w + 215] < 110, 'texto escuro dos dois lados')
  })

  it('reconhece foto de câmera vs print', () => {
    assert.equal(pareceFotoDeCamera(3000, 4000), true)
    assert.equal(pareceFotoDeCamera(4032, 3024), true)
    assert.equal(pareceFotoDeCamera(1080, 2400), false) // print de celular
    assert.equal(pareceFotoDeCamera(800, 1000), false)
  })

  it('prefere o QR da NFC-e a outros QRs do cupom', () => {
    const nfce = 'https://www.nfce.fazenda.sp.gov.br/qrcode?p=35261212345678000195650010000123451000012345|2|1|1|ABC'
    assert.equal(pontuarQR(nfce), 3)
    assert.equal(pontuarQR('https://promo.exemplo.com/cupom'), 0)
    assert.ok(pontuarQR(nfce) > pontuarQR('00020126580014br.gov.bcb.pix'))
  })
})

describe('SEFAZ: link do QR e nota não encontrada', () => {
  const p = '35261212345678000195650010000123451000012345|2|1|1|0123456789ABCDEF0123456789ABCDEF01234567'
  it('aceita http, sem protocolo e com quebras de linha', () => {
    assert.equal(normalizarUrlQr(`http://www.nfce.fazenda.sp.gov.br/qrcode?p=${p}`), `https://www.nfce.fazenda.sp.gov.br/qrcode?p=${p}`)
    assert.equal(normalizarUrlQr(` www.nfce.fazenda.sp.gov.br/qrcode?p=${p}\n`), `https://www.nfce.fazenda.sp.gov.br/qrcode?p=${p}`)
    const r = montarUrlConsulta({ url: `http://www.nfce.fazenda.sp.gov.br/qrcode?p=${p}` })
    assert.match(r.fetchUrl, /^https:\/\/www\.nfce\.fazenda\.sp\.gov\.br\/NFCeConsultaPublica\/Paginas\/ConsultaQRCode\.aspx\?p=/)
    assert.equal(r.uf, '35')
  })
  it('libera portais estaduais com nomes diferentes, sem abrir para outros domínios', () => {
    for (const h of ['sat.sef.sc.gov.br', 'www.dfe.ms.gov.br', 'appnfc.sefa.pa.gov.br', 'nfce.set.rn.gov.br', 'www.nfce.se.gov.br', 'www.nfce.sefin.ro.gov.br', 'www.sefaznet.ac.gov.br']) assert.equal(hostPermitido(h), true, h)
    assert.equal(hostPermitido('sef.sc.gov.br.evil.com'), false)
    assert.equal(hostPermitido('set.exemplo.com'), false)
  })
  it('página da SEFAZ sem a nota vira "não encontrada" (e não sucesso vazio)', () => {
    const vazia = parseHtmlNfce(readFileSync(join(dir, 'fixtures/nfce-sp-nao-encontrada.html'), 'utf8'))
    assert.equal(notaSemDados(vazia), true)
    const ok = parseHtmlNfce(readFileSync(join(dir, 'fixtures/nfce-sp-exemplo.html'), 'utf8'))
    assert.equal(notaSemDados(ok), false)
  })
})

describe('aviso na revisão', () => {
  it('explica quando o QR foi lido mas a SEFAZ falhou', () => {
    const a = avisoLeitura({ itens: [], fontes: ['QR Code', 'OCR'], total: 10, data: '2026-01-01' }, true, 'sem resposta')
    assert.match(a!, /Li o QR Code/)
    assert.match(a!, /não respondeu/)
  })
  it('dá dica de foto quando não achou QR nem leu tudo', () => {
    assert.match(avisoLeitura({ itens: [], fontes: ['OCR'] }, true)!, /foto de perto/)
  })
  it('fica quieto quando a SEFAZ confirmou', () => {
    assert.equal(avisoLeitura({ itens: [], fontes: ['QR Code', 'SEFAZ'], total: 1, data: '2026-01-01' }, true), undefined)
  })
})
