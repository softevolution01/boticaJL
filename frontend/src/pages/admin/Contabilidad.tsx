import { useState, type FormEvent } from 'react'
import { Eye, Plus, X } from 'lucide-react'
import BoticaSelector from '../../components/BoticaSelector'
import { Filtro, Opciones, PanelFiltros } from '../../components/Filtros'
import RangoFechas, { rangoMes, type Rango } from '../../components/RangoFechas'
import { Badge, Card, Cargando, ErrorMsg, Titulo, Vacio } from '../../components/ui'
import { useAuth } from '../../context/Auth'
import { useDatos } from '../../hooks'
import { anularGasto, CATEGORIAS_GASTO, getBoticas, getGastos, getLibro, getResultados, registrarGasto, type Resultados } from '../../services/api'
import { fechaCorta, fechaHora, hoyStr, NOMBRE_MEDIO, S } from '../../utils/format'

const CATEGORIA: Record<string, string> = {
  venta: 'Venta', anulacion_venta: 'Anulación de venta', compra: 'Compra a proveedor', egreso_caja: 'Gasto de caja', gasto: 'Gasto', anulacion_gasto: 'Anulación de gasto',
  alquiler: 'Alquiler', servicios: 'Luz, agua, internet', sueldos: 'Sueldos', impuestos: 'Impuestos', mantenimiento: 'Mantenimiento',
  marketing: 'Publicidad', transporte: 'Transporte', otros: 'Otros',
}

export default function Contabilidad() {
  const [tab, setTab] = useState<'resultados' | 'libro' | 'gastos'>('resultados')
  const [rango, setRango] = useState<Rango>(rangoMes())
  return (
    <div>
      <Titulo>Contabilidad</Titulo>
      <PanelFiltros>
        <Filtro icono={Eye} titulo="¿Qué quiere ver?">
          <Opciones valor={tab} cambiar={setTab} opciones={[
            { valor: 'resultados', texto: '¿Cuánto gané?' },
            { valor: 'libro', texto: 'Ingresos y egresos' },
            { valor: 'gastos', texto: 'Gastos del negocio' },
          ]} />
        </Filtro>
        <BoticaSelector />
        <RangoFechas valor={rango} cambiar={setRango} />
      </PanelFiltros>
      {tab === 'resultados' && <EstadoResultados rango={rango} />}
      {tab === 'libro' && <LibroContable rango={rango} />}
      {tab === 'gastos' && <Gastos rango={rango} />}
    </div>
  )
}

function EstadoResultados({ rango }: { rango: Rango }) {
  const { boticaSel } = useAuth()
  const { data, error, cargando } = useDatos(() => getResultados(boticaSel, rango), [boticaSel, rango.desde, rango.hasta])
  if (error) return <ErrorMsg msg={error} />
  if (cargando && !data) return <Cargando />
  if (!data) return null
  const r: Resultados = data
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <Card className="tabular space-y-1.5 text-sm">
        <Linea l="Ventas a precio normal" v={r.ventasBrutas} />
        <Linea l="− Descuentos dados" v={-r.descuentos} tenue />
        <Linea l={`Ventas netas (${r.tickets} ticket${r.tickets === 1 ? "" : "s"})`} v={r.ventasNetas} fuerte borde />
        <Linea l="− Costo de lo vendido" v={-r.costoVentas} tenue />
        <Linea l={`Ganancia bruta (margen ${r.margenBrutoPct}%)`} v={r.utilidadBruta} fuerte borde />
        <Linea l="− Gastos pagados con dinero de caja" v={-r.egresosCaja} tenue />
        <Linea l="− Gastos del negocio (alquiler, sueldos…)" v={-r.gastosGenerales} tenue />
        <Linea l="− Pérdidas de inventario" v={-r.perdidas.total} tenue />
        <div className={`mt-2 flex justify-between rounded-xl px-3 py-3 text-lg font-bold ${r.utilidadNeta >= 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>
          <span>{r.utilidadNeta >= 0 ? 'Ganancia del periodo' : 'Pérdida del periodo'}</span>
          <span>{S(r.utilidadNeta)}</span>
        </div>
        {r.unidadesSinCosto > 0 && <p className="pt-2 text-xs text-amber-700">{r.unidadesSinCosto} unidades vendidas no tienen costo registrado: la ganancia real puede ser menor. Ingrese el costo al registrar las compras.</p>}
        <p className="pt-2 text-xs text-slate-500">Cálculo de gestión. Las ventas incluyen IGV ({S(r.igvIncluido)} estimado). Para declaraciones a SUNAT use el reporte de su contador.</p>
      </Card>
      <div className="space-y-3">
        <Card className="text-sm">
          <div className="mb-2 font-semibold">Pérdidas de inventario</div>
          <Mini l="Bajas (vencidos, rotos, robo)" v={r.perdidas.mermas} />
          <Mini l="Ajustes por conteo" v={r.perdidas.ajustesConteo} />
          <Mini l="Faltantes en traslados" v={r.perdidas.faltantesTraslado} />
        </Card>
        <Card className="text-sm">
          <div className="mb-2 font-semibold">Gastos por categoría</div>
          {r.gastosPorCategoria.length === 0 && <div className="text-slate-500">Sin gastos registrados.</div>}
          {r.gastosPorCategoria.map((g) => <Mini key={g.categoria} l={CATEGORIA[g.categoria] ?? g.categoria} v={g.total} />)}
        </Card>
        <Card className="text-sm">
          <Mini l={`Compras a proveedores (${r.compras.cantidad})`} v={r.compras.total} />
          <Mini l={`Ventas anuladas (${r.anuladas.cantidad})`} v={r.anuladas.total} />
          <p className="mt-1 text-xs text-slate-500">Las compras no restan la ganancia hasta que se venden (se cuentan como "costo de lo vendido").</p>
        </Card>
      </div>
    </div>
  )
}

function Linea({ l, v, fuerte, tenue, borde }: { l: string; v: number; fuerte?: boolean; tenue?: boolean; borde?: boolean }) {
  return (
    <div className={`flex justify-between ${borde ? 'border-t border-slate-200 pt-1.5' : ''} ${fuerte ? 'font-semibold text-slate-900' : tenue ? 'text-slate-500' : 'text-slate-700'}`}>
      <span>{l}</span><span>{S(v)}</span>
    </div>
  )
}
const Mini = ({ l, v }: { l: string; v: number }) => <div className="tabular flex justify-between py-0.5 text-slate-600"><span>{l}</span><span className="font-medium text-slate-800">{S(v)}</span></div>

function LibroContable({ rango }: { rango: Rango }) {
  const { boticaSel } = useAuth()
  const { data, error, cargando } = useDatos(() => getLibro(boticaSel, rango), [boticaSel, rango.desde, rango.hasta])
  if (error) return <ErrorMsg msg={error} />
  if (cargando && !data) return <Cargando />
  if (!data) return null
  return (
    <>
      <div className="mb-3 grid grid-cols-3 gap-3">
        <Card className="p-3"><div className="text-xs text-slate-500">Ingresos</div><div className="tabular text-lg font-bold text-emerald-700">{S(data.ingresos)}</div></Card>
        <Card className="p-3"><div className="text-xs text-slate-500">Egresos</div><div className="tabular text-lg font-bold text-red-700">{S(data.egresos)}</div></Card>
        <Card className="p-3"><div className="text-xs text-slate-500">Saldo</div><div className="tabular text-lg font-bold">{S(data.saldo)}</div></Card>
      </div>
      {data.movimientos.length === 0 && <Vacio>Sin movimientos en este periodo.</Vacio>}
      <Card className="divide-y divide-slate-100 p-0 text-sm">
        {data.movimientos.map((m) => (
          <div key={m.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
            <div className="min-w-0">
              <div className="truncate font-medium">{m.descripcion}</div>
              <div className="truncate text-xs text-slate-500">
                {fechaHora(m.fecha)} · {CATEGORIA[m.categoria] ?? m.categoria} · {m.botica}{m.medioPago ? ` · ${NOMBRE_MEDIO[m.medioPago] ?? m.medioPago}` : ''}{m.usuario ? ` · ${m.usuario}` : ''}
              </div>
            </div>
            <span className={`tabular shrink-0 font-semibold ${m.tipo === 'ingreso' ? 'text-emerald-700' : 'text-red-700'}`}>{m.tipo === 'ingreso' ? '+' : '−'}{S(m.monto)}</span>
          </div>
        ))}
      </Card>
      <p className="mt-2 text-xs text-slate-500">Se llena solo con cada venta, anulación, compra con costo, gasto de caja y gasto del negocio. No se edita: los errores se corrigen anulando.</p>
    </>
  )
}

function Gastos({ rango }: { rango: Rango }) {
  const { boticaSel } = useAuth()
  const [version, setVersion] = useState(0)
  const { data, error, cargando } = useDatos(() => getGastos(boticaSel, rango), [boticaSel, rango.desde, rango.hasta, version])
  const [nuevo, setNuevo] = useState(false)
  const [err, setErr] = useState('')
  const total = (data ?? []).filter((g) => !g.anulado).reduce((s, g) => s + g.monto, 0)

  async function anular(id: number) {
    const motivo = prompt('Motivo de la anulación (mín. 5 letras):')
    if (!motivo) return
    try { await anularGasto(id, motivo); setVersion((v) => v + 1) } catch (e) { setErr((e as Error).message) }
  }

  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <div className="text-sm text-slate-600">Total del periodo: <b className="tabular text-slate-900">{S(total)}</b></div>
        <button className="btn-primario py-2 text-sm" onClick={() => setNuevo(true)}><Plus size={16} /> Registrar gasto</button>
      </div>
      {(error || err) && <ErrorMsg msg={error || err} />}
      {cargando && !data && <Cargando />}
      {data?.length === 0 && <Vacio>No hay gastos registrados en este periodo. Registre alquiler, luz, sueldos, etc. para ver su ganancia real.</Vacio>}
      <div className="space-y-2">
        {data?.map((g) => (
          <Card key={g.id} className={`flex items-center justify-between gap-2 p-3 ${g.anulado ? 'opacity-60' : ''}`}>
            <div className="min-w-0">
              <div className="font-semibold">{g.descripcion} {g.anulado && <Badge tono="peligro">Anulado</Badge>}</div>
              <div className="text-xs text-slate-500">{fechaCorta(g.fecha)} · {CATEGORIA[g.categoria]} · {g.botica}{g.comprobante ? ` · Comp. ${g.comprobante}` : ''}</div>
            </div>
            <div className="text-right">
              <div className={`tabular font-bold ${g.anulado ? 'line-through' : ''}`}>{S(g.monto)}</div>
              {!g.anulado && <button className="text-xs text-red-700 underline" onClick={() => anular(g.id)}>Anular</button>}
            </div>
          </Card>
        ))}
      </div>
      {nuevo && <NuevoGasto cerrar={() => setNuevo(false)} listo={() => { setNuevo(false); setVersion((v) => v + 1) }} />}
    </>
  )
}

function NuevoGasto({ cerrar, listo }: { cerrar: () => void; listo: () => void }) {
  const boticas = useDatos(getBoticas, [])
  const [f, setF] = useState({ fecha: hoyStr(), categoria: 'alquiler', descripcion: '', monto: '', boticaId: '', comprobante: '' })
  const [error, setError] = useState('')
  async function enviar(e: FormEvent) {
    e.preventDefault()
    try {
      await registrarGasto({ fecha: f.fecha, categoria: f.categoria, descripcion: f.descripcion, monto: Number(f.monto), boticaId: f.boticaId ? Number(f.boticaId) : null, comprobante: f.comprobante })
      listo()
    } catch (err) { setError((err as Error).message) }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={cerrar}>
      <form onSubmit={enviar} onClick={(e) => e.stopPropagation()} className="w-full max-w-md space-y-3 rounded-t-3xl bg-white p-5 sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Registrar gasto</h2>
          <button type="button" onClick={cerrar} aria-label="Cerrar"><X /></button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input type="date" className="input" value={f.fecha} max={hoyStr()} onChange={(e) => setF({ ...f, fecha: e.target.value })} required />
          <select className="input" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
            {CATEGORIAS_GASTO.map((c) => <option key={c} value={c}>{CATEGORIA[c]}</option>)}
          </select>
        </div>
        <input className="input" placeholder="Descripción (ej. Alquiler diciembre)" value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} required minLength={3} />
        <div className="grid grid-cols-2 gap-2">
          <input className="input tabular" inputMode="decimal" placeholder="Monto S/" value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} required />
          <input className="input" placeholder="N° comprobante (opcional)" value={f.comprobante} onChange={(e) => setF({ ...f, comprobante: e.target.value })} />
        </div>
        <select className="input" value={f.boticaId} onChange={(e) => setF({ ...f, boticaId: e.target.value })}>
          <option value="">General (todo el negocio)</option>
          {boticas.data?.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
        </select>
        {error && <ErrorMsg msg={error} />}
        <button className="btn-primario w-full">Guardar gasto</button>
      </form>
    </div>
  )
}

