import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FileText, Filter, Package, Search, ShieldCheck, ShoppingCart, Wallet, type LucideIcon } from 'lucide-react'
import { Filtro, Opciones, PanelFiltros } from '../../components/Filtros'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import BoticaSelector from '../../components/BoticaSelector'
import RangoFechas, { rangoMes } from '../../components/RangoFechas'
import { Badge, Card, Cargando, DentroDeReportes, ErrorMsg, KPI, Seccion, Titulo, Vacio } from '../../components/ui'
import CuadreCaja from './CuadreCaja'
import Auditoria from './Auditoria'
import Comprobantes from '../Comprobantes'
import { useAuth } from '../../context/Auth'
import { useDatos } from '../../hooks'
import { getInventario, getReporteVentas, type Inventario } from '../../services/api'
import type { Producto } from '../../types'
import { desglose, colorSede, fecha, S } from '../../utils/format'
import { ChipMedio } from '../../components/Medios'

/** Todo lo informativo de las boticas en un solo lugar (solo la administradora). */
const SECCIONES: { id: string; label: string; ayuda: string; icon: LucideIcon }[] = [
  { id: 'ventas', label: 'Ventas', ayuda: 'Cuánto, qué y quién vendió', icon: ShoppingCart },
  { id: 'caja', label: 'Cuadre de caja', ayuda: 'Cierres, sobrantes y faltantes', icon: Wallet },
  { id: 'inventario', label: 'Inventario', ayuda: 'Cuántas unidades hay en cada sede', icon: Package },
  { id: 'comprobantes', label: 'Comprobantes', ayuda: 'Boletas y facturas SUNAT', icon: FileText },
  { id: 'auditoria', label: 'Auditoría', ayuda: 'Quién hizo qué y cuándo', icon: ShieldCheck },
]

export default function Reportes() {
  const [params, setParams] = useSearchParams()
  const ver = SECCIONES.some((s) => s.id === params.get('ver')) ? params.get('ver')! : 'ventas'
  const actual = SECCIONES.find((s) => s.id === ver)!
  return (
    <div>
      <Titulo>Reportes</Titulo>
      <div className="mb-2 grid grid-cols-3 gap-2 pb-1 sm:flex sm:flex-wrap">
        {SECCIONES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            aria-pressed={ver === id}
            onClick={() => setParams({ ver: id }, { replace: true })}
            className={`flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-2.5 text-center text-xs font-semibold leading-tight transition sm:flex-row sm:gap-1.5 sm:px-3 sm:py-2 sm:text-sm ${
              ver === id ? 'bg-marca-700 text-white shadow-sm' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            <Icon size={18} className="shrink-0" /> {label}
          </button>
        ))}
      </div>
      <p className="mb-3 text-sm text-slate-500">{actual.ayuda}</p>
      <DentroDeReportes.Provider value={true}>
        {ver === 'ventas' && <Ventas />}
        {ver === 'caja' && <CuadreCaja />}
        {ver === 'inventario' && <ReporteInventario />}
        {ver === 'comprobantes' && <Comprobantes />}
        {ver === 'auditoria' && <Auditoria />}
      </DentroDeReportes.Provider>
    </div>
  )
}

function Ventas() {
  const { boticaSel } = useAuth()
  const [rango, setRango] = useState(rangoMes())
  const rep = useDatos(() => getReporteVentas(boticaSel, rango), [boticaSel, rango.desde, rango.hasta])
  const grid = '#d9d6d0'
  const texto = '#5f5c57'
  const d = rep.data
  const total = d?.porDia.reduce((s, x) => s + x.total, 0) ?? 0
  const tickets = d?.porDia.reduce((s, x) => s + x.tickets, 0) ?? 0
  const descuentos = d?.porDia.reduce((s, x) => s + x.descuentos, 0) ?? 0

  return (
    <div>
      <PanelFiltros>
        <BoticaSelector />
        <RangoFechas valor={rango} cambiar={setRango} />
      </PanelFiltros>
      {(
        <>
          {rep.error && <ErrorMsg msg={rep.error} />}
          {rep.cargando && !d && <Cargando />}
          {d && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <KPI label="Ventas" valor={S(total)} />
                <KPI label="Tickets" valor={String(tickets)} />
                <KPI label="Ticket promedio" valor={S(tickets ? total / tickets : 0)} />
                <KPI label="Descuentos dados" valor={S(descuentos)} />
              </div>

              <Seccion>Ventas por día</Seccion>
              <Card className="pb-2 pl-1 pr-2">
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={d.porDia.map((x) => ({ ...x, etiqueta: fecha(x.dia) }))} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke={grid} />
                      <XAxis dataKey="etiqueta" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: texto }} />
                      <YAxis tickLine={false} axisLine={false} width={48} tick={{ fontSize: 11, fill: texto }} />
                      <Tooltip formatter={(v: number) => [S(v), 'Ventas']} contentStyle={{ borderRadius: 12, fontSize: 13 }} />
                      <Bar dataKey="total" fill="#0b8565" radius={[4, 4, 0, 0]} maxBarSize={30} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="min-w-0">
                  <Seccion>Por sede</Seccion>
                  <Tabla filas={d.porSede.map((s) => [<span key="n" className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: colorSede(s.id) }} />{s.nombre}</span>, s.tickets, S(s.total)])} cabeza={['Sede', 'Tickets', 'Total']} />
                </div>
                <div className="min-w-0">
                  <Seccion>Por medio de pago</Seccion>
                  <Tabla filas={d.porMedio.map((m) => [<ChipMedio key="m" medio={m.medio} />, m.tickets, S(m.total)])} cabeza={['Medio', 'Tickets', 'Total']} />
                </div>
                <div className="min-w-0">
                  <Seccion>Por vendedora</Seccion>
                  <Tabla filas={d.porVendedora.map((v) => [v.nombre, v.tickets, S(v.descuentos), S(v.total)])} cabeza={['Vendedora', 'Tickets', 'Descuentos', 'Total']} />
                </div>
              </div>

              <Seccion>Productos más vendidos (con ganancia)</Seccion>
              <Tabla
                filas={d.productos.map((p) => [p.producto, p.unidades, S(p.total), <span key="u" className={p.utilidad < 0 ? 'text-red-700' : 'text-emerald-700'}>{S(p.utilidad)}</span>])}
                cabeza={['Producto', 'Unidades', 'Vendido', 'Ganancia']}
              />
            </>
          )}
        </>
      )}
    </div>
  )
}

/** En celular cada fila es una tarjeta (título + "dato: valor"); en pantallas grandes, una tabla. */
export function Tabla({ cabeza, filas }: { cabeza: string[]; filas: React.ReactNode[][] }) {
  if (!filas.length) return <Vacio>Sin datos en este periodo.</Vacio>
  return (
    <>
      <Card className="divide-y divide-slate-100 p-0 sm:hidden">
        {filas.map((f, i) => (
          <div key={i} className="px-4 py-3">
            <div className="font-semibold text-slate-900">{f[0]}</div>
            <dl className="tabular mt-1.5 space-y-1 text-sm">
              {f.slice(1).map((c, k) => (
                <div key={k} className={`flex items-start justify-between gap-3 ${k === f.length - 2 ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>
                  <dt className="shrink-0 whitespace-nowrap text-slate-500">{cabeza[k + 1]}</dt>
                  <dd className="text-right">{c}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </Card>
      <Card className="hidden overflow-x-auto p-0 sm:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              {cabeza.map((c, i) => <th key={c} className={`px-3 py-2 font-semibold ${i > 0 ? 'text-right' : ''}`}>{c}</th>)}
            </tr>
          </thead>
          <tbody className="tabular divide-y divide-slate-100">
            {filas.map((f, i) => (
              <tr key={i}>{f.map((c, k) => <td key={k} className={`px-3 py-2 ${k > 0 ? 'text-right' : ''}`}>{c}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  )
}

function ReporteInventario() {
  const { boticaSel } = useAuth()
  const { data, error, cargando } = useDatos(() => getInventario(boticaSel), [boticaSel])
  const [q, setQ] = useState('')
  const [mostrar, setMostrar] = useState<'todos' | 'bajo'>('todos')
  const filtros = (
    <PanelFiltros>
      <BoticaSelector />
      <Filtro icono={Search} titulo="¿Qué producto busca?">
        <input className="input" placeholder="Escriba el nombre del producto" value={q} onChange={(e) => setQ(e.target.value)} />
      </Filtro>
      <Filtro icono={Filter} titulo="¿Qué productos mostrar?">
        <Opciones valor={mostrar} cambiar={setMostrar} opciones={[
          { valor: 'todos', texto: 'Todos' },
          { valor: 'bajo', texto: 'Solo los que se están acabando' },
        ]} />
      </Filtro>
    </PanelFiltros>
  )
  if (error) return <>{filtros}<ErrorMsg msg={error} /></>
  if (cargando && !data) return <>{filtros}<Cargando /></>
  if (!data) return null
  const tot = data.sedes.reduce((a, s) => ({ u: a.u + s.unidades, v: a.v + s.porVencer30, x: a.x + s.vencidas, b: a.b + s.stockBajo }), { u: 0, v: 0, x: 0, b: 0 })
  const productosConStock = data.productos.filter((p) => p.total > 0).length
  const varias = data.sedes.length > 1
  const texto = q.trim().toLowerCase()
  const lista = data.productos.filter((p) => (mostrar === 'todos' || p.bajo) && (!texto || p.nombre.toLowerCase().includes(texto)))
  const cant = (n: number, p: Inventario['productos'][number]) => (n === 0 ? <span className="text-red-700">Sin stock</span> : desglose(n, p as unknown as Producto))
  return (
    <>
      {filtros}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KPI label="Unidades en stock" valor={tot.u.toLocaleString('es-PE')} />
        <KPI label="Productos con stock" valor={`${productosConStock} de ${data.productos.length}`} />
        <KPI label="Por vencer (30 días)" valor={`${tot.v.toLocaleString('es-PE')} und`} />
        <KPI label="Vencidas en estante" valor={`${tot.x.toLocaleString('es-PE')} und`} />
      </div>
      {data.enTransito > 0 && <p className="mt-2 text-sm text-slate-600">En camino entre sedes: <b>{data.enTransito} und</b>.</p>}

      <Seccion>Por sede</Seccion>
      <Tabla
        cabeza={['Sede', 'Productos', 'Unidades', 'Se están acabando', 'Por vencer (30 d)', 'Vencidas']}
        filas={data.sedes.map((s) => [s.nombre, s.productos, s.unidades.toLocaleString('es-PE'), s.stockBajo, s.porVencer30, s.vencidas])}
      />

      <Seccion>Por producto ({lista.length})</Seccion>
      <Tabla
        cabeza={['Producto', ...(varias ? data.sedes.map((s) => s.nombre) : []), 'Total']}
        filas={lista.map((p) => [
          <span key="n">{p.nombre} <span className="text-slate-500">{p.concentracion}</span>{p.bajo && <> <Badge tono="alerta">Se acaba</Badge></>}</span>,
          ...(varias ? data.sedes.map((s) => cant(p.porSede.find((x) => x.boticaId === s.id)?.stock ?? 0, p)) : []),
          <b key="t">{cant(p.total, p)}</b>,
        ])}
      />
    </>
  )
}
