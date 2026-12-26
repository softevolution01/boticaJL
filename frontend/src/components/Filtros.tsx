import type { ReactNode } from 'react'
import { Check, type LucideIcon } from 'lucide-react'

/**
 * Filtros fáciles de entender: cada filtro va en su propio renglón, con una pregunta
 * sencilla como título ("¿Qué sede quiere ver?") y botones grandes con un visto en el elegido.
 */

/** Recuadro que agrupa varios filtros, separados por una línea */
export function PanelFiltros({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white px-4 shadow-sm [&>.filtro]:mb-0 [&>.filtro]:py-3.5">
      {children}
    </div>
  )
}

/** Un filtro: ícono + pregunta, y debajo sus opciones */
export function Filtro({ icono: Icon, titulo, extra, children }: { icono: LucideIcon; titulo: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <div className="filtro mb-4">
      <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[15px] font-semibold text-slate-800">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600"><Icon size={16} /></span>
        {titulo}
        {extra && <span className="basis-full pl-9 text-sm font-normal text-slate-500 sm:ml-auto sm:basis-auto sm:pl-0">{extra}</span>}
      </div>
      {children}
    </div>
  )
}

/** Botones para elegir UNA opción. El elegido se pinta y lleva un visto ✓ */
export function Opciones<T extends string>({ valor, cambiar, opciones }: {
  valor: T
  cambiar: (v: T) => void
  opciones: { valor: T; texto: ReactNode }[]
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {opciones.map((o) => {
        const sel = o.valor === valor
        return (
          <button
            key={o.valor}
            type="button"
            aria-pressed={sel}
            onClick={() => cambiar(o.valor)}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold ring-1 transition ${
              sel ? 'bg-marca-700 text-white shadow-sm ring-marca-700' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'
            }`}
          >
            {sel && <Check size={15} strokeWidth={3} />}
            {o.texto}
          </button>
        )
      })}
    </div>
  )
}
