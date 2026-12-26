import { useState, type FormEvent } from 'react'
import { Filter, Pencil, Plus, Search, X } from 'lucide-react'
import { Filtro, Opciones, PanelFiltros } from '../../components/Filtros'
import { Badge, Card, Cargando, ErrorMsg, Titulo, Vacio } from '../../components/ui'
import { useDatos } from '../../hooks'
import { crearProducto, editarProducto, getProductos, type DatosProducto } from '../../services/api'
import type { Producto } from '../../types'
import { S } from '../../utils/format'

/** Catálogo y precios. Solo la administradora. Todo cambio de precio queda en auditoría. */
export default function Productos() {
  const [q, setQ] = useState('')
  const [inactivos, setInactivos] = useState(false)
  const [version, setVersion] = useState(0)
  const { data, error, cargando } = useDatos(() => getProductos(q, inactivos), [q, inactivos, version])
  const [editar, setEditar] = useState<Producto | 'nuevo' | null>(null)

  return (
    <div>
      <Titulo extra={<button className="btn-primario py-2 text-sm" onClick={() => setEditar('nuevo')}><Plus size={16} /> Nuevo producto</button>}>
        Productos y precios
      </Titulo>
      <PanelFiltros>
        <Filtro icono={Search} titulo="¿Qué producto busca?">
          <div className="relative">
            <Search size={18} className="absolute left-3 top-3 text-slate-400" />
            <input className="input pl-10" placeholder="Escriba el nombre, principio activo o laboratorio" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </Filtro>
        <Filtro icono={Filter} titulo="¿Qué productos mostrar?">
          <Opciones valor={inactivos ? 'todos' : 'activos'} cambiar={(v) => setInactivos(v === 'todos')} opciones={[
            { valor: 'activos', texto: 'Solo los que se venden' },
            { valor: 'todos', texto: 'También los desactivados' },
          ]} />
        </Filtro>
      </PanelFiltros>
      {error && <ErrorMsg msg={error} />}
      {cargando && !data && <Cargando />}
      {data?.length === 0 && <Vacio>No se encontraron productos.</Vacio>}
      <div className="space-y-2">
        {data?.map((p) => {
          const fracc = p.unidadesPorBlister * p.blistersPorCaja > 1
          const margen = p.costoUnidad ? ((p.precioUnidad - p.costoUnidad) / p.precioUnidad) * 100 : null
          return (
            <Card key={p.id} className={`flex items-center justify-between gap-3 p-3 ${p.activo ? '' : 'opacity-60'}`}>
              <div className="min-w-0">
                <div className="font-semibold">{p.nombre} <span className="font-normal text-slate-500">{p.concentracion}</span> {!p.activo && <Badge>Desactivado</Badge>}</div>
                <div className="truncate text-xs text-slate-500">{p.dci} · {p.laboratorio} · {p.forma}{fracc ? ` · caja x${p.blistersPorCaja} x${p.unidadesPorBlister}` : ''}</div>
                <div className="tabular mt-1 flex flex-wrap gap-x-3 text-sm">
                  <span>Und {S(p.precioUnidad)}</span>
                  {fracc && p.precioBlister != null && <span>Blíster {S(p.precioBlister)}</span>}
                  {fracc && p.precioCaja != null && <span>Caja {S(p.precioCaja)}</span>}
                  {p.costoUnidad != null && <span className="text-slate-500">Costo {S(p.costoUnidad)}{margen !== null && ` · margen ${margen.toFixed(0)}%`}</span>}
                </div>
              </div>
              <button className="btn-secundario shrink-0 py-2" onClick={() => setEditar(p)}><Pencil size={16} /> Editar</button>
            </Card>
          )
        })}
      </div>
      {editar && <FormProducto p={editar === 'nuevo' ? null : editar} cerrar={() => setEditar(null)} listo={() => { setEditar(null); setVersion((v) => v + 1) }} />}
    </div>
  )
}

const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))

function FormProducto({ p, cerrar, listo }: { p: Producto | null; cerrar: () => void; listo: () => void }) {
  const [f, setF] = useState({
    nombre: p?.nombre ?? '', dci: p?.dci ?? '', concentracion: p?.concentracion ?? '', forma: p?.forma ?? 'Tableta', laboratorio: p?.laboratorio ?? '',
    registroSanitario: p?.registroSanitario ?? '', requiereReceta: p?.requiereReceta ?? false, afectacion: p?.afectacion ?? 'gravado',
    unidadesPorBlister: String(p?.unidadesPorBlister ?? 1), blistersPorCaja: String(p?.blistersPorCaja ?? 1),
    precioUnidad: String(p?.precioUnidad ?? ''), precioBlister: p?.precioBlister != null ? String(p.precioBlister) : '', precioCaja: p?.precioCaja != null ? String(p.precioCaja) : '',
    costoUnidad: p?.costoUnidad != null ? String(p.costoUnidad) : '', stockMinimo: String(p?.stockMinimo ?? 0), activo: p?.activo ?? true,
  })
  const [error, setError] = useState('')
  const set = (k: keyof typeof f, v: string | boolean) => setF({ ...f, [k]: v })
  const fracc = Number(f.unidadesPorBlister) * Number(f.blistersPorCaja) > 1

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError('')
    const datos: DatosProducto = {
      nombre: f.nombre, dci: f.dci, concentracion: f.concentracion, forma: f.forma, laboratorio: f.laboratorio, registroSanitario: f.registroSanitario,
      requiereReceta: f.requiereReceta, afectacion: f.afectacion as DatosProducto['afectacion'],
      unidadesPorBlister: Number(f.unidadesPorBlister) || 1, blistersPorCaja: Number(f.blistersPorCaja) || 1,
      precioUnidad: num(f.precioUnidad) ?? 0, precioBlister: fracc ? num(f.precioBlister) : null, precioCaja: fracc ? num(f.precioCaja) : null,
      costoUnidad: num(f.costoUnidad), stockMinimo: Number(f.stockMinimo) || 0, activo: f.activo,
    }
    try { await (p ? editarProducto(p.id, datos) : crearProducto(datos)); listo() } catch (err) { setError((err as Error).message) }
  }

  const campo = (k: keyof typeof f, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      <input className="input" value={f[k] as string} onChange={(e) => set(k, e.target.value)} {...props} />
    </label>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={cerrar}>
      <form onSubmit={enviar} onClick={(e) => e.stopPropagation()} className="max-h-[94vh] w-full max-w-2xl space-y-3 overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{p ? 'Editar producto' : 'Nuevo producto'}</h2>
          <button type="button" onClick={cerrar} aria-label="Cerrar"><X /></button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {campo('nombre', 'Nombre comercial', { required: true })}
          {campo('dci', 'Principio activo')}
          {campo('concentracion', 'Concentración (ej. 500 mg)')}
          {campo('forma', 'Forma (tableta, jarabe…)')}
          {campo('laboratorio', 'Laboratorio')}
          {campo('registroSanitario', 'Registro sanitario')}
          {campo('unidadesPorBlister', 'Unidades por blíster', { inputMode: 'numeric' })}
          {campo('blistersPorCaja', 'Blísters por caja', { inputMode: 'numeric' })}
          {campo('precioUnidad', 'Precio por unidad S/', { inputMode: 'decimal', required: true })}
          {fracc && campo('precioBlister', 'Precio por blíster S/ (opcional)', { inputMode: 'decimal' })}
          {fracc && campo('precioCaja', 'Precio por caja S/ (opcional)', { inputMode: 'decimal' })}
          {campo('costoUnidad', 'Costo por unidad S/', { inputMode: 'decimal' })}
          {campo('stockMinimo', 'Stock mínimo (unidades)', { inputMode: 'numeric' })}
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">IGV</span>
            <select className="input" value={f.afectacion} onChange={(e) => set('afectacion', e.target.value)}>
              <option value="gravado">Gravado (18 %)</option>
              <option value="exonerado">Exonerado</option>
              <option value="inafecto">Inafecto</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={f.requiereReceta} onChange={(e) => set('requiereReceta', e.target.checked)} /> Requiere receta</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={f.activo} onChange={(e) => set('activo', e.target.checked)} /> Activo (se puede vender)</label>
        </div>
        {error && <ErrorMsg msg={error} />}
        <button className="btn-primario w-full">Guardar</button>
      </form>
    </div>
  )
}


