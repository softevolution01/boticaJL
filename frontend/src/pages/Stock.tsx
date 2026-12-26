import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FileText, Filter, Search } from 'lucide-react'
import { Filtro, Opciones, PanelFiltros } from '../components/Filtros'
import BoticaSelector from '../components/BoticaSelector'
import { Badge, BadgeVencimiento, Card, Cargando, ErrorMsg, Titulo, Vacio } from '../components/ui'
import { useAuth } from '../context/Auth'
import { useDatos } from '../hooks'
import { getBoticas, getStock } from '../services/api'
import { desglose } from '../utils/format'

export default function Stock() {
  const { boticaSel, usuario } = useAuth()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const soloBajo = params.get('bajo') === '1'
  const { data, error, cargando } = useDatos(() => getStock(boticaSel, q), [boticaSel, q])
  const lista = (data ?? []).filter((s) => !soloBajo || s.bajo)
  const boticas = useDatos(getBoticas, [])
  const nombreSede = (id: number) => boticas.data?.find((b) => b.id === id)?.nombre ?? ''

  return (
    <div>
      <Titulo>Stock</Titulo>
      <PanelFiltros>
        <BoticaSelector />
        <Filtro icono={Search} titulo="¿Qué producto busca?">
          <div className="relative">
            <Search size={18} className="absolute left-3 top-3 text-slate-400" />
            <input className="input pl-10" placeholder="Escriba el nombre, principio activo o laboratorio" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </Filtro>
        <Filtro icono={Filter} titulo="¿Qué productos mostrar?">
          <Opciones valor={soloBajo ? 'bajo' : 'todos'} cambiar={(v) => setParams(v === 'bajo' ? { bajo: '1' } : {})} opciones={[
            { valor: 'todos', texto: 'Todos' },
            { valor: 'bajo', texto: 'Solo los que se están acabando' },
          ]} />
        </Filtro>
      </PanelFiltros>
      {data && <p className="mb-2 text-sm font-medium text-slate-600">{lista.length} producto{lista.length === 1 ? '' : 's'}</p>}
      {error && <ErrorMsg msg={error} />}
      {cargando && !data && <Cargando />}
      {data && lista.length === 0 && <Vacio>No se encontraron productos.</Vacio>}
      <div className="space-y-2">
        {lista.map((s) => (
          <Link key={s.producto.id} to={`/stock/${s.producto.id}`} className="block">
            <Card className="p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold">
                    {s.producto.nombre} <span className="font-normal text-slate-500">{s.producto.concentracion}</span>
                  </div>
                  <div className="truncate text-xs text-slate-500">{s.producto.dci} · {s.producto.laboratorio}</div>
                </div>
                <div className="text-right">
                  <div className={`tabular font-bold ${s.bajo ? 'text-amber-700' : 'text-slate-900'}`}>{s.stock} und</div>
                  <div className="text-[11px] text-slate-500">{desglose(s.stock, s.producto)}</div>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {s.bajo && <Badge tono="alerta">Stock bajo</Badge>}
                {s.producto.requiereReceta && <Badge tono="info"><FileText size={12} /> Receta</Badge>}
                {s.proximoVencimiento && <BadgeVencimiento fecha={s.proximoVencimiento} />}
                {usuario?.rol === 'admin' && s.porBotica.length > 1 && (
                  <span className="ml-auto text-xs text-slate-500">
                    {s.porBotica.map((b) => `${nombreSede(b.boticaId)}: ${b.stock}`).join(' · ')}
                  </span>
                )}
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}
