// E2E do leitor com PDF no BUILD DE PRODUÇÃO (vite preview): PDF digital, PDF sem tipo e PDF escaneado.
// Uso: npm run build && node scripts/e2e-pdf.mjs <pasta-com-pdfs> [dist] [porta]
import { preview } from 'vite'
import puppeteer from 'puppeteer-core'
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const [dirPdf, dist = 'dist', porta = '4190'] = process.argv.slice(2)
const fixtures = await import(resolve('tests/fixtures.ts')).catch(() => null)
const pix = fixtures?.pixNubank ?? readFileSync('tests/fixtures.ts', 'utf8').match(/export const pixNubank = `([^`]+)`/)[1]
const nfce = readFileSync('tests/fixtures.ts', 'utf8').match(/export const carrefourNfce = `([^`]+)`/)[1]
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] })
// 1) gera os PDFs fictícios com o próprio Chrome
{
  const p = await browser.newPage()
  await p.setContent(`<div style="font:14px Arial;padding:40px">${pix.split('\n').map((l) => `<div>${esc(l)}</div>`).join('')}</div>`)
  await p.pdf({ path: join(dirPdf, 'pix-texto.pdf'), format: 'A4' })
  const qr = readFileSync(join(dirPdf, 'qr.png')).toString('base64')
  await p.setContent(`<div style="font:12px monospace;padding:30px;width:320px">${nfce.split('\n').map((l) => `<div>${esc(l)}</div>`).join('')}<img src="data:image/png;base64,${qr}" style="width:180px;margin-top:10px"></div>`)
  await p.pdf({ path: join(dirPdf, 'nfce-texto.pdf'), width: '100mm', height: '260mm' })
  copyFileSync(join(dirPdf, 'pix-texto.pdf'), join(dirPdf, 'pix-sem-extensao')) // simula arquivo do WhatsApp/Drive sem tipo
  await p.close()
}

const server = await preview({ root: process.cwd(), build: { outDir: dist }, preview: { port: Number(porta), strictPort: true }, logLevel: 'error' })
const base = `http://localhost:${porta}`
const casos = ['pix-texto.pdf', 'pix-sem-extensao', 'nfce-texto.pdf', 'nfce-escaneado.pdf']
const res = []
for (const arq of casos) {
  const ctx = await browser.createBrowserContext()
  const p = await ctx.newPage()
  const erros = []
  p.on('console', (m) => { if (m.type() === 'error') erros.push(m.text().slice(0, 160)) })
  p.on('pageerror', (e) => erros.push(String(e).slice(0, 160)))
  p.on('requestfailed', (r) => erros.push('falhou ' + r.url().slice(0, 120)))
  p.on('response', (r) => { if (r.status() >= 400) erros.push(`${r.status()} ${r.url().slice(0, 120)}`) })
  await p.goto(base + '/#/importar/nota', { waitUntil: 'networkidle0' })
  const inputs = await p.$$('input[type=file]')
  const inp = inputs[inputs.length - 1] // "Escolher arquivo"
  const t0 = Date.now()
  await inp.uploadFile(join(dirPdf, arq))
  let estado = 'tempo esgotado'
  try {
    await p.waitForFunction(() => /Lido via:/.test(document.body.innerText), { timeout: 150_000 })
    estado = 'ok'
  } catch { /* */ }
  const tela = await p.evaluate(() => {
    const t = document.body.innerText
    const lido = t.match(/Lido via:[^\n]*/)?.[0]
    const valor = [...document.querySelectorAll('input')].map((i) => i.value).find((v) => /^\d+,\d{2}$/.test(v))
    const datas = [...document.querySelectorAll('input[type=date]')].map((i) => i.value)
    return { lido, valor, data: datas[0], temPDF: /Arquivo PDF|Abrir PDF/.test(t), trecho: t.slice(0, 200) }
  })
  res.push({ arq, estado, ms: Date.now() - t0, ...tela, erros: [...new Set(erros)].slice(0, 5) })
  console.log(JSON.stringify(res[res.length - 1]))
  await ctx.close()
}
writeFileSync(join(dirPdf, `resultado-${porta}.json`), JSON.stringify(res, null, 1))
await browser.close(); server.httpServer.close()
