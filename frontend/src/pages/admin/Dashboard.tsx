import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowLeftRight, CalendarClock, ChevronRight, PackageX, Tag, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import BoticaSelector from '../../components/BoticaSelector'
import { Card, Cargando, ErrorMsg, KPI, Seccion } from '../../components/ui'
import { useAuth } from '../../context/Auth'
import { useDatos } from '../../hooks'
import { getDashboard } from '../../services/api'
import { INFO_MEDIO, MEDIOS } from '../../components/Medios'
import { colorSede, hora, S } from '../../utils/format'

const GRAFICO = { grid: '#d9d6d0', texto: '#5f5c57', separador: '#f3f2ee', tooltip: '#f3f2ee' }

export default function Dashboard() {
  const { boticaSel } = useAuth()
  const { data, error, cargando } = useDatos(() => getDashboard(boticaSel), [boticaSel])

  return (
    <div>
      <BoticaSelector />
      {error && <ErrorMsg msg={error} />}
      {cargando && !data && <Cargando />}
      {data && <Contenido d={data} />}
    </div>
  )
}

function Contenido({ d }: { d: NonNullable<Awaited<ReturnType<typeof getDashboard>>> }) {
  const variacion = d.ventasAyer ? ((d.ventasHoy - d.ventasAyer) / d.ventasAyer) * 100 : 0
  const maxMedio = Math.max(...Object.values(d.porMedio), 1)
  const sedes = d.cajas.map((c) => c.botica)
  const g = GRAFICO
  const { config } = useAuth()

  return (
    <>
      <Card className="degradado-marca border-0 text-white">
        <div className="text-sm text-white/80">Ventas de hoy</div>
        <div className="tabular mt-1 text-4xl font-bold">{S(d.ventasHoy)}</div>
        <div className="mt-2 flex items-center gap-1 text-sm text-white/80">
          {variacion >= 0 ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
          {variacion >= 0 ? '+' : ''}{variacion.toFixed(0)}% vs ayer a la misma hora ({S(d.ventasAyer)})
        </div>
      </Card>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <KPI label="Ventas (tickets)" valor={String(d.numVentasHoy)} />
        <KPI label="Ticket promedio" valor={S(d.ticketPromedio)} />
        {d.descuentosHoy > 0 && <KPI label="Descuentos dados hoy" valor={S(d.descuentosHoy)} sub={<span className="flex items-center gap-1"><Tag size={12} /> ver en Reportes</span>} />}
      </div>

      <Seccion>Hoy por medio de pago</Seccion>
      <Card>
        <div className="space-y-3">
          {MEDIOS.map((m) => (
            <div key={m}>
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 font-medium text-slate-700">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full text-white" style={{ background: INFO_MEDIO[m].color }}>{(() => { const I = INFO_MEDIO[m].Icono; return <I size={15} /> })()}</span>
                  {INFO_MEDIO[m].nombre}
                </span>
                <span className="tabular text-base font-bold">{S(d.porMedio[m] ?? 0)}</span>
              </div>
              <div className="mt-1.5 h-3 rounded-full bg-slate-100">
                <div className="h-3 rounded-full" style={{ width: `${((d.porMedio[m] ?? 0) / maxMedio) * 100}%`, background: INFO_MEDIO[m].color }} />
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Seccion>Alertas</Seccion>
      <div className="grid grid-cols-2 gap-3">
        <Alerta to="/stock?bajo=1" icon={<PackageX size={18} />} n={d.alertas.stockBajo} texto="productos con stock bajo" tono="amber" />
        <Alerta to="/vencimientos" icon={<CalendarClock size={18} />} n={d.alertas.porVencer30} texto="lotes vencen en 30 días" tono="red" />
        <Alerta to="/vencimientos" icon={<AlertTriangle size={18} />} n={d.alertas.vencidos} texto="lotes vencidos en estante" tono="red" />
        <Alerta to="/reportes?ver=caja" icon={<Wallet size={18} />} n={d.alertas.diferenciasSemana} texto="cierres con faltante (7 días)" tono="amber" />
        {config.sedesActivas > 1 && <>
          <Alerta to="/traslados" icon={<ArrowLeftRight size={18} />} n={d.alertas.trasladosEnTransito} texto="traslados en camino" tono="amber" />
          <Alerta to="/traslados" icon={<ArrowLeftRight size={18} />} n={d.alertas.trasladosConDiferencia} texto="traslados con faltante (7 días)" tono="red" />
        </>}
      </div>

      <Seccion>Cajas en este momento</Seccion>
      <div className="space-y-3">
        {d.cajas.map(({ botica, abierta }) => (
          <Card key={botica.id}>
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ background: colorSede(botica.id) }} />
                <div>
                  <div className="font-semibold">{botica.nombre}</div>
                  <div className="text-xs text-slate-500">
                    {abierta ? `Abierta por ${abierta.usuarioNombre} desde ${hora(abierta.caja.apertura)}` : 'Sin caja abierta'}
                  </div>
                </div>
              </div>
              {abierta && <Link to={`/caja/${abierta.caja.id}`} className="text-sm font-medium text-marca-700">Ver</Link>}
            </div>
            {abierta && (
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <Mini label="Vendido" v={S(abierta.totalVentas)} />
                <Mini label="Efectivo en caja" v={S(abierta.efectivoEsperado ?? 0)} />
                <Mini label="Digital" v={S(abierta.totalVentas - abierta.porMedio.efectivo)} />
              </div>
            )}
          </Card>
        ))}
      </div>

      <Seccion>Ventas últimos 7 días</Seccion>
      <Card className="pb-2 pl-1 pr-2">
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={d.serie} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={g.grid} />
              <XAxis dataKey="dia" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: g.texto }} />
              <YAxis tickLine={false} axisLine={false} width={44} tick={{ fontSize: 11, fill: g.texto }} tickFormatter={(v) => `${v}`} />
              <Tooltip
                cursor={{ fill: 'rgba(15,23,42,0.05)' }}
                formatter={(v: number, name: string) => [S(v), sedes.find((s) => String(s.id) === name)?.nombre ?? name]}
                contentStyle={{ borderRadius: 12, border: `1px solid ${g.grid}`, background: g.tooltip, color: '#2a2825', fontSize: 13 }}
              />
              {sedes.length > 1 && <Legend formatter={(v: string) => <span className="text-xs text-slate-600">{sedes.find((s) => String(s.id) === v)?.nombre}</span>} />}
              {sedes.map((s, i) => (
                <Bar
                  key={s.id}
                  dataKey={String(s.id)}
                  stackId="v"
                  fill={colorSede(s.id)}
                  stroke={g.separador}
                  strokeWidth={2}
                  radius={i === sedes.length - 1 ? [4, 4, 0, 0] : 0}
                  maxBarSize={34}
                  isAnimationActive={false}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Seccion>Más vendidos hoy</Seccion>
      <Card className="divide-y divide-slate-100 p-0">
        {d.top.length === 0 && <div className="p-4 text-sm text-slate-500">Aún no hay ventas hoy.</div>}
        {d.top.map((t, i) => (
          <div key={t.producto} className="flex items-center justify-between px-4 py-3 text-sm">
            <span><span className="mr-2 text-slate-400">{i + 1}.</span>{t.producto}</span>
            <span className="tabular font-semibold">{S(t.total)}</span>
          </div>
        ))}
      </Card>
    </>
  )
}

function Mini({ label, v }: { label: string; v: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-2">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className="tabular text-sm font-semibold">{v}</div>
    </div>
  )
}

function Alerta({ to, icon, n, texto, tono }: { to: string; icon: React.ReactNode; n: number; texto: string; tono: 'amber' | 'red' }) {
  const activo = n > 0
  const cls = !activo ? 'text-slate-400' : tono === 'red' ? 'text-red-700' : 'text-amber-700'
  return (
    <Link to={to}>
      <Card className="flex h-full flex-col gap-1 p-3">
        <div className="flex items-center gap-2">
          <span className={cls}>{icon}</span>
          <span className={`tabular flex-1 text-2xl font-bold ${activo ? 'text-slate-900' : 'text-slate-400'}`}>{n}</span>
          <ChevronRight size={16} className="text-slate-300" />
        </div>
        <div className="text-sm leading-snug text-slate-600">{texto}</div>
      </Card>
    </Link>
  )
}
