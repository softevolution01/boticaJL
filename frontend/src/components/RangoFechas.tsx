import { CalendarDays } from 'lucide-react'
import { fecha, hoyStr } from '../utils/format'
import { Filtro, Opciones } from './Filtros'

export interface Rango { desde: string; hasta: string }

const mover = (dias: number) => {
  const d = new Date(hoyStr() + 'T12:00:00')
  d.setDate(d.getDate() + dias)
  return d.toISOString().slice(0, 10)
}

export function ultimosDias(n: number): Rango {
  return { desde: mover(-(n - 1)), hasta: hoyStr() }
}

export function rangoMes(): Rango {
  const h = hoyStr()
  return { desde: h.slice(0, 8) + '01', hasta: h }
}

/** "¿De qué fechas?" → atajos (Hoy, Últimos 7 días, Este mes, Mes pasado) o fechas a elección con "Desde" y "Hasta" */
export default function RangoFechas({ valor, cambiar }: { valor: Rango; cambiar: (r: Rango) => void }) {
  const h = hoyStr()
  const ini = new Date(h.slice(0, 8) + '01T12:00:00')
  ini.setMonth(ini.getMonth() - 1)
  const mesPasado = { desde: ini.toISOString().slice(0, 10), hasta: mover(-Number(h.slice(8, 10))) }
  const atajos: { valor: string; texto: string; r: Rango }[] = [
    { valor: 'hoy', texto: 'Hoy', r: { desde: h, hasta: h } },
    { valor: '7', texto: 'Últimos 7 días', r: { desde: mover(-6), hasta: h } },
    { valor: 'mes', texto: 'Este mes', r: rangoMes() },
    { valor: 'pasado', texto: 'Mes pasado', r: mesPasado },
  ]
  const elegido = atajos.find((a) => a.r.desde === valor.desde && a.r.hasta === valor.hasta)?.valor ?? ''
  const resumen = valor.desde === valor.hasta ? fecha(valor.desde) : `del ${fecha(valor.desde)} al ${fecha(valor.hasta)}`

  return (
    <Filtro icono={CalendarDays} titulo="¿De qué fechas?" extra={resumen}>
      <Opciones valor={elegido} cambiar={(v) => cambiar(atajos.find((a) => a.valor === v)!.r)} opciones={atajos} />
      <div className="mt-2.5 grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end">
        <span className="col-span-2 text-sm text-slate-500 sm:pb-2.5">u otras fechas:</span>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Desde</span>
          <input type="date" className="input w-full min-w-0 py-1.5 text-sm sm:w-auto" value={valor.desde} max={valor.hasta} onChange={(e) => e.target.value && cambiar({ ...valor, desde: e.target.value })} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Hasta</span>
          <input type="date" className="input w-full min-w-0 py-1.5 text-sm sm:w-auto" value={valor.hasta} min={valor.desde} max={h} onChange={(e) => e.target.value && cambiar({ ...valor, hasta: e.target.value })} />
        </label>
      </div>
    </Filtro>
  )
}
