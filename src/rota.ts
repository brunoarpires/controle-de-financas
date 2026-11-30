import { useEffect, useState } from 'react'

export function useRota() {
  const [r, setR] = useState(location.hash.slice(1) || '/')
  useEffect(() => { const f = () => { setR(location.hash.slice(1) || '/'); window.scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return r
}
export const ir = (r: string) => { location.hash = r }

/** Caminho da rota hash, sem `?query`. */
export function caminhoRota(rota: string) {
  const s = (rota.startsWith('#') ? rota.slice(1) : rota).split('?')[0] || '/'
  return s || '/'
}

/** Tipo pedido ao abrir o leitor (`#/importar/nota?tipo=receita` ou `#/importar/nota/receita`). */
export function tipoImportarNota(rota: string): 'receita' | 'despesa' | undefined {
  const raw = rota.startsWith('#') ? rota.slice(1) : rota
  const [path, qs] = raw.split('?')
  const q = new URLSearchParams(qs ?? '')
  const doQuery = q.get('tipo')
  const doPath = path.split('/').filter(Boolean).pop()
  const t = doQuery || doPath
  if (t === 'receita' || t === 'despesa') return t
}
