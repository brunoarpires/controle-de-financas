/** Utilitários de teste: emulam em Node o pré-processamento do navegador (cinza → inverte se escuro → contraste) usando Pillow. */
import { execFileSync } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

export function pixelsDoPng(caminho: string): { gray: Uint8ClampedArray; w: number; h: number } {
  const py = `
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('L')
sys.stdout.buffer.write(im.size[0].to_bytes(4,'little') + im.size[1].to_bytes(4,'little') + im.tobytes())
`
  const buf = execFileSync('python3', ['-c', py, caminho], { maxBuffer: 50 * 1024 * 1024 })
  return { gray: new Uint8ClampedArray(buf.subarray(8)), w: buf.readUInt32LE(0), h: buf.readUInt32LE(4) }
}

export function escreverPngCinza(caminho: string, gray: Uint8ClampedArray, w: number, h: number) {
  const dir = join(tmpdir(), 'financas-ocr-util'); mkdirSync(dir, { recursive: true })
  const raw = join(dir, 'gray-' + process.pid + '-' + Math.random().toString(36).slice(2) + '.bin')
  writeFileSync(raw, gray)
  const py = `
import sys
from PIL import Image
w, h = int(sys.argv[2]), int(sys.argv[3])
Image.frombytes('L', (w, h), open(sys.argv[1], 'rb').read()).convert('RGB').save(sys.argv[4], 'PNG')
`
  execFileSync('python3', ['-c', py, raw, String(w), String(h), caminho])
}
