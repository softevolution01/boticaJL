// Medios de pago con un color fijo cada uno, para reconocerlos de un vistazo:
//   Efectivo = verde · Yape / Plin = morado · Tarjeta = azul
import type { ReactNode } from 'react'
import { Banknote, CreditCard, Smartphone, type LucideIcon } from 'lucide-react'
import type { MedioPago } from '../types'
import { MEDIOS } from '../services/logica'
import { S } from '../utils/format'

export { MEDIOS }

interface InfoMedio {
  nombre: string
  Icono: LucideIcon
  color: string // color de barras/gráficos
  chip: string // etiqueta pequeña
  tarjeta: string // tarjeta de resumen
  boton: string // botón sin elegir
  elegido: string // botón elegido
}

export const INFO_MEDIO: Record<MedioPago, InfoMedio> = {
  efectivo: {
    nombre: 'Efectivo', Icono: Banknote, color: '#059669',
    chip: 'bg-emerald-100 text-emerald-800 ring-emerald-300',
    tarjeta: 'bg-emerald-50 text-emerald-900 ring-emerald-300',
    boton: 'bg-emerald-50 text-emerald-800 ring-emerald-300',
    elegido: 'bg-emerald-600 text-white ring-emerald-700 ring-4',
  },
  yape: {
    nombre: 'Yape / Plin', Icono: Smartphone, color: '#7c3aed',
    chip: 'bg-violet-100 text-violet-800 ring-violet-300',
    tarjeta: 'bg-violet-50 text-violet-900 ring-violet-300',
    boton: 'bg-violet-50 text-violet-800 ring-violet-300',
    elegido: 'bg-violet-600 text-white ring-violet-700 ring-4',
  },
  tarjeta: {
    nombre: 'Tarjeta', Icono: CreditCard, color: '#0284c7',
    chip: 'bg-sky-100 text-sky-800 ring-sky-300',
    tarjeta: 'bg-sky-50 text-sky-900 ring-sky-300',
    boton: 'bg-sky-50 text-sky-800 ring-sky-300',
    elegido: 'bg-sky-600 text-white ring-sky-700 ring-4',
  },
}

/** Ventas antiguas guardadas como plin/transferencia se muestran en su grupo */
export const infoMedio = (m: string) =>
  INFO_MEDIO[(m === 'plin' ? 'yape' : m === 'transferencia' ? 'tarjeta' : m) as MedioPago] ?? INFO_MEDIO.efectivo

/** Etiqueta de color con ícono: "💵 Efectivo" */
export function ChipMedio({ medio }: { medio: string }) {
  const i = infoMedio(medio)
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${i.chip}`}>
      <i.Icono size={13} /> {i.nombre}
    </span>
  )
}

/** Tres botones grandes de color para elegir cómo paga el cliente */
export function BotonesMedio({ valor, cambiar }: { valor: MedioPago; cambiar: (m: MedioPago) => void }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {MEDIOS.map((m) => {
        const i = INFO_MEDIO[m]
        const sel = valor === m
        return (
          <button key={m} type="button" onClick={() => cambiar(m)} aria-pressed={sel}
            className={`flex flex-col items-center gap-1 rounded-2xl px-2 py-3 text-sm font-bold ring-1 transition ${sel ? i.elegido : i.boton}`}>
            <i.Icono size={26} />
            {i.nombre}
          </button>
        )
      })}
    </div>
  )
}

/** Tarjetas de color con cuánto entró por cada medio de pago */
export function ResumenMedios({ porMedio, tickets, pie }: { porMedio: Partial<Record<MedioPago, number>>; tickets?: Partial<Record<MedioPago, number>>; pie?: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {MEDIOS.map((m) => {
        const i = INFO_MEDIO[m]
        return (
          <div key={m} className={`flex items-center gap-3 rounded-2xl p-4 ring-1 sm:flex-col sm:items-start sm:gap-1 ${i.tarjeta}`}>
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white" style={{ background: i.color }}><i.Icono size={22} /></span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">{i.nombre}</div>
              {tickets && <div className="text-xs opacity-80">{tickets[m] ?? 0} ticket{(tickets[m] ?? 0) === 1 ? '' : 's'}</div>}
            </div>
            <div className="tabular text-2xl font-bold">{S(porMedio[m] ?? 0)}</div>
          </div>
        )
      })}
      {pie && <div className="sm:col-span-3">{pie}</div>}
    </div>
  )
}
