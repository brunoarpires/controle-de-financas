/** Montagem pura da lista de avisos do app (sem I/O). */

export type TipoAviso =
  | 'atualizacao'
  | 'orcamento-estourado'
  | 'orcamento-perto'
  | 'parcela-proxima'
  | 'mes-sem-lancamentos'

export type Aviso = {
  id: string
  tipo: TipoAviso
  titulo: string
  corpo: string
  destino: string
  assinatura: string
}

export type AlertaOrcamento = {
  categoriaId: string
  nome: string
  icone: string
  limite: number
  gasto: number
}

export type ParcelaProxima = {
  id: string
  descricao: string
  data: string
  valor: number
  parcelaNumero: number
  parcelaTotal: number
}

/** Formata valor em reais sem esconder (o aviso precisa mostrar o número). */
export function brlAviso(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export function fmtDataAviso(d: string): string {
  const [y, mo, di] = d.split('-')
  return y && mo && di ? `${di}/${mo}/${y}` : d
}

export function isoMaisDias(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d + n)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

export function alertasOrcamento(
  orcamentos: Array<{ categoriaId: string; limite: number }>,
  categorias: Array<{ id: string; nome: string; icone: string }>,
  gastosPorCategoria: Map<string, number>,
): AlertaOrcamento[] {
  const cats = new Map(categorias.map((c) => [c.id, c]))
  const out: AlertaOrcamento[] = []
  for (const o of orcamentos) {
    if (!(o.limite > 0)) continue
    const c = cats.get(o.categoriaId)
    if (!c) continue
    const gasto = gastosPorCategoria.get(o.categoriaId) ?? 0
    if (gasto / o.limite >= 0.8) out.push({ categoriaId: o.categoriaId, nome: c.nome, icone: c.icone, limite: o.limite, gasto })
  }
  return out.sort((a, b) => b.gasto / b.limite - a.gasto / a.limite)
}

export function parcelasNoPeriodo(
  transacoes: Array<{ id: string; tipo: string; descricao: string; data: string; valor: number; parcelaNumero?: number; parcelaTotal?: number }>,
  hoje: string,
  ate: string,
): ParcelaProxima[] {
  return transacoes
    .filter((t) =>
      t.tipo === 'despesa'
      && (t.parcelaTotal ?? 0) >= 2
      && t.data >= hoje
      && t.data <= ate
    )
    .map((t) => ({
      id: t.id,
      descricao: t.descricao,
      data: t.data,
      valor: t.valor,
      parcelaNumero: t.parcelaNumero ?? 0,
      parcelaTotal: t.parcelaTotal ?? 0,
    }))
    .sort((a, b) => a.data.localeCompare(b.data) || a.descricao.localeCompare(b.descricao))
}

export function avisosAtivos(opts: {
  atualizacao?: { versao: string; buildId: string; novidades: string } | null
  alertasOrcamento?: AlertaOrcamento[]
  transacoesDoMes?: number
  transacoesAnteriores?: number
  mes?: string
  parcelasProximas?: ParcelaProxima[]
}): Aviso[] {
  const lista: Aviso[] = []
  if (opts.atualizacao) {
    const v = opts.atualizacao
    lista.push({
      id: 'atualizacao',
      tipo: 'atualizacao',
      titulo: `Nova versão ${v.versao} disponível`,
      corpo: v.novidades,
      destino: '#/avisos',
      assinatura: `${v.versao}:${v.buildId}`,
    })
  }
  for (const a of opts.alertasOrcamento ?? []) {
    const estorou = a.gasto > a.limite
    const pct = Math.round((a.gasto / a.limite) * 100)
    lista.push({
      id: `orcamento:${a.categoriaId}`,
      tipo: estorou ? 'orcamento-estourado' : 'orcamento-perto',
      titulo: estorou
        ? `${a.icone} ${a.nome}: orçamento estourado`
        : `${a.icone} ${a.nome}: perto do limite`,
      corpo: estorou
        ? `Você já gastou ${brlAviso(a.gasto)} de ${brlAviso(a.limite)} (${pct}%). Vale olhar o que ainda dá para ajustar neste mês.`
        : `Você já usou ${pct}% do limite (${brlAviso(a.gasto)} de ${brlAviso(a.limite)}). O alerta aparece a partir de 80%.`,
      destino: '#/orcamento',
      assinatura: `${a.gasto.toFixed(2)}/${a.limite.toFixed(2)}`,
    })
  }
  const parcelas = opts.parcelasProximas ?? []
  if (parcelas.length === 1) {
    const p = parcelas[0]
    lista.push({
      id: `parcela:${p.id}`,
      tipo: 'parcela-proxima',
      titulo: `Parcela ${p.parcelaNumero}/${p.parcelaTotal} nos próximos dias`,
      corpo: `${p.descricao}: ${brlAviso(p.valor)} em ${fmtDataAviso(p.data)}.`,
      destino: '#/lancamentos',
      assinatura: `${p.id}:${p.data}`,
    })
  } else if (parcelas.length > 1) {
    const linhas = parcelas.slice(0, 3).map((p) => `${p.descricao} (${p.parcelaNumero}/${p.parcelaTotal}) em ${fmtDataAviso(p.data)}`).join('; ')
    const extra = parcelas.length > 3 ? ` e mais ${parcelas.length - 3}` : ''
    lista.push({
      id: 'parcelas-proximas',
      tipo: 'parcela-proxima',
      titulo: `${parcelas.length} parcelas nos próximos 7 dias`,
      corpo: `${linhas}${extra}.`,
      destino: '#/lancamentos',
      assinatura: parcelas.map((p) => `${p.id}:${p.data}`).join(','),
    })
  }
  const doMes = opts.transacoesDoMes ?? 0
  const anteriores = opts.transacoesAnteriores ?? 0
  if (doMes === 0 && anteriores > 0 && opts.mes) {
    const [y, m] = opts.mes.split('-')
    lista.push({
      id: `mes-vazio:${opts.mes}`,
      tipo: 'mes-sem-lancamentos',
      titulo: 'Nenhum lançamento neste mês',
      corpo: `Ainda não há receitas nem despesas em ${m}/${y}. Se já houve algum gasto ou recebimento, vale registrar para o saldo ficar em dia.`,
      destino: '#/lancamentos',
      assinatura: opts.mes,
    })
  }
  return lista
}
