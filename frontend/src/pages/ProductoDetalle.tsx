import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, FileText } from 'lucide-react'
import { Badge, BadgeVencimiento, Card, Cargando, ErrorMsg, Seccion } from '../components/ui'
import { useAuth } from '../context/Auth'
import { useDatos } from '../hooks'
import { getProducto } from '../services/api'
import { desglose, fechaCorta, hora, hoyStr, S } from '../utils/format'

const TIPO: Record<string, string> = {
  compra: 'Compra', venta: 'Venta', anulacion_venta: 'Anulación', ajuste: 'Ajuste', merma: 'Baja',
  traslado_salida: 'Traslado (salida)', traslado_ingreso: 'Traslado (ingreso)', traslado_devolucion: 'Traslado devuelto',
}

export default function ProductoDetalle() {
  const { id } = useParams()
  const nav = useNavigate()
  const { boticaSel, usuario } = useAuth()
  const { data, error } = useDatos(() => getProducto(id!, boticaSel), [id, boticaSel])
  const esAdmin = usuario?.rol === 'admin'

  return (
    <div>
      <button onClick={() => nav(-1)} className="mb-3 flex items-center gap-1 text-sm font-medium text-marca-700">
        <ArrowLeft size={16} /> Volver
      </button>
      {error && <ErrorMsg msg={error} />}
      {!data && !error && <Cargando />}
      {data && (() => {
        const p = data.producto
        const porCaja = p.unidadesPorBlister * p.blistersPorCaja
        const total = data.lotes.filter((l) => l.vencimiento > hoyStr()).reduce((s, l) => s + l.cantidad, 0)
        return (
          <>
            <Card>
              <div className="text-lg font-bold">{p.nombre} {p.concentracion}</div>
              <div className="text-sm text-slate-500">{p.dci} · {p.forma} · {p.laboratorio}</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Badge>Reg. San. {p.registroSanitario}</Badge>
                {p.requiereReceta && <Badge tono="info"><FileText size={12} /> Venta con receta</Badge>}
                {porCaja > 1 && <Badge>Caja x{p.blistersPorCaja} blíst. x{p.unidadesPorBlister} und</Badge>}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <Precio l="Unidad" v={p.precioUnidad} />
                {p.precioBlister != null && porCaja > 1 && <Precio l="Blíster" v={p.precioBlister} />}
                {p.precioCaja != null && porCaja > 1 && <Precio l="Caja" v={p.precioCaja} />}
              </div>
              {esAdmin && p.costoUnidad != null && (
                <div className="mt-3 rounded-xl bg-marca-50 p-2 text-center text-sm text-marca-900">
                  Costo x und: <b>{S(p.costoUnidad)}</b> · Margen x und: <b>{(((p.precioUnidad - p.costoUnidad) / p.precioUnidad) * 100).toFixed(0)}%</b>
                </div>
              )}
              <div className="mt-3 text-sm text-slate-600">
                Stock vendible: <b className="text-slate-900">{total} und</b> ({desglose(total, p)}) · mínimo {p.stockMinimo}
              </div>
            </Card>

            <Seccion>Lotes en estante (se vende primero el que vence antes)</Seccion>
            <Card className="divide-y divide-slate-100 p-0 text-sm">
              {data.lotes.map((l, i) => (
                <div key={l.id} className="flex items-center justify-between gap-2 px-4 py-3">
                  <div>
                    <div className="font-medium">
                      Lote {l.numero} {data.lotes.findIndex((x) => x.boticaId === l.boticaId && x.vencimiento > hoyStr()) === i && <span className="ml-1 whitespace-nowrap rounded bg-marca-100 px-1.5 py-0.5 text-[10px] font-semibold text-marca-800">SALE PRIMERO</span>}
                    </div>
                    <div className="text-xs text-slate-500">{l.boticaNombre} · vence {fechaCorta(l.vencimiento)}{esAdmin && l.costoUnidad != null ? ` · costo ${S(l.costoUnidad)}` : ''}</div>
                  </div>
                  <div className="text-right">
                    <div className="tabular font-semibold">{l.cantidad} und</div>
                    <BadgeVencimiento fecha={l.vencimiento} />
                  </div>
                </div>
              ))}
            </Card>

            <Seccion>Kardex (últimos movimientos)</Seccion>
            <Card className="divide-y divide-slate-100 p-0 text-sm">
              {data.kardex.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0">
                    <div className="font-medium">{TIPO[m.tipo] ?? m.tipo} <span className="text-xs font-normal text-slate-500">{m.referencia}</span></div>
                    <div className="truncate text-xs text-slate-500">{fechaCorta(m.fecha)} {hora(m.fecha)} · {m.boticaNombre} · lote {m.lote} · {m.usuario}</div>
                  </div>
                  <span className={`tabular font-semibold ${m.cantidad > 0 ? 'text-emerald-700' : 'text-slate-700'}`}>{m.cantidad > 0 ? '+' : ''}{m.cantidad}</span>
                </div>
              ))}
            </Card>
          </>
        )
      })()}
    </div>
  )
}

function Precio({ l, v }: { l: string; v: number }) {
  return (
    <div className="rounded-xl bg-slate-50 p-2">
      <div className="text-[11px] text-slate-500">{l}</div>
      <div className="tabular font-semibold">{S(v)}</div>
    </div>
  )
}
