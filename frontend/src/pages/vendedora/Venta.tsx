import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, FileText, Minus, Plus, Search, ShoppingCart, Tag, Trash2, X } from 'lucide-react'
import { Badge, Card, Cargando, ErrorMsg, Titulo, Vacio } from '../../components/ui'
import { BotonesMedio, ChipMedio } from '../../components/Medios'
import { useDatos } from '../../hooks'
import { getMiCaja, getStock, registrarVenta, type ItemCarrito, type Ticket } from '../../services/api'
import { montoDescuento, precioDe, redondear, unidadesDe } from '../../services/logica'
import type { MedioPago, Presentacion, ProductoStock } from '../../types'
import { fechaCorta, S } from '../../utils/format'

type Linea = ItemCarrito & { ps: ProductoStock }

/** Totales para MOSTRAR mientras se arma la venta. El backend recalcula y valida todo al confirmar. */
function totales(carrito: Linea[]) {
  const lineas = carrito.map((l) => {
    const bruto = redondear(precioDe(l.ps.producto, l.presentacion) * l.cantidad)
    const desc = montoDescuento(bruto, l.descuento)
    return { bruto, desc, subtotal: redondear(bruto - desc) }
  })
  const bruto = redondear(lineas.reduce((s, x) => s + x.bruto, 0))
  const descItems = redondear(lineas.reduce((s, x) => s + x.desc, 0))
  return { lineas, bruto, descItems, total: redondear(bruto - descItems) }
}

export default function Venta() {
  const caja = useDatos(getMiCaja, [])
  const [q, setQ] = useState('')
  const stock = useDatos(() => getStock('todas', q), [q])
  const [carrito, setCarrito] = useState<Linea[]>([])
  const [cobrar, setCobrar] = useState(false)
  const [ticket, setTicket] = useState<Ticket | null>(null)

  const t = totales(carrito)
  const enCarrito = (pid: number) => carrito.filter((l) => l.productoId === pid).reduce((s, l) => s + unidadesDe(l.ps.producto, l.presentacion, l.cantidad), 0)

  if (caja.cargando && !caja.data) return <Cargando />
  if (caja.error) return <ErrorMsg msg={caja.error} />
  if (!caja.data) {
    return (
      <div>
        <Titulo>Vender</Titulo>
        <Vacio>
          Primero debes abrir tu caja.
          <Link to="/mi-caja" className="btn-primario mt-3 w-full">Abrir caja</Link>
        </Vacio>
      </div>
    )
  }

  function agregar(ps: ProductoStock) {
    const porCaja = ps.producto.unidadesPorBlister * ps.producto.blistersPorCaja
    const pres: Presentacion = porCaja > 1 ? 'blister' : 'unidad'
    if (enCarrito(ps.producto.id) + unidadesDe(ps.producto, pres, 1) > ps.stock) return
    const i = carrito.findIndex((l) => l.productoId === ps.producto.id && l.presentacion === pres)
    if (i >= 0) cambiar(i, 1)
    else setCarrito([...carrito, { productoId: ps.producto.id, presentacion: pres, cantidad: 1, descuento: null, ps }])
  }
  function cambiar(i: number, delta: number) {
    const l = carrito[i]
    const nueva = l.cantidad + delta
    if (nueva <= 0) return setCarrito(carrito.filter((_, k) => k !== i))
    if (delta > 0 && enCarrito(l.productoId) + unidadesDe(l.ps.producto, l.presentacion, delta) > l.ps.stock) return
    setCarrito(carrito.map((x, k) => (k === i ? { ...x, cantidad: nueva } : x)))
  }
  function presentacion(i: number, p: Presentacion) {
    const l = carrito[i]
    const otras = enCarrito(l.productoId) - unidadesDe(l.ps.producto, l.presentacion, l.cantidad)
    if (otras + unidadesDe(l.ps.producto, p, l.cantidad) > l.ps.stock) return
    setCarrito(carrito.map((x, k) => (k === i ? { ...x, presentacion: p } : x)))
  }
  const ponerDescuento = (i: number, d: number) => setCarrito(carrito.map((x, k) => (k === i ? { ...x, descuento: d > 0 ? { tipo: 'monto', valor: d } : null } : x)))

  return (
    <div className={carrito.length ? 'pb-28 lg:pb-0' : ''}>
      <Titulo>Vender</Titulo>
      <div className="lg:grid lg:grid-cols-[1fr_420px] lg:items-start lg:gap-6">
        <div className="lg:sticky lg:top-6 lg:order-2">
          {carrito.length === 0 && (
            <div className="mb-4 hidden rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center text-slate-500 lg:block">
              <ShoppingCart size={36} className="mx-auto mb-2 text-slate-300" />
              Busque el producto por nombre a la izquierda y tóquelo para agregarlo.
            </div>
          )}
          {carrito.length > 0 && (
            <Card className="mb-4 divide-y divide-slate-100 p-0">
              {carrito.map((l, i) => (
                <LineaCarrito
                  key={`${l.productoId}-${l.presentacion}`}
                  l={l}
                  calc={t.lineas[i]}
                  quitar={() => setCarrito(carrito.filter((_, k) => k !== i))}
                  cambiar={(d) => cambiar(i, d)}
                  presentacion={(p) => presentacion(i, p)}
                  descuento={(d) => ponerDescuento(i, d)}
                />
              ))}
              <div className="hidden p-3 lg:block">
                {t.descItems > 0 && <div className="mb-2 flex justify-between text-sm text-emerald-700"><span>Descuento</span><span className="tabular">−{S(t.descItems)}</span></div>}
                <button onClick={() => setCobrar(true)} className="btn-primario flex w-full justify-between py-4 text-xl">
                  <span>Cobrar</span>
                  <span className="tabular">{S(t.total)}</span>
                </button>
              </div>
            </Card>
          )}
        </div>

        <div className="lg:order-1">
          <div className="relative mb-3">
            <Search size={20} className="absolute left-3 top-3.5 text-slate-400" />
            <input className="input pl-11 text-lg" placeholder="Escriba el nombre del producto…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          </div>
          {stock.error && <ErrorMsg msg={stock.error} />}
          <div className="space-y-2">
            {(stock.data ?? []).map((ps) => {
              const disp = ps.stock - enCarrito(ps.producto.id)
              return (
                <button key={ps.producto.id} disabled={disp <= 0} onClick={() => agregar(ps)} className="block w-full text-left disabled:opacity-50">
                  <Card className="flex items-center justify-between gap-2 p-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">{ps.producto.nombre} <span className="font-normal text-slate-500">{ps.producto.concentracion}</span></div>
                      <div className="truncate text-xs text-slate-500">{ps.producto.dci} · stock {disp} und</div>
                    </div>
                    <div className="text-right">
                      <div className="tabular text-sm font-semibold">{S(ps.producto.precioUnidad)}<span className="text-xs font-normal text-slate-400">/und</span></div>
                      {disp <= 0 ? <Badge tono="peligro">Agotado</Badge> : <Plus size={18} className="ml-auto text-marca-700" />}
                    </div>
                  </Card>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {carrito.length > 0 && (
        <div className="fixed inset-x-0 bottom-[76px] z-10 px-4 lg:hidden" style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
          <button onClick={() => setCobrar(true)} className="btn-primario mx-auto flex w-full max-w-3xl justify-between py-3.5 text-lg shadow-lg">
            <span className="flex items-center gap-2"><ShoppingCart size={20} /> Cobrar ({carrito.length})</span>
            <span className="tabular">{S(t.total)}</span>
          </button>
        </div>
      )}

      {cobrar && (
        <Cobro
          carrito={carrito}
          cerrar={() => setCobrar(false)}
          confirmar={async (datos) => {
            const tk = await registrarVenta({
              items: carrito.map(({ productoId, presentacion, cantidad }, i) => {
                const d = t.lineas[i].desc
                return { productoId, presentacion, cantidad, descuento: d > 0 ? { tipo: 'monto' as const, valor: d } : null }
              }),
              ...datos,
            })
            setCobrar(false)
            setCarrito([])
            setTicket(tk)
            stock.recargar()
          }}
        />
      )}
      {ticket && <TicketOk t={ticket} cerrar={() => setTicket(null)} />}
    </div>
  )
}

function LineaCarrito({ l, calc, quitar, cambiar, presentacion, descuento }: {
  l: Linea
  calc: { bruto: number; desc: number; subtotal: number }
  quitar: () => void
  cambiar: (delta: number) => void
  presentacion: (p: Presentacion) => void
  descuento: (soles: number) => void
}) {
  const p = l.ps.producto
  const porCaja = p.unidadesPorBlister * p.blistersPorCaja
  const [texto, setTexto] = useState(l.descuento?.valor ? String(l.descuento.valor) : '')
  const pedido = Number(texto.replace(',', '.')) || 0
  return (
    <div className="px-3 py-3">
      <div className="flex items-start justify-between gap-2">
        <div className="text-sm font-semibold">{p.nombre} {p.concentracion}</div>
        <button onClick={quitar} className="text-slate-400" aria-label="Quitar"><Trash2 size={16} /></button>
      </div>
      {p.requiereReceta && <div className="mt-1"><Badge tono="info"><FileText size={12} /> Solicitar receta médica</Badge></div>}
      <div className="mt-2 flex items-center justify-between gap-2">
        {porCaja > 1 ? (
          <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
            {(['unidad', 'blister', 'caja'] as Presentacion[]).map((pr) => (
              <button key={pr} onClick={() => presentacion(pr)} className={`rounded-md px-2 py-1 font-medium ${l.presentacion === pr ? 'bg-white shadow-sm' : 'text-slate-500'}`}>
                {pr === 'unidad' ? 'Und' : pr === 'blister' ? 'Blíster' : 'Caja'}
              </button>
            ))}
          </div>
        ) : <span className="text-xs text-slate-500">{p.forma}</span>}
        <div className="flex items-center gap-2">
          <button onClick={() => cambiar(-1)} className="rounded-lg bg-slate-100 p-1.5" aria-label="Menos"><Minus size={14} /></button>
          <span className="tabular w-6 text-center font-semibold">{l.cantidad}</span>
          <button onClick={() => cambiar(1)} className="rounded-lg bg-slate-100 p-1.5" aria-label="Más"><Plus size={14} /></button>
        </div>
        <div className="w-20 text-right">
          {calc.desc > 0 && <div className="tabular text-xs text-slate-400 line-through">{S(calc.bruto)}</div>}
          <div className="tabular font-semibold">{S(calc.subtotal)}</div>
        </div>
      </div>
      {/* Descuento en soles: el campo está siempre a la vista, sin tener que abrirlo */}
      <label className={`mt-2 flex items-center gap-2 rounded-xl p-2 ring-1 ${calc.desc > 0 ? 'bg-emerald-50 ring-emerald-300' : 'bg-slate-50 ring-slate-200'}`}>
        <Tag size={16} className="shrink-0 text-emerald-700" />
        <span className="flex-1 text-sm font-medium text-slate-700">Descuento</span>
        <span className="text-sm font-semibold text-slate-500">S/</span>
        <input
          className="input tabular w-24 py-1.5 text-right text-base font-semibold"
          inputMode="decimal"
          placeholder="0.00"
          aria-label={`Descuento en soles para ${p.nombre}`}
          value={texto}
          onChange={(e) => {
            const v = e.target.value.replace(/[^\d.,]/g, '')
            setTexto(v)
            descuento(Number(v.replace(',', '.')) || 0)
          }}
        />
      </label>
      {pedido > calc.bruto && <p className="mt-1 text-xs text-slate-500">Se descuenta como máximo el precio del producto: {S(calc.bruto)}</p>}
    </div>
  )
}

function Cobro({ carrito, cerrar, confirmar }: {
  carrito: Linea[]
  cerrar: () => void
  confirmar: (d: { motivoDescuento?: string; medioPago: MedioPago; montoRecibido: number | null }) => Promise<void>
}) {
  const [medio, setMedio] = useState<MedioPago>('efectivo')
  const [recibido, setRecibido] = useState('')
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const t = totales(carrito)
  const vuelto = Number(recibido) - t.total
  const hayDescuento = t.descItems > 0
  const faltaMotivo = hayDescuento && motivo.trim().length < 3
  const rapidos = useMemo(() => [...new Set([Math.ceil(t.total), Math.ceil(t.total / 10) * 10, Math.ceil(t.total / 50) * 50, 100, 200])].filter((x) => x >= t.total).slice(0, 4), [t.total])

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 sm:items-center" onClick={cerrar}>
      <div onClick={(e) => e.stopPropagation()} className="max-h-[94vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Cobrar</h2>
          <button onClick={cerrar} aria-label="Cerrar"><X /></button>
        </div>

        <div className="tabular space-y-1 rounded-xl bg-slate-50 p-3 text-sm">
          <div className="flex justify-between text-slate-600"><span>Precio normal</span><span>{S(t.bruto)}</span></div>
          {hayDescuento && <div className="flex justify-between font-medium text-emerald-700"><span>Descuento</span><span>−{S(t.descItems)}</span></div>}
          <div className="flex items-baseline justify-between border-t border-slate-200 pt-1">
            <span className="font-semibold">Total a cobrar</span><span className="text-3xl font-bold">{S(t.total)}</span>
          </div>
        </div>

        {hayDescuento && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 rounded-xl bg-red-600 px-3 py-2.5 font-bold text-white">
              <AlertTriangle size={20} className="shrink-0" /> Explique el motivo del descuento
            </div>
            <input className={`input ${faltaMotivo ? 'ring-2 ring-red-400' : ''}`} placeholder="Ej. cliente frecuente, producto por vencer" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={150} />
          </div>
        )}

        <div>
          <div className="mb-2 text-sm font-semibold text-slate-700">¿Cómo paga el cliente?</div>
          <BotonesMedio valor={medio} cambiar={setMedio} />
        </div>
        {medio === 'efectivo' && (
          <div className="space-y-2">
            <input className="input tabular text-xl" inputMode="decimal" placeholder="Monto recibido" value={recibido} onChange={(e) => setRecibido(e.target.value)} />
            <div className="flex gap-2">
              {rapidos.map((r) => <button key={r} onClick={() => setRecibido(String(r))} className="flex-1 rounded-lg bg-slate-100 py-1.5 text-sm font-medium">S/ {r}</button>)}
            </div>
            {Number(recibido) > 0 && (
              <div className={`flex justify-between rounded-xl px-3 py-2 font-semibold ${vuelto >= 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>
                <span>{vuelto >= 0 ? 'Vuelto' : 'Falta'}</span>
                <span className="tabular">{S(Math.abs(vuelto))}</span>
              </div>
            )}
          </div>
        )}
        {medio === 'yape' && <p className="rounded-xl bg-violet-50 p-3 text-sm text-violet-900">Revise que llegó la notificación del Yape o Plin en el celular de la botica antes de confirmar.</p>}
        {medio === 'tarjeta' && <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-900">Espere que el POS diga "aprobado" antes de confirmar.</p>}
        {error && <ErrorMsg msg={error} />}
        <button
          className="btn-primario w-full py-3.5 text-lg"
          disabled={enviando || faltaMotivo || (medio === 'efectivo' && Number(recibido) > 0 && vuelto < 0)}
          onClick={async () => {
            setEnviando(true)
            setError('')
            try {
              await confirmar({
                motivoDescuento: hayDescuento ? motivo.trim() : undefined,
                medioPago: medio,
                montoRecibido: medio === 'efectivo' && Number(recibido) > 0 ? Number(recibido) : null,
              })
            } catch (e) { setError((e as Error).message); setEnviando(false) }
          }}
        >
          {faltaMotivo ? 'Escriba el motivo del descuento' : 'Confirmar venta'}
        </button>
      </div>
    </div>
  )
}

function TicketOk({ t, cerrar }: { t: Ticket; cerrar: () => void }) {
  const desc = t.venta.descuentoItems + t.venta.descuentoGlobal
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 sm:items-center" onClick={cerrar}>
      <div onClick={(e) => e.stopPropagation()} className="max-h-[94vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 text-center sm:rounded-3xl">
        <CheckCircle2 size={48} className="mx-auto text-marca-600" />
        <h2 className="mt-2 text-lg font-bold">Venta registrada</h2>
        <p className="flex items-center justify-center gap-2 text-sm text-slate-500">Ticket {t.venta.numero} <ChipMedio medio={t.venta.medioPago} /></p>
        <div className="tabular my-3 text-3xl font-bold">{S(t.venta.total)}</div>
        {desc > 0 && <p className="-mt-2 mb-2 text-sm text-emerald-700">Ahorro del cliente: {S(desc)}</p>}
        {t.venta.vuelto != null && <p className="mb-3 rounded-xl bg-emerald-50 py-2 text-lg font-semibold text-emerald-800">Vuelto: {S(t.venta.vuelto)}</p>}
        <div className="rounded-xl bg-slate-50 p-3 text-left text-xs text-slate-600">
          <div className="mb-1 font-semibold text-slate-700">Stock descontado por lote (primero lo que vence antes):</div>
          {t.lotesUsados.map((l, i) => (
            <div key={i}>• {l.producto}: {l.unidades} und del lote {l.numero} (vence {fechaCorta(l.vencimiento)})</div>
          ))}
        </div>
        <button className="btn-primario mt-4 w-full" onClick={cerrar}>Nueva venta</button>
      </div>
    </div>
  )
}
