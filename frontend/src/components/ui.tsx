import { createContext, useContext, useEffect, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, Clock, X, XCircle } from 'lucide-react'
import { diasHasta, fechaCorta } from '../utils/format'

export function Card({ children, className = '', style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return <div className={`rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm ${className}`} style={style}>{children}</div>
}

/** true cuando una página se muestra como pestaña dentro de Reportes (el título ya lo pone Reportes) */
export const DentroDeReportes = createContext(false)

export function Titulo({ children, extra }: { children: ReactNode; extra?: ReactNode }) {
  const dentro = useContext(DentroDeReportes)
  if (dentro) return extra ? <div className="mb-3 flex justify-end">{extra}</div> : null
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-xl font-bold text-slate-900">{children}</h1>
      {extra}
    </div>
  )
}

export function Seccion({ children }: { children: ReactNode }) {
  return <h2 className="mb-2 mt-5 text-sm font-semibold uppercase tracking-wide text-slate-500">{children}</h2>
}

export function KPI({ label, valor, sub }: { label: string; valor: string; sub?: ReactNode }) {
  return (
    <Card className="p-3">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="tabular mt-1 text-xl font-bold text-slate-900">{valor}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </Card>
  )
}

type Tono = 'ok' | 'alerta' | 'peligro' | 'neutro' | 'info'
const tonos: Record<Tono, string> = {
  ok: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  alerta: 'bg-amber-50 text-amber-800 ring-amber-200',
  peligro: 'bg-red-50 text-red-800 ring-red-200',
  neutro: 'bg-slate-100 text-slate-700 ring-slate-200',
  info: 'bg-sky-50 text-sky-800 ring-sky-200',
}
export function Badge({ tono = 'neutro', children }: { tono?: Tono; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${tonos[tono]}`}>{children}</span>
}

export function BadgeVencimiento({ fecha }: { fecha: string }) {
  const d = diasHasta(fecha)
  if (d <= 0) return <Badge tono="peligro"><XCircle size={12} /> Vencido</Badge>
  if (d <= 30) return <Badge tono="peligro"><AlertTriangle size={12} /> Vence en {d} d</Badge>
  if (d <= 90) return <Badge tono="alerta"><Clock size={12} /> {d} días</Badge>
  return <Badge tono="ok"><CheckCircle2 size={12} /> {fechaCorta(fecha)}</Badge>
}

export function BadgeDiferencia({ d }: { d: number | null }) {
  if (d === null) return <Badge tono="info"><Clock size={12} /> Abierta</Badge>
  if (d === 0) return <Badge tono="ok"><CheckCircle2 size={12} /> Cuadrada</Badge>
  if (d < 0) return <Badge tono="peligro"><AlertTriangle size={12} /> Falta S/ {Math.abs(d).toFixed(2)}</Badge>
  return <Badge tono="alerta">Sobra S/ {d.toFixed(2)}</Badge>
}

export function Cargando() {
  return (
    <div className="space-y-3">
      {[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-slate-200/70" />)}
    </div>
  )
}

export function ErrorMsg({ msg }: { msg: string }) {
  return <div className="rounded-xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">{msg}</div>
}

export function Vacio({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{children}</div>
}

/** Ventana propia del sistema (en lugar de alert/confirm/prompt del navegador). Se cierra con la X, tocando afuera o con Esc. */
export function Modal({ titulo, children, cerrar }: { titulo: ReactNode; children: ReactNode; cerrar: () => void }) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [cerrar])
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={cerrar}>
      <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} className="max-h-[94vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold">{titulo}</h2>
          <button onClick={cerrar} aria-label="Cerrar" className="text-slate-500"><X /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}
