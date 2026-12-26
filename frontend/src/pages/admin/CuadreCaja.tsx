import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Filter } from 'lucide-react'
import BoticaSelector from '../../components/BoticaSelector'
import { Filtro, Opciones, PanelFiltros } from '../../components/Filtros'
import RangoFechas, { ultimosDias, type Rango } from '../../components/RangoFechas'
import { BadgeDiferencia, Card, Cargando, ErrorMsg, Titulo, Vacio } from '../../components/ui'
import { useAuth } from '../../context/Auth'
import { useDatos } from '../../hooks'
import { getCierres } from '../../services/api'
import type { ResumenCaja } from '../../types'
import { colorSede, fecha, hora, S } from '../../utils/format'

export default function CuadreCaja() {
  const { boticaSel } = useAuth()
  const [rango, setRango] = useState<Rango>(ultimosDias(7))
  const [mostrar, setMostrar] = useState<'todas' | 'cerradas' | 'faltante'>('cerradas')
  const { data: todas, error, cargando } = useDatos(() => getCierres(boticaSel, rango), [boticaSel, rango.desde, rango.hasta])
  const data = todas?.filter((r) => mostrar === 'todas' || (mostrar === 'cerradas' ? r.caja.estado === 'cerrada' : (r.diferencia ?? 0) < 0))

  const grupos = new Map<string, ResumenCaja[]>()
  for (const r of data ?? []) {
    const k = r.caja.apertura.slice(0, 10)
    grupos.set(k, [...(grupos.get(k) ?? []), r])
  }
  const faltante = (data ?? []).filter((r) => (r.diferencia ?? 0) < 0).reduce((s, r) => s + (r.diferencia ?? 0), 0)

  return (
    <div>
      <Titulo>Cuadre de caja</Titulo>
      <PanelFiltros>
        <BoticaSelector />
        <RangoFechas valor={rango} cambiar={setRango} />
        <Filtro icono={Filter} titulo="¿Qué cajas quiere ver?">
          <Opciones valor={mostrar} cambiar={setMostrar} opciones={[
            { valor: 'cerradas', texto: 'Solo las cerradas' },
            { valor: 'faltante', texto: 'Solo las que tuvieron faltante' },
            { valor: 'todas', texto: 'Todas (también las abiertas)' },
          ]} />
        </Filtro>
      </PanelFiltros>
      {error && <ErrorMsg msg={error} />}
      {cargando && !data && <Cargando />}
      {data && (
        <Card className="mb-4 flex items-center justify-between bg-red-50/60">
          <div>
            <div className="text-xs text-slate-600">Faltantes en estas fechas</div>
            <div className="tabular text-lg font-bold text-red-700">{S(faltante)}</div>
          </div>
          <div className="text-right text-xs text-slate-600">
            {data.filter((r) => (r.diferencia ?? 0) < 0).length} de {data.filter((r) => r.diferencia !== null).length}
            <br />cierres con faltante
          </div>
        </Card>
      )}
      {data && data.length === 0 && <Vacio>No hay cajas con esos filtros. Pruebe con otras fechas.</Vacio>}
      <div className="space-y-5">
        {[...grupos.entries()].map(([dia, cajas]) => (
          <div key={dia}>
            <div className="mb-2 flex items-baseline justify-between px-1">
              <span className="text-sm font-semibold capitalize text-slate-700">{fecha(dia + 'T12:00:00')}</span>
              <span className="tabular text-sm text-slate-500">{S(cajas.reduce((s, c) => s + c.totalVentas, 0))}</span>
            </div>
            <div className="space-y-2">
              {cajas.map((r) => (
                <Link key={r.caja.id} to={`/caja/${r.caja.id}`}>
                  <Card className="mb-2 flex items-center gap-3 p-3">
                    <span className="h-10 w-1.5 rounded-full" style={{ background: colorSede(r.caja.boticaId) }} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold">{r.boticaNombre}</span>
                        <span className="tabular font-semibold">{S(r.totalVentas)}</span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm text-slate-500">
                        <span>{r.usuarioNombre} · {hora(r.caja.apertura)}–{r.caja.cierre ? hora(r.caja.cierre) : 'ahora'}</span>
                        <BadgeDiferencia d={r.diferencia} />
                      </div>
                    </div>
                    <ChevronRight size={18} className="text-slate-300" />
                  </Card>
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
