import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Receipt, Tag } from 'lucide-react'
import { Badge, BadgeDiferencia, Card, Cargando, ErrorMsg, Seccion } from '../components/ui'
import { ChipMedio, INFO_MEDIO, infoMedio, MEDIOS, ResumenMedios } from '../components/Medios'
import { useDatos } from '../hooks'
import { getCaja } from '../services/api'
import type { MedioPago } from '../types'
import { fecha, hora, S } from '../utils/format'

export default function CierreDetalle() {
  const { id } = useParams()
  const nav = useNavigate()
  const { data, error } = useDatos(() => getCaja(id!), [id])
  const [ver, setVer] = useState<MedioPago | 'todos'>('todos')

  return (
    <div>
      <button onClick={() => nav(-1)} className="mb-3 flex items-center gap-1 text-sm font-medium text-marca-700">
        <ArrowLeft size={16} /> Volver
      </button>
      {error && <ErrorMsg msg={error} />}
      {!data && !error && <Cargando />}
      {data && (() => {
        const r = data.resumen
        const validas = data.ventas.filter((v) => !v.anulada)
        const tickets = Object.fromEntries(MEDIOS.map((m) => [m, validas.filter((v) => infoMedio(v.medioPago) === INFO_MEDIO[m]).length])) as Record<MedioPago, number>
        const lista = ver === 'todos' ? data.ventas : data.ventas.filter((v) => infoMedio(v.medioPago) === INFO_MEDIO[ver])
        return (
          <>
            <Card>
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-lg font-bold">{r.boticaNombre}</div>
                  <div className="text-sm text-slate-500">
                    {fecha(r.caja.apertura)} · {hora(r.caja.apertura)}–{r.caja.cierre ? hora(r.caja.cierre) : 'en curso'}
                  </div>
                  <div className="text-sm text-slate-500">Responsable: {r.usuarioNombre}</div>
                </div>
                <BadgeDiferencia d={r.diferencia} />
              </div>
            </Card>

            <Seccion>¿Cuánto entró por cada medio de pago?</Seccion>
            <ResumenMedios
              porMedio={r.porMedio}
              tickets={tickets}
              pie={
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-800 px-4 py-3 text-white">
                  <span className="flex items-center gap-2 font-semibold"><Receipt size={20} /> Total vendido · {r.numVentas} ticket{r.numVentas === 1 ? '' : 's'}</span>
                  <span className="tabular text-2xl font-bold">{S(r.totalVentas)}</span>
                </div>
              }
            />
            {r.totalDescuentos > 0 && (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
                <Tag size={16} /> Descuentos dados en el turno: <b className="tabular">{S(r.totalDescuentos)}</b>
              </div>
            )}

            <Seccion>Cuadre del efectivo</Seccion>
            <Card className="tabular space-y-2 text-sm">
              <Fila l="Monto inicial (sencillo)" v={S(r.caja.montoInicial)} />
              <Fila l="+ Ventas en efectivo" v={S(r.porMedio.efectivo)} />
              <Fila l="− Egresos / gastos" v={S(r.totalEgresos)} />
              <div className="border-t border-dashed border-slate-200 pt-2">
                <Fila l="Efectivo esperado" v={r.efectivoEsperado === null ? 'Se calcula al cerrar' : S(r.efectivoEsperado)} fuerte />
              </div>
              {r.caja.efectivoContado !== null && (
                <>
                  <Fila l="Efectivo contado por la vendedora" v={S(r.caja.efectivoContado)} fuerte />
                  <div className={`flex justify-between rounded-xl px-3 py-2 font-bold ${r.diferencia! < 0 ? 'bg-red-50 text-red-700' : r.diferencia! > 0 ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'}`}>
                    <span>Diferencia</span>
                    <span>{r.diferencia! > 0 ? '+' : ''}{S(r.diferencia!)}</span>
                  </div>
                </>
              )}
            </Card>

            {data.egresos.length > 0 && (
              <>
                <Seccion>Egresos</Seccion>
                <Card className="divide-y divide-slate-100 p-0 text-sm">
                  {data.egresos.map((e) => (
                    <div key={e.id} className="flex justify-between px-4 py-2.5">
                      <span>{e.concepto} <span className="text-xs text-slate-400">{hora(e.fecha)}</span></span>
                      <span className="tabular">{S(e.monto)}</span>
                    </div>
                  ))}
                </Card>
              </>
            )}


            <Seccion>Tickets ({data.ventas.length})</Seccion>
            <div className="mb-3 flex flex-wrap gap-2">
              <button onClick={() => setVer('todos')} aria-pressed={ver === 'todos'}
                className={`rounded-full px-4 py-2 text-sm font-semibold ring-1 ${ver === 'todos' ? 'bg-slate-800 text-white ring-slate-800' : 'bg-white text-slate-700 ring-slate-300'}`}>
                Todos
              </button>
              {MEDIOS.map((m) => {
                const i = INFO_MEDIO[m]
                return (
                  <button key={m} onClick={() => setVer(m)} aria-pressed={ver === m}
                    className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold ring-1 ${ver === m ? i.elegido.replace('ring-4', 'ring-2') : i.boton}`}>
                    <i.Icono size={16} /> {i.nombre} ({tickets[m]})
                  </button>
                )
              })}
            </div>
            {lista.length === 0 && <Card className="text-center text-sm text-slate-500">No hay tickets con este medio de pago.</Card>}
            <div className="space-y-2">
              {lista.map((v) => {
                const i = infoMedio(v.medioPago)
                return (
                  <Card key={v.id} className={`border-l-8 p-3 ${v.anulada ? 'opacity-60' : ''}`} style={{ borderLeftColor: i.color }}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold">{v.numero} <span className="text-sm font-normal text-slate-500">· {hora(v.fecha)}</span></div>
                        <div className="mt-1"><ChipMedio medio={v.medioPago} /></div>
                      </div>
                      <span className={`tabular text-xl font-bold ${v.anulada ? 'line-through' : ''}`}>{S(v.total)}</span>
                    </div>
                    <div className="mt-1.5 text-sm text-slate-600">{v.detalle}</div>
                    {(v.descuento > 0 || v.anulada) && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {v.descuento > 0 && <Badge tono="alerta"><Tag size={12} /> Descuento {S(v.descuento)}</Badge>}
                        {v.anulada && <Badge tono="peligro">Anulada: {v.motivoAnulacion}</Badge>}
                      </div>
                    )}
                  </Card>
                )
              })}
            </div>
          </>
        )
      })()}
    </div>
  )
}

function Fila({ l, v, fuerte }: { l: string; v: string; fuerte?: boolean }) {
  return (
    <div className={`flex justify-between ${fuerte ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>
      <span>{l}</span>
      <span>{v}</span>
    </div>
  )
}
