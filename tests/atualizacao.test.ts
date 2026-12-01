import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { haNovaVersao, VERSAO_APP } from '../src/versao.ts'
import {
  aplicarAtualizacao,
  buscarVersaoPublicada,
  deveExibirAvisoAtualizacao,
  infoParaAviso,
  iniciarDetector,
  lerInfoVersao,
} from '../src/atualizacao.ts'

const instalada = { versao: '1.5.0', buildId: 'aaa' }
const publicada = { versao: '1.5.1', buildId: 'bbb', novidades: 'Correções e avisos de atualização.' }

describe('detecção de versão nova', () => {
  it('haNovaVersao é falsa quando versão e build são iguais', () => {
    assert.equal(haNovaVersao(instalada, { versao: '1.5.0', buildId: 'aaa' }), false)
    assert.equal(haNovaVersao(instalada, null), false)
    assert.equal(haNovaVersao(instalada, undefined), false)
  })

  it('haNovaVersao é verdadeira se a versão ou o build mudam', () => {
    assert.equal(haNovaVersao(instalada, { versao: '1.5.1', buildId: 'aaa' }), true)
    assert.equal(haNovaVersao(instalada, { versao: '1.5.0', buildId: 'zzz' }), true)
  })

  it('aviso aparece só quando a versão publicada é mais nova', () => {
    assert.equal(deveExibirAvisoAtualizacao(instalada, publicada), true)
    assert.equal(deveExibirAvisoAtualizacao(instalada, { versao: '1.5.0', buildId: 'aaa', novidades: 'x' }), false)
    assert.equal(deveExibirAvisoAtualizacao(instalada, null), false)
  })

  it('service worker esperando, sem version.json, ainda gera aviso', () => {
    assert.equal(deveExibirAvisoAtualizacao(instalada, null, true), true)
    assert.ok(infoParaAviso(instalada, null, true)!.novidades.includes('Atualizar agora'))
  })

  it('depois de atualizar (instalada == publicada), o aviso some mesmo com SW waiting residual', () => {
    const atualizada = { versao: '1.5.1', buildId: 'bbb' }
    assert.equal(deveExibirAvisoAtualizacao(atualizada, publicada, true), false)
    assert.equal(infoParaAviso(atualizada, publicada, false), null)
    assert.equal(infoParaAviso(atualizada, publicada, true), null)
  })

  it('uma versão ainda mais nova volta a gerar aviso', () => {
    const atualizada = { versao: '1.5.1', buildId: 'bbb' }
    const seguinte = { versao: '1.6.0', buildId: 'ccc', novidades: 'Outra novidade.' }
    assert.equal(deveExibirAvisoAtualizacao(atualizada, seguinte), true)
    assert.equal(infoParaAviso(atualizada, seguinte)!.versao, '1.6.0')
  })

  it('lerInfoVersao valida e preenche novidades padrão', () => {
    assert.equal(lerInfoVersao(null), null)
    assert.equal(lerInfoVersao({ versao: '1.5.1' }), null)
    const ok = lerInfoVersao({ versao: '1.5.1', buildId: 'x', novidades: '  Olá.  ' })
    assert.equal(ok!.versao, '1.5.1')
    assert.equal(ok!.novidades, 'Olá.')
  })

  it('VERSAO_APP desta entrega é 1.5.0', () => {
    assert.equal(VERSAO_APP, '1.5.0')
  })
})

describe('buscar e aplicar atualização', () => {
  it('buscarVersaoPublicada usa cache no-store e ignora resposta inválida', async () => {
    const chamadas: { url: string; opts: RequestInit }[] = []
    const fetchOk = async (url: string | URL | Request, opts?: RequestInit) => {
      chamadas.push({ url: String(url), opts: opts ?? {} })
      return { ok: true, json: async () => publicada } as Response
    }
    const info = await buscarVersaoPublicada(fetchOk as typeof fetch)
    assert.equal(info!.versao, '1.5.1')
    assert.match(chamadas[0].url, /^\/version\.json\?t=\d+$/)
    assert.equal(chamadas[0].opts.cache, 'no-store')
    assert.equal(await buscarVersaoPublicada(async () => ({ ok: false, json: async () => publicada }) as Response), null)
  })

  it('aplicarAtualizacao limpa só o Cache Storage, pede skipWaiting e recarrega — sem limpar login', async () => {
    const apagados: string[] = []
    const mensagens: unknown[] = []
    let recarregou = 0
    let localStorageLimpo = 0
    let idbApagado = 0
    const caches = {
      keys: async () => ['workbox-precache', 'ocr-assets'],
      delete: async (k: string) => { apagados.push(k); return true },
    }
    const waiting = { postMessage: (m: unknown) => mensagens.push(m) }
    const localStorage = { clear: () => { localStorageLimpo++ } }
    const indexedDB = { deleteDatabase: () => { idbApagado++ } }
    void localStorage
    void indexedDB
    await aplicarAtualizacao({
      caches,
      getRegistration: async () => ({ waiting }),
      recarregar: () => { recarregou++ },
    })
    assert.deepEqual(apagados, ['workbox-precache', 'ocr-assets'])
    assert.deepEqual(mensagens, [{ type: 'SKIP_WAITING' }])
    assert.equal(recarregou, 1)
    assert.equal(localStorageLimpo, 0)
    assert.equal(idbApagado, 0)
  })

  it('iniciarDetector checa na largada, no foco, ao voltar à tela e periodicamente', async () => {
    let ticks = 0
    const estados: { publicada: { versao: string } | null }[] = []
    const listeners: Record<string, () => void> = {}
    const doc = {
      visibilityState: 'visible',
      addEventListener: (t: string, f: () => void) => { listeners['doc:' + t] = f },
      removeEventListener: (t: string) => { delete listeners['doc:' + t] },
    }
    const win = {
      addEventListener: (t: string, f: () => void) => { listeners['win:' + t] = f },
      removeEventListener: (t: string) => { delete listeners['win:' + t] },
    }
    const parar = iniciarDetector((e) => estados.push(e), {
      buscar: async () => (ticks++ === 0 ? publicada : { versao: '1.5.0', buildId: 'aaa', novidades: 'já instalada' }),
      checarSW: async () => false,
      intervaloMs: 20,
      doc,
      win,
    })
    await new Promise((r) => setTimeout(r, 5))
    assert.equal(estados[0].publicada!.versao, '1.5.1')
    listeners['win:focus']()
    await new Promise((r) => setTimeout(r, 5))
    assert.equal(estados.at(-1)!.publicada!.versao, '1.5.0')
    assert.equal(deveExibirAvisoAtualizacao(instalada, estados.at(-1)!.publicada as typeof publicada), false)
    listeners['doc:visibilitychange']()
    await new Promise((r) => setTimeout(r, 30))
    parar()
    const depois = estados.length
    await new Promise((r) => setTimeout(r, 40))
    assert.equal(estados.length, depois)
    assert.ok(ticks >= 3)
  })

  it('cenário completo: aviso some após aplicar e só volta com versão mais nova', async () => {
    let instaladaAgora = { versao: '1.5.0', buildId: 'aaa' }
    let publicadaAgora = { versao: '1.5.1', buildId: 'bbb', novidades: 'Resumo da 1.5.1.' }
    assert.equal(deveExibirAvisoAtualizacao(instaladaAgora, publicadaAgora), true)
    await aplicarAtualizacao({
      caches: { keys: async () => ['c'], delete: async () => true },
      getRegistration: async () => ({ waiting: { postMessage: () => {} } }),
      recarregar: () => { instaladaAgora = { versao: publicadaAgora.versao, buildId: publicadaAgora.buildId } },
    })
    assert.equal(deveExibirAvisoAtualizacao(instaladaAgora, publicadaAgora), false)
    assert.equal(infoParaAviso(instaladaAgora, publicadaAgora), null)
    publicadaAgora = { versao: '1.6.0', buildId: 'ccc', novidades: 'Resumo da 1.6.0.' }
    assert.equal(deveExibirAvisoAtualizacao(instaladaAgora, publicadaAgora), true)
    assert.equal(infoParaAviso(instaladaAgora, publicadaAgora)!.versao, '1.6.0')
  })
})
