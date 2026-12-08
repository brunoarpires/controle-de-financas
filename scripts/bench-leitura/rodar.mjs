// Mede a leitura (QR e OCR) nas fotos sintéticas, rodando o código real do app no Chrome headless.
// Uso: node scripts/bench-leitura/rodar.mjs <pasta-fotos> <saida.json> [qr|ocr|ambos]
import { createServer } from 'vite'
import puppeteer from 'puppeteer-core'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [dir, saida, modo = 'ambos'] = process.argv.slice(2)
const gab = JSON.parse(readFileSync(join(dir, 'gabarito.json'), 'utf8'))
const server = await createServer({ server: { port: Number(process.env.PORTA ?? 5199), hmr: false, watch: null }, logLevel: 'error' })
await server.listen()
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] })
const page = await browser.newPage()
page.on('console', (m) => { if (m.type() === 'error') console.error('[page]', m.text()) })
await page.goto(`http://localhost:${process.env.PORTA ?? 5199}/scripts/bench-leitura/index.html`)
await page.waitForFunction('window.pronto === true', { timeout: 60000 })
const res = []
const cnpjFmt = (c) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
for (const g of gab) {
  const b64 = readFileSync(join(dir, g.arquivo)).toString('base64')
  const r = await page.evaluate((b, m) => window.ler(b, m), b64, modo)
  const ok = {
    qr: r.qr === undefined ? undefined : r.qr === g.url,
    total: r.total === undefined && modo === 'qr' ? undefined : r.total === g.total,
    data: modo === 'qr' ? undefined : r.data === g.data,
    cnpj: modo === 'qr' ? undefined : r.cnpj === cnpjFmt(g.cnpj),
  }
  res.push({ ...g, ...r, ok })
  console.log(g.arquivo, g.modo, 'dif', g.dificuldade, JSON.stringify(ok), r.msQr ?? '', r.msOcr ?? '', modo !== 'qr' ? `total=${r.total} data=${r.data}` : '')
}
const taxa = (k) => { const v = res.map((x) => x.ok[k]).filter((x) => x !== undefined); return v.length ? `${v.filter(Boolean).length}/${v.length}` : '-' }
console.log('RESUMO', JSON.stringify({ qr: taxa('qr'), total: taxa('total'), data: taxa('data'), cnpj: taxa('cnpj') }))
writeFileSync(saida, JSON.stringify(res, null, 1))
await browser.close(); await server.close()
