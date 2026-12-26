import { useState } from 'react'
import { ArrowRight, CheckCircle2, Clock, PackageCheck, Search, Send, Trash2, Truck, X } from 'lucide-react'
import BoticaSelector from '../components/BoticaSelector'
import Paso from '../components/Paso'
import { Badge, Card, Cargando, ErrorMsg, Titulo, Vacio } from '../components/ui'
import { useAuth } from '../context/Auth'
import { useDatos } from '../hooks'
import {
  anularTraslado, enviarTraslado, getDestinos, getStock, getTraslado, getTraslados, rechazarTraslado, recibirTraslado,
} from '../services/api'
import { unidadesDe } from '../services/logica'
import type { Presentacion, ProductoStock, Traslado, TrasladoDetalle } from '../types'
import { desglose, ESTADO_TRASLADO, fechaHora, NOMBRE_PRESENTACION } from '../utils/format'

type Tab = 'recibir' | 'enviar' | 'historial'

export default function Traslados() {
  const { usuario, boticaSel } = useAuth()
  const esAdmin = usuario?.rol === 'admin'
  const [tab, setTab] = useState<Tab>(esAdmin ? 'historial' : 'recibir')
  const [abierto, setAbierto] = useState<number | null>(null)
  const [version, setVersion] = useState(0)
  const recibir = useDatos(() => getTraslados('recibir', boticaSel), [boticaSel, version])
  const historial = useDatos(() => getTraslados('todos', boticaSel), [boticaSel, version])
  const refrescar = () => setVersion((v) => v + 1)
  const enCamino = (historial.data ?? []).filter((t) => t.estado === 'en_transito')

  return (
    <div className="mx-auto max-w-4xl">
      <Titulo>Traslados entre sedes</Titulo>
      <p className="-mt-2 mb-4 text-slate-600">
        {esAdmin
          ? 'Envíe mercadería de una sede a otra y vea qué está en camino y qué se recibió, con la hora de salida y de ingreso. La sede que recibe confirma la llegada.'
          : 'Registre lo que sale de su sede hacia otra y confirme lo que llega a la suya. Nada entra al stock hasta que la sede que recibe lo confirma.'}
      </p>
      {tab !== 'enviar' && <BoticaSelector />}

      <div className="mb-4 flex flex-wrap gap-2">
        {!esAdmin && (
          <button className={tab === 'recibir' ? 'btn-primario' : 'btn-secundario'} onClick={() => setTab('recibir')}>
            <PackageCheck size={18} /> Por recibir {recibir.data && recibir.data.length > 0 && <span className="rounded-full bg-red-600 px-2 text-xs text-white">{recibir.data.length}</span>}
          </button>
        )}
        <button className={tab === 'enviar' ? 'btn-primario' : 'btn-secundario'} onClick={() => setTab('enviar')}><Send size={18} /> {esAdmin ? 'Enviar entre sedes' : 'Enviar a otra sede'}</button>
        <button className={tab === 'historial' ? 'btn-primario' : 'btn-secundario'} onClick={() => setTab('historial')}><Clock size={18} /> Historial</button>
      </div>

      {tab === 'recibir' && (
        <>
          {recibir.error && <ErrorMsg msg={recibir.error} />}
          {recibir.cargando && !recibir.data && <Cargando />}
          {recibir.data?.length === 0 && <Vacio>No hay traslados en camino hacia su sede.</Vacio>}
          <div className="space-y-2">
            {recibir.data?.map((t) => <FilaTraslado key={t.id} t={t} abrir={() => setAbierto(t.id)} destacado />)}
          </div>
        </>
      )}

      {tab === 'enviar' && <NuevoTraslado listo={(id) => { refrescar(); setTab('historial'); setAbierto(id) }} />}

      {tab === 'historial' && (
        <>
          {esAdmin && enCamino.length > 0 && (
            <Card className="mb-3 flex items-center gap-2 bg-sky-50 text-sm text-sky-900">
              <Truck size={18} /> {enCamino.length} traslado{enCamino.length > 1 ? 's' : ''} en camino, esperando confirmación de la sede destino.
            </Card>
          )}
          {historial.error && <ErrorMsg msg={historial.error} />}
          {historial.cargando && !historial.data && <Cargando />}
          {historial.data?.length === 0 && <Vacio>Aún no hay traslados.</Vacio>}
          <div className="space-y-2">
            {historial.data?.map((t) => <FilaTraslado key={t.id} t={t} abrir={() => setAbierto(t.id)} />)}
          </div>
        </>
      )}

      {abierto !== null && <DetalleTraslado id={abierto} cerrar={() => setAbierto(null)} cambio={refrescar} />}
    </div>
  )
}

function FilaTraslado({ t, abrir, destacado }: { t: Traslado; abrir: () => void; destacado?: boolean }) {
  const e = ESTADO_TRASLADO[t.estado]
  return (
    <button onClick={abrir} className="block w-full text-left">
      <Card className={`p-3 ${destacado ? 'ring-2 ring-sky-300' : ''}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="whitespace-nowrap font-semibold">{t.numero}</span>
          <Badge tono={e.tono}>{e.texto}</Badge>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 font-medium text-slate-700">
          {t.origenNombre} <ArrowRight size={16} className="text-slate-400" /> {t.destinoNombre}
        </div>
        <div className="mt-1 text-sm text-slate-500">
          {t.numItems} producto{t.numItems === 1 ? '' : 's'} · {t.unidades} und · Salió {fechaHora(t.fechaSalida)} ({t.usuarioEnvia})
          {t.fechaIngreso && t.estado !== 'anulado' && <> · {t.estado === 'rechazado' ? 'Rechazado' : 'Ingresó'} {fechaHora(t.fechaIngreso)} ({t.usuarioRecibe})</>}
        </div>
        {destacado && <div className="mt-2 text-sm font-semibold text-sky-800">Toque para revisar lo que llegó y confirmar el ingreso →</div>}
      </Card>
    </button>
  )
}

// ---------- Nuevo traslado (salida) ----------
interface LineaTr { ps: ProductoStock; presentacion: Presentacion; cantidad: number }

function NuevoTraslado({ listo }: { listo: (id: number) => void }) {
  const { usuario } = useAuth()
  const esAdmin = usuario?.rol === 'admin'
  const sedes = useDatos(getDestinos, []) // vendedora: las otras sedes; administradora: todas
  const [origen, setOrigen] = useState('')
  const [destino, setDestino] = useState('')
  const [q, setQ] = useState('')
  // La vendedora siempre envía desde su sede; la administradora elige el origen
  const stock = useDatos(() => (esAdmin && !origen ? Promise.resolve([] as ProductoStock[]) : getStock(esAdmin ? origen : 'todas', q)), [q, origen])
  const destinos = (sedes.data ?? []).filter((b) => String(b.id) !== origen)
  const n0 = esAdmin ? 1 : 0
  const [lineas, setLineas] = useState<LineaTr[]>([])
  const [actual, setActual] = useState<ProductoStock | null>(null)
  const [obs, setObs] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  const usadas = (pid: number) => lineas.filter((l) => l.ps.producto.id === pid).reduce((s, l) => s + unidadesDe(l.ps.producto, l.presentacion, l.cantidad), 0)

  async function enviar() {
    setError('')
    setEnviando(true)
    try {
      const r = await enviarTraslado({ origenId: esAdmin ? Number(origen) : undefined, destinoId: Number(destino), observacion: obs, items: lineas.map((l) => ({ productoId: l.ps.producto.id, presentacion: l.presentacion, cantidad: l.cantidad })) })
      listo(r.id)
    } catch (e) { setError((e as Error).message) } finally { setEnviando(false) }
  }

  return (
    <div>
      {esAdmin && (
        <Paso n={1} titulo="¿De qué sede sale?" hecho={!!origen}>
          <div className="grid gap-2 sm:grid-cols-2">
            {sedes.data?.map((b) => (
              <button key={b.id} onClick={() => { setOrigen(String(b.id)); setLineas([]); setActual(null); if (destino === String(b.id)) setDestino('') }}
                className={`rounded-xl p-3 text-left ring-2 ${origen === String(b.id) ? 'bg-marca-50 ring-marca-600' : 'bg-white ring-slate-200'}`}>
                <div className="font-semibold">{b.nombre}</div>
                <div className="text-sm text-slate-500">{b.direccion}</div>
              </button>
            ))}
          </div>
        </Paso>
      )}

      <Paso n={n0 + 1} titulo="¿A qué sede lo envía?" hecho={!!destino}>
        {destinos.length === 0 && <p className="text-slate-500">{esAdmin && !origen ? 'Primero elija la sede de origen.' : 'No hay otras sedes activas.'}</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          {destinos.map((b) => (
            <button key={b.id} onClick={() => setDestino(String(b.id))} className={`rounded-xl p-3 text-left ring-2 ${destino === String(b.id) ? 'bg-marca-50 ring-marca-600' : 'bg-white ring-slate-200'}`}>
              <div className="font-semibold">{b.nombre}</div>
              <div className="text-sm text-slate-500">{b.direccion}</div>
            </button>
          ))}
        </div>
      </Paso>

      <Paso n={n0 + 2} titulo="¿Qué productos salen?" hecho={lineas.length > 0}>
        {esAdmin && !origen ? <p className="text-slate-500">Primero elija la sede de origen.</p> : actual ? (
          <FormLinea ps={actual} disponible={actual.stock - usadas(actual.producto.id)} cancelar={() => setActual(null)} agregar={(l) => { setLineas([...lineas, l]); setActual(null) }} />
        ) : (
          <>
            <div className="relative">
              <Search size={20} className="absolute left-3 top-3 text-slate-400" />
              <input className="input pl-11" placeholder="Buscar producto…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="mt-2 max-h-72 overflow-y-auto rounded-xl border border-slate-200">
              {stock.data?.map((s) => {
                const disp = s.stock - usadas(s.producto.id)
                return (
                  <button key={s.producto.id} disabled={disp <= 0} onClick={() => setActual(s)} className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5 text-left last:border-0 hover:bg-marca-50 disabled:opacity-40">
                    <span className="font-medium">{s.producto.nombre} <span className="font-normal text-slate-500">{s.producto.concentracion}</span></span>
                    <span className="text-sm text-slate-500">{disp > 0 ? desglose(disp, s.producto) : 'Sin stock'}</span>
                  </button>
                )
              })}
            </div>
          </>
        )}
        {lineas.length > 0 && (
          <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
            {lineas.map((l, i) => (
              <div key={i} className="flex items-center justify-between gap-2 px-3 py-2">
                <span><b>{l.cantidad} {NOMBRE_PRESENTACION[l.presentacion]}</b> {l.ps.producto.nombre} {l.ps.producto.concentracion} <span className="text-sm text-slate-500">({unidadesDe(l.ps.producto, l.presentacion, l.cantidad)} und)</span></span>
                <button onClick={() => setLineas(lineas.filter((_, k) => k !== i))} className="p-1 text-slate-400 hover:text-red-600" aria-label="Quitar"><Trash2 size={16} /></button>
              </div>
            ))}
          </div>
        )}
      </Paso>

      <Paso n={n0 + 3} titulo="Registrar la salida">
        <input className="input mb-3" placeholder="Observación (opcional): quién lo lleva, motivo…" value={obs} onChange={(e) => setObs(e.target.value)} maxLength={200} />
        {error && <div className="mb-3"><ErrorMsg msg={error} /></div>}
        <button className="btn-primario w-full py-3.5 text-lg" disabled={(esAdmin && !origen) || !destino || !lineas.length || enviando} onClick={enviar}>
          <Truck size={22} /> Registrar salida ({lineas.length} producto{lineas.length === 1 ? '' : 's'})
        </button>
        <p className="mt-2 text-center text-sm text-slate-500">El stock sale de {esAdmin ? 'la sede de origen' : 'su sede'} ahora (con la hora de salida) y entra a la otra cuando allá confirmen la llegada.</p>
      </Paso>
    </div>
  )
}

function FormLinea({ ps, disponible, cancelar, agregar }: { ps: ProductoStock; disponible: number; cancelar: () => void; agregar: (l: LineaTr) => void }) {
  const p = ps.producto
  const porCaja = p.unidadesPorBlister * p.blistersPorCaja
  const opciones: Presentacion[] = porCaja > 1 ? (p.unidadesPorBlister > 1 ? ['caja', 'blister', 'unidad'] : ['caja', 'unidad']) : ['unidad']
  const [pres, setPres] = useState<Presentacion>(opciones[0])
  const [cant, setCant] = useState('')
  const unidades = unidadesDe(p, pres, Number(cant) || 0)
  const excede = unidades > disponible
  return (
    <div className="rounded-xl bg-marca-50 p-4 ring-1 ring-marca-200">
      <div className="text-lg font-bold">{p.nombre} {p.concentracion}</div>
      <div className="mb-3 text-sm text-slate-600">Disponible: {desglose(disponible, p)} ({disponible} und)</div>
      <div className="mb-3 grid grid-cols-3 gap-2">
        {opciones.map((x) => (
          <button key={x} onClick={() => setPres(x)} className={`rounded-xl py-2.5 font-medium ring-1 ${pres === x ? 'bg-marca-700 text-white ring-marca-700' : 'bg-white ring-slate-300'}`}>
            {x === 'caja' ? 'Cajas' : x === 'blister' ? 'Blísters' : 'Unidades'}
          </button>
        ))}
      </div>
      <input className="input text-lg" inputMode="numeric" placeholder="Cantidad" value={cant} onChange={(e) => setCant(e.target.value.replace(/\D/g, ''))} autoFocus />
      {Number(cant) > 0 && <p className={`mt-1 text-sm ${excede ? 'font-medium text-red-700' : 'text-slate-600'}`}>= {unidades} und {excede && '· supera lo disponible'}</p>}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <button className="btn-secundario" onClick={cancelar}>Cancelar</button>
        <button className="btn-primario" disabled={!(Number(cant) > 0) || excede} onClick={() => agregar({ ps, presentacion: pres, cantidad: Number(cant) })}>Agregar</button>
      </div>
    </div>
  )
}

// ---------- Detalle / confirmar ingreso ----------
function DetalleTraslado({ id, cerrar, cambio }: { id: number; cerrar: () => void; cambio: () => void }) {
  const { usuario } = useAuth()
  const { data, error, recargar } = useDatos(() => getTraslado(id), [id])
  const [recibidas, setRecibidas] = useState<Record<number, string>>({})
  const [obs, setObs] = useState('')
  const [motivo, setMotivo] = useState('')
  const [modo, setModo] = useState<'ver' | 'rechazar' | 'anular'>('ver')
  const [err, setErr] = useState('')
  const [trabajando, setTrabajando] = useState(false)

  const soyDestino = usuario?.rol === 'vendedora' && data?.destinoId === usuario.boticaId
  // Anula la sede de origen o la administradora (jefa)
  const soyOrigen = usuario?.rol === 'admin' || (usuario?.rol === 'vendedora' && data?.origenId === usuario.boticaId)
  const pendiente = data?.estado === 'en_transito'
  const valor = (it: TrasladoDetalle['items'][number]) => (recibidas[it.id] === undefined ? it.unidadesEnviadas : Number(recibidas[it.id] || 0))
  const hayFaltante = data?.items.some((it) => valor(it) < it.unidadesEnviadas)

  async function accion(fn: () => Promise<unknown>) {
    setErr('')
    setTrabajando(true)
    try { await fn(); cambio(); recargar(); setModo('ver') } catch (e) { setErr((e as Error).message) } finally { setTrabajando(false) }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center" onClick={cerrar}>
      <div onClick={(e) => e.stopPropagation()} className="max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Traslado {data?.numero}</h2>
            {data && <div className="flex items-center gap-1 text-slate-600">{data.origenNombre} <ArrowRight size={14} /> {data.destinoNombre}</div>}
          </div>
          <button onClick={cerrar} aria-label="Cerrar"><X /></button>
        </div>
        {error && <ErrorMsg msg={error} />}
        {!data && !error && <Cargando />}
        {data && (
          <>
            <div className="mb-3 grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-3 text-sm">
                <div className="text-xs font-semibold uppercase text-slate-500">Salida</div>
                <div className="font-semibold">{fechaHora(data.fechaSalida)}</div>
                <div className="text-slate-600">{data.usuarioEnvia} · {data.origenNombre}</div>
                {data.observacionEnvio && <div className="mt-1 text-slate-600">“{data.observacionEnvio}”</div>}
              </div>
              <div className="rounded-xl bg-slate-50 p-3 text-sm">
                <div className="text-xs font-semibold uppercase text-slate-500">Ingreso</div>
                {data.fechaIngreso ? (
                  <>
                    <div className="font-semibold">{fechaHora(data.fechaIngreso)}</div>
                    <div className="text-slate-600">{data.usuarioRecibe} · {data.destinoNombre}</div>
                  </>
                ) : <div className="text-slate-600">{data.estado === 'anulado' ? '—' : 'Pendiente de confirmar'}</div>}
                {data.observacionRecepcion && <div className="mt-1 text-slate-600">“{data.observacionRecepcion}”</div>}
              </div>
            </div>
            <div className="mb-3"><Badge tono={ESTADO_TRASLADO[data.estado].tono}>{ESTADO_TRASLADO[data.estado].texto}</Badge></div>

            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {data.items.map((it) => {
                const prod = { unidadesPorBlister: it.unidadesPorBlister, blistersPorCaja: it.blistersPorCaja } as Parameters<typeof desglose>[1]
                return (
                  <div key={it.id} className="p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold">{it.producto}</div>
                        <div className="text-sm text-slate-500">
                          Enviado: {it.cantidad} {NOMBRE_PRESENTACION[it.presentacion]} = {it.unidadesEnviadas} und · lotes {it.lotes.map((l) => `${l.numero} (${l.unidades})`).join(', ')}
                        </div>
                      </div>
                      {soyDestino && pendiente ? (
                        <label className="text-right">
                          <span className="block text-xs font-medium text-slate-500">Unidades que llegaron</span>
                          <input className="input w-28 text-center" inputMode="numeric" value={recibidas[it.id] ?? String(it.unidadesEnviadas)}
                            onChange={(e) => setRecibidas({ ...recibidas, [it.id]: e.target.value.replace(/\D/g, '') })} />
                        </label>
                      ) : it.unidadesRecibidas !== null && (
                        <span className={`text-sm font-semibold ${it.unidadesRecibidas < it.unidadesEnviadas ? 'text-amber-700' : 'text-emerald-700'}`}>
                          Llegaron {it.unidadesRecibidas} und {it.unidadesRecibidas < it.unidadesEnviadas && `(faltan ${it.unidadesEnviadas - it.unidadesRecibidas})`}
                        </span>
                      )}
                    </div>
                    {soyDestino && pendiente && valor(it) > 0 && <div className="mt-1 text-xs text-slate-500">= {desglose(valor(it), prod)}</div>}
                  </div>
                )
              })}
            </div>

            {err && <div className="mt-3"><ErrorMsg msg={err} /></div>}

            {soyDestino && pendiente && modo === 'ver' && (
              <div className="mt-4 space-y-3">
                {hayFaltante && <input className="input" placeholder="¿Qué pasó con lo que falta? (obligatorio)" value={obs} onChange={(e) => setObs(e.target.value)} />}
                <button className="btn-primario w-full py-3.5 text-lg" disabled={trabajando || (hayFaltante && obs.trim().length < 3)}
                  onClick={() => accion(() => recibirTraslado(id, data.items.map((it) => ({ itemId: it.id, unidadesRecibidas: valor(it) })), obs))}>
                  <CheckCircle2 size={22} /> Confirmar ingreso a mi sede
                </button>
                <button className="w-full text-sm font-medium text-red-700 underline" onClick={() => setModo('rechazar')}>No llegó / rechazar el traslado</button>
              </div>
            )}
            {soyOrigen && pendiente && modo === 'ver' && (
              <button className="btn-secundario mt-4 w-full" onClick={() => setModo('anular')}>Anular (no salió de la sede)</button>
            )}
            {modo !== 'ver' && (
              <div className="mt-4 space-y-2 rounded-xl bg-red-50 p-3">
                <p className="text-sm text-red-900">{modo === 'rechazar' ? 'El stock volverá a la sede de origen.' : `El stock vuelve a ${data.origenNombre}.`} Indique el motivo:</p>
                <input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo" />
                <div className="grid grid-cols-2 gap-2">
                  <button className="btn-secundario" onClick={() => setModo('ver')}>Volver</button>
                  <button className="btn bg-red-700 text-white" disabled={motivo.trim().length < 5 || trabajando}
                    onClick={() => accion(() => (modo === 'rechazar' ? rechazarTraslado(id, motivo) : anularTraslado(id, motivo)))}>
                    {modo === 'rechazar' ? 'Rechazar' : 'Anular'}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
