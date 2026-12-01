import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { useCategorias } from './hooks'
import { hojeISO, mesAtual } from './utils'
import { alertasOrcamento, avisosAtivos, isoMaisDias, parcelasNoPeriodo } from './avisos'
import { aplicarAtualizacao, infoParaAviso, iniciarDetector, VERSAO_INSTALADA, type EstadoAtualizacao } from './atualizacao'

export function useAvisos() {
  const [estadoAtualizacao, setEstadoAtualizacao] = useState<EstadoAtualizacao>({ publicada: null, swAguardando: false })
  const [atualizando, setAtualizando] = useState(false)
  useEffect(() => iniciarDetector(setEstadoAtualizacao), [])

  const categorias = useCategorias()
  const transacoes = useLiveQuery(() => db.transacoes.toArray(), []) ?? []
  const orcamentos = useLiveQuery(() => db.orcamentos.toArray(), []) ?? []
  const mes = mesAtual()
  const hoje = hojeISO()

  const infoAtualizacao = useMemo(
    () => infoParaAviso(VERSAO_INSTALADA, estadoAtualizacao.publicada, estadoAtualizacao.swAguardando),
    [estadoAtualizacao],
  )

  const avisos = useMemo(() => {
    const doMes = transacoes.filter((t) => t.data.startsWith(mes))
    const gastos = new Map<string, number>()
    for (const t of doMes) {
      if (t.tipo === 'despesa') gastos.set(t.categoriaId, (gastos.get(t.categoriaId) ?? 0) + t.valor)
    }
    return avisosAtivos({
      atualizacao: infoAtualizacao,
      alertasOrcamento: alertasOrcamento(orcamentos, categorias, gastos),
      transacoesDoMes: doMes.length,
      transacoesAnteriores: transacoes.filter((t) => t.data < `${mes}-01`).length,
      mes,
      parcelasProximas: parcelasNoPeriodo(transacoes, hoje, isoMaisDias(hoje, 7)),
    })
  }, [transacoes, orcamentos, categorias, mes, hoje, infoAtualizacao])

  async function atualizarApp() {
    setAtualizando(true)
    try { await aplicarAtualizacao() } catch { setAtualizando(false) }
  }

  return { avisos, atualizarApp, atualizando }
}
