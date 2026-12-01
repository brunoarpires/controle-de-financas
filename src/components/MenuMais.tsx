import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { Camera, FileSpreadsheet, TrendingDown, TrendingUp } from 'lucide-react'

export type AcaoMais = 'despesa' | 'receita' | 'nota' | 'planilha'

const OPCOES: { id: AcaoMais; rotulo: string; Icon: typeof TrendingDown; classe?: string }[] = [
  { id: 'despesa', rotulo: 'Despesa', Icon: TrendingDown, classe: 'text-rose-600' },
  { id: 'receita', rotulo: 'Receita', Icon: TrendingUp, classe: 'text-brand-600' },
  { id: 'nota', rotulo: 'Foto / comprovante', Icon: Camera },
  { id: 'planilha', rotulo: 'Planilha', Icon: FileSpreadsheet },
]

function itensFocaveis(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>('button, a[href]')].filter((el) => !el.hasAttribute('disabled'))
}

function useEhDesktop() {
  const [desktop, setDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)')
    const atualizar = () => setDesktop(mq.matches)
    atualizar()
    mq.addEventListener('change', atualizar)
    return () => mq.removeEventListener('change', atualizar)
  }, [])
  return desktop
}

export function gatilhoMaisProps(aberto: boolean) {
  return {
    'aria-haspopup': 'menu' as const,
    'aria-expanded': aberto,
    'aria-controls': aberto ? 'menu-novo-lancamento' : undefined,
  }
}

export function MenuMais({
  aberto,
  onFechar,
  onEscolher,
  ancoraRef,
}: {
  aberto: boolean
  onFechar: () => void
  onEscolher: (acao: AcaoMais) => void
  ancoraRef: RefObject<HTMLElement | null>
}) {
  const tituloId = useId()
  const painelRef = useRef<HTMLDivElement>(null)
  const desktop = useEhDesktop()

  useEffect(() => {
    if (!aberto) return
    const anterior = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const primeiro = painelRef.current ? itensFocaveis(painelRef.current)[0] : null
    primeiro?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onFechar()
        return
      }
      if (e.key !== 'Tab' || !painelRef.current) return
      const itens = itensFocaveis(painelRef.current)
      if (!itens.length) return
      const i = itens.indexOf(document.activeElement as HTMLElement)
      if (e.shiftKey) {
        if (i <= 0) {
          e.preventDefault()
          itens[itens.length - 1]!.focus()
        }
      } else if (i === itens.length - 1 || i === -1) {
        e.preventDefault()
        itens[0]!.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      anterior?.focus()
    }
  }, [aberto, onFechar])

  if (!aberto) return null

  const itens = (
    <div className="p-2">
      {OPCOES.map(({ id, rotulo, Icon, classe }) => (
        <button
          key={id}
          type="button"
          role="menuitem"
          data-testid={`menu-mais-${id}`}
          onClick={() => onEscolher(id)}
          className="w-full flex items-center gap-3 rounded-xl px-3 py-3.5 text-left font-medium hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <Icon size={20} className={`shrink-0 ${classe ?? 'text-slate-500'}`} />
          {rotulo}
        </button>
      ))}
    </div>
  )

  if (desktop) {
    const r = ancoraRef.current?.getBoundingClientRect()
    const estilo = r
      ? { top: r.bottom + 8, left: r.left, width: r.width }
      : { top: 80, left: 16, width: 240 }

    return (
      <>
        <div className="fixed inset-0 z-40" onClick={onFechar} aria-hidden="true" />
        <div
          ref={painelRef}
          id="menu-novo-lancamento"
          role="menu"
          aria-labelledby={tituloId}
          data-testid="menu-mais"
          style={estilo}
          className="fixed z-50 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl"
        >
          <h2 id={tituloId} className="sr-only">Novo lançamento</h2>
          {itens}
        </div>
      </>
    )
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40" onClick={onFechar}>
      <div
        ref={painelRef}
        id="menu-novo-lancamento"
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        data-testid="menu-mais"
        className="bg-white dark:bg-slate-900 w-full rounded-t-3xl shadow-xl pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col items-center pt-3 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
        </div>
        <h2 id={tituloId} className="px-5 pt-2 pb-1 text-lg font-bold">Novo lançamento</h2>
        {itens}
      </div>
    </div>
  )
}
