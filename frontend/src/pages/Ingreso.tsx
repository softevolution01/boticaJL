import { useState } from 'react'
import { CheckCircle2, PackagePlus, Trash2 } from 'lucide-react'
import ElegirProducto from '../components/ElegirProducto'
import Paso from '../components/Paso'
import SedeOperacion from '../components/SedeOperacion'
import { Card, ErrorMsg, Titulo } from '../components/ui'
import { useAuth } from '../context/Auth'
import { registrarIngreso, type ItemIngreso } from '../services/api'
import { unidadesDe } from '../services/logica'
import type { Presentacion, Producto } from '../types'
import { diasHasta, isoLocal, S } from '../utils/format'

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const ANIOS = Array.from({ length: 7 }, (_, i) => new Date().getFullYear() + i)
const mesAnio = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`

type Linea = ItemIngreso & { producto: Producto }

export default function Ingreso() {
  const { usuario } = useAuth()
  const [sede, setSede] = useState(String(usuario?.boticaId ?? ''))
  const [documento, setDocumento] = useState('')
  const [lineas, setLineas] = useState<Linea[]>([])
  const [actual, setActual] = useState<Producto | null>(null)
  const [error, setError] = useState('')
  const [listo, setListo] = useState<{ productos: number; unidades: number; referencia: string } | null>(null)

  const datosOk = !!sede && documento.trim().length >= 3

  if (listo) {
    return (
      <div className="mx-auto max-w-lg text-center">
        <CheckCircle2 size={64} className="mx-auto mt-8 text-marca-600" />
        <h1 className="mt-3 text-2xl font-bold">Mercadería ingresada</h1>
        <p className="mt-1 text-slate-600">{listo.referencia}</p>
        <Card className="mt-5 text-lg">
          <b>{listo.productos}</b> producto{listo.productos === 1 ? '' : 's'} · <b>{listo.unidades}</b> unidades agregadas al stock
        </Card>
        <p className="mt-3 text-sm text-slate-500">Cada lote quedó registrado con su vencimiento y ya aparece en Stock y en el Kardex.</p>
        <button className="btn-primario mt-6 w-full py-3.5 text-lg" onClick={() => { setListo(null); setLineas([]); setDocumento('') }}>
          Registrar otra factura
        </button>
      </div>
    )
  }

  async function guardar() {
    setError('')
    try {
      setListo(await registrarIngreso({ boticaId: Number(sede), documento, items: lineas.map(({ producto, ...it }) => it) }))
    } catch (e) { setError((e as Error).message) }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Titulo>Ingresar mercadería</Titulo>
      <p className="-mt-2 mb-4 text-slate-600">Úselo cuando llega una compra de la droguería. Tenga la factura a la mano.</p>

      <Paso n={1} titulo="¿En qué sede y con qué factura?" hecho={datosOk}>
        <div className="grid gap-3 sm:grid-cols-2">
          <SedeOperacion valor={sede} cambiar={setSede} />
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">N° de factura</span>
            <input className="input uppercase" placeholder="F001-12345" value={documento} onChange={(e) => setDocumento(e.target.value)} />
          </label>
        </div>
      </Paso>

      <Paso n={2} titulo="Agregue cada producto de la factura" hecho={lineas.length > 0}>
        {actual ? (
          <FormLinea producto={actual} cancelar={() => setActual(null)} agregar={(l) => { setLineas([...lineas, l]); setActual(null) }} />
        ) : (
          <ElegirProducto onElegir={setActual} />
        )}

        {lineas.length > 0 && (
          <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
            {lineas.map((l, i) => (
              <div key={i} className="flex items-center justify-between gap-2 px-3 py-2.5">
                <div className="min-w-0">
                  <div className="font-semibold">{l.producto.nombre} {l.producto.concentracion}</div>
                  <div className="text-sm text-slate-500">
                    {l.cantidad} {l.presentacion === 'caja' ? 'caja(s)' : l.presentacion === 'blister' ? 'blíster(s)' : 'unidad(es)'} = {unidadesDe(l.producto, l.presentacion, l.cantidad)} und · Lote {l.lote.toUpperCase()} · vence {mesAnio(l.vencimiento)}
                    {l.costoTotal ? ` · ${S(l.costoTotal)}` : ''}
                  </div>
                </div>
                <button onClick={() => setLineas(lineas.filter((_, k) => k !== i))} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Quitar">
                  <Trash2 size={18} />
                </button>
              </div>
            ))}
          </div>
        )}
      </Paso>

      <Paso n={3} titulo="Revise y guarde">
        {error && <div className="mb-3"><ErrorMsg msg={error} /></div>}
        <button className="btn-primario w-full py-3.5 text-lg" disabled={!datosOk || !lineas.length} onClick={guardar}>
          <PackagePlus size={22} /> Guardar ingreso ({lineas.length} producto{lineas.length === 1 ? '' : 's'})
        </button>
        {!datosOk && <p className="mt-2 text-center text-sm text-slate-500">Complete primero los datos de la factura (paso 1).</p>}
      </Paso>
    </div>
  )
}

function FormLinea({ producto: p, cancelar, agregar }: { producto: Producto; cancelar: () => void; agregar: (l: Linea) => void }) {
  const porCaja = p.unidadesPorBlister * p.blistersPorCaja
  const [pres, setPres] = useState<Presentacion>(porCaja > 1 ? 'caja' : 'unidad')
  const [cantidad, setCantidad] = useState('')
  const [lote, setLote] = useState('')
  const [mes, setMes] = useState('')
  const [anio, setAnio] = useState('')
  // Las cajas traen "VENC. 12/2027": se toma el último día de ese mes.
  const venc = mes && anio ? isoLocal(new Date(Number(anio), Number(mes), 0)).slice(0, 10) : ''
  const [costo, setCosto] = useState('')
  const dias = venc ? diasHasta(venc) : null
  const ok = Number(cantidad) > 0 && lote.trim() && venc && dias! > 0

  return (
    <div className="rounded-xl bg-marca-50 p-4 ring-1 ring-marca-200">
      <div className="mb-3 text-lg font-bold">{p.nombre} {p.concentracion}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <span className="mb-1 block text-sm font-medium text-slate-700">¿Cómo viene?</span>
          <div className="grid grid-cols-3 gap-2">
            {(porCaja > 1 ? ['caja', 'blister', 'unidad'] : ['unidad']).map((x) => (
              <button key={x} type="button" onClick={() => setPres(x as Presentacion)}
                className={`rounded-xl py-2.5 font-medium ring-1 ${pres === x ? 'bg-marca-700 text-white ring-marca-700' : 'bg-white ring-slate-300'}`}>
                {x === 'caja' ? 'Cajas' : x === 'blister' ? 'Blísters' : 'Unidades'}
              </button>
            ))}
          </div>
          {porCaja > 1 && <p className="mt-1 text-xs text-slate-500">1 caja = {p.blistersPorCaja} blísters x {p.unidadesPorBlister} = {porCaja} unidades</p>}
        </div>
        <Campo label="Cantidad">
          <input className="input text-lg" inputMode="numeric" value={cantidad} onChange={(e) => setCantidad(e.target.value.replace(/\D/g, ''))} autoFocus />
        </Campo>
        <Campo label="N° de lote (impreso en la caja)">
          <input className="input uppercase" value={lote} onChange={(e) => setLote(e.target.value)} />
        </Campo>
        <Campo label="Vencimiento (como figura en la caja)">
          <div className="grid grid-cols-2 gap-2">
            <select className="input" value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mes">
              <option value="">Mes…</option>
              {MESES.map((m, i) => <option key={m} value={i + 1}>{String(i + 1).padStart(2, '0')} - {m}</option>)}
            </select>
            <select className="input" value={anio} onChange={(e) => setAnio(e.target.value)} aria-label="Año">
              <option value="">Año…</option>
              {ANIOS.map((a) => <option key={a}>{a}</option>)}
            </select>
          </div>
          {dias !== null && dias <= 0 && <p className="mt-1 text-sm font-medium text-red-700">Este producto ya está vencido. No lo reciba.</p>}
          {dias !== null && dias > 0 && dias < 180 && <p className="mt-1 text-sm font-medium text-amber-700">Vence en {dias} días (vencimiento corto). Consulte si la droguería lo acepta de cambio.</p>}
        </Campo>
        <Campo label="Costo total de la línea S/ (opcional)">
          <input className="input" inputMode="decimal" value={costo} onChange={(e) => setCosto(e.target.value)} />
        </Campo>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <button type="button" className="btn-secundario" onClick={cancelar}>Cancelar</button>
        <button type="button" className="btn-primario" disabled={!ok}
          onClick={() => agregar({ producto: p, productoId: p.id, presentacion: pres, cantidad: Number(cantidad), lote, vencimiento: venc, costoTotal: Number(costo) || null })}>
          Agregar a la lista
        </button>
      </div>
    </div>
  )
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
    </label>
  )
}
