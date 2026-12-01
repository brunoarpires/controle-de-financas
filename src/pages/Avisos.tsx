import { AlertTriangle, Bell, CalendarDays, RefreshCw, Wallet } from 'lucide-react'
import type { Aviso } from '../avisos'
import { Titulo } from '../components/ui'

function icone(tipo: Aviso['tipo']) {
  if (tipo === 'atualizacao') return <RefreshCw size={18} className="text-brand-700 shrink-0 mt-0.5" />
  if (tipo === 'orcamento-estourado') return <AlertTriangle size={18} className="text-rose-600 shrink-0 mt-0.5" />
  if (tipo === 'orcamento-perto') return <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
  if (tipo === 'parcela-proxima') return <CalendarDays size={18} className="text-brand-700 shrink-0 mt-0.5" />
  if (tipo === 'mes-sem-lancamentos') return <Wallet size={18} className="text-slate-500 shrink-0 mt-0.5" />
  return <Bell size={18} className="text-slate-500 shrink-0 mt-0.5" />
}

function acao(tipo: Aviso['tipo']) {
  if (tipo === 'orcamento-estourado' || tipo === 'orcamento-perto') return 'Abrir Orçamento'
  if (tipo === 'parcela-proxima' || tipo === 'mes-sem-lancamentos') return 'Abrir Lançamentos'
  return undefined
}

export default function Avisos({
  avisos,
  onAtualizar,
  atualizando,
}: {
  avisos: Aviso[]
  onAtualizar?: () => void
  atualizando?: boolean
}) {
  return (
    <div>
      <Titulo>Avisos</Titulo>
      <p className="text-sm text-slate-500 mb-4">
        {avisos.length === 0
          ? 'Nada pendente no momento.'
          : avisos.length === 1
            ? '1 aviso para você olhar.'
            : `${avisos.length} avisos para você olhar.`}
      </p>
      {avisos.length === 0 && (
        <div className="card text-sm text-slate-500 text-center py-8">Você não tem avisos agora.</div>
      )}
      <div className="space-y-2">
        {avisos.map((a) => {
          if (a.tipo === 'atualizacao') {
            return (
              <div key={a.id} className="card w-full text-left flex gap-3 items-start border-brand-200 bg-brand-50/60 dark:bg-brand-700/10" data-testid="aviso-atualizacao">
                {icone(a.tipo)}
                <span className="min-w-0 flex-1">
                  <span className="font-medium text-sm">{a.titulo}</span>
                  <span className="block text-xs text-slate-600 dark:text-slate-300 mt-1">{a.corpo}</span>
                  <button
                    type="button"
                    className="btn-primary mt-3 text-sm w-full sm:w-auto"
                    disabled={atualizando}
                    onClick={() => onAtualizar?.()}
                    data-testid="atualizar-agora"
                  >
                    {atualizando ? 'Atualizando…' : 'Atualizar agora'}
                  </button>
                </span>
              </div>
            )
          }
          return (
            <a
              key={a.id}
              href={a.destino}
              className={`card w-full text-left flex gap-3 items-start ${a.tipo === 'orcamento-estourado' ? 'border-rose-300 bg-rose-50 dark:bg-rose-950/40' : a.tipo === 'orcamento-perto' ? 'border-amber-300 bg-amber-50 dark:bg-amber-950/40' : ''}`}
            >
              {icone(a.tipo)}
              <span className="min-w-0 flex-1">
                <span className="font-medium text-sm">{a.titulo}</span>
                <span className="block text-xs text-slate-600 dark:text-slate-300 mt-1">{a.corpo}</span>
                {acao(a.tipo) && <span className="block text-xs text-brand-700 mt-1.5 font-medium">{acao(a.tipo)}</span>}
              </span>
            </a>
          )
        })}
      </div>
    </div>
  )
}
