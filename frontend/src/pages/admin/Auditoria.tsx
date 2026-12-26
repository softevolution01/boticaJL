import { useState } from 'react'
import { ChevronDown, ChevronUp, UserRound } from 'lucide-react'
import { Filtro, Opciones, PanelFiltros } from '../../components/Filtros'
import RangoFechas, { type Rango } from '../../components/RangoFechas'
import { Badge, Card, Cargando, ErrorMsg, Titulo, Vacio } from '../../components/ui'
import { useDatos } from '../../hooks'
import { getAuditoria, getUsuarios, type RegistroAuditoria } from '../../services/api'
import { fechaHora, hoyStr } from '../../utils/format'

const hace = (d: number) => { const x = new Date(hoyStr() + 'T12:00:00'); x.setDate(x.getDate() - d); return x.toISOString().slice(0, 10) }

export default function Auditoria() {
  const [rango, setRango] = useState<Rango>({ desde: hace(6), hasta: hoyStr() })
  const [usuario, setUsuario] = useState('')
  const [pagina, setPagina] = useState(1)
  const usuarios = useDatos(getUsuarios, [])
  const { data, error, cargando } = useDatos(
    () => getAuditoria({ ...rango, usuario: usuario ? Number(usuario) : undefined, pagina }),
    [rango.desde, rango.hasta, usuario, pagina],
  )
  const cambiar = (fn: () => void) => { fn(); setPagina(1) }

  return (
    <div>
      <Titulo>Auditoría</Titulo>
      <p className="-mt-2 mb-4 text-slate-600">Todo lo que se hace en el sistema queda registrado: quién, qué, cuándo y desde qué conexión. Nadie puede borrarlo.</p>
      <PanelFiltros>
        <RangoFechas valor={rango} cambiar={(r) => cambiar(() => setRango(r))} />
        <Filtro icono={UserRound} titulo="¿De qué persona?">
          <Opciones valor={usuario} cambiar={(v) => cambiar(() => setUsuario(v))} opciones={[
            { valor: '', texto: 'Todas' },
            ...(usuarios.data ?? []).map((u) => ({ valor: String(u.id), texto: u.nombre })),
          ]} />
        </Filtro>
      </PanelFiltros>
      {error && <ErrorMsg msg={error} />}
      {cargando && !data && <Cargando />}
      {data?.registros.length === 0 && <Vacio>No hay registros con esos filtros.</Vacio>}
      <div className="space-y-2">
        {data?.registros.map((r) => <Fila key={r.id} r={r} />)}
      </div>
      {data && (pagina > 1 || data.hayMas) && (
        <div className="mt-4 flex justify-center gap-2">
          <button className="btn-secundario" disabled={pagina === 1} onClick={() => setPagina(pagina - 1)}>Anteriores</button>
          <button className="btn-secundario" disabled={!data.hayMas} onClick={() => setPagina(pagina + 1)}>Siguientes</button>
        </div>
      )}
    </div>
  )
}

/** Muestra el detalle en palabras: clave → valor */
function Detalle({ d }: { d: unknown }) {
  if (d === null || d === undefined) return null
  if (typeof d !== 'object') return <span>{String(d)}</span>
  if (Array.isArray(d)) return <ul className="ml-4 list-disc">{d.map((x, i) => <li key={i}><Detalle d={x} /></li>)}</ul>
  return (
    <div className="space-y-0.5">
      {Object.entries(d as Record<string, unknown>).map(([k, v]) => (
        <div key={k}><span className="font-medium text-slate-700">{k}:</span> {typeof v === 'object' && v !== null ? <div className="ml-3"><Detalle d={v} /></div> : String(v)}</div>
      ))}
    </div>
  )
}

function Fila({ r }: { r: RegistroAuditoria }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <Card className={`p-3 ${r.sensible ? 'border-amber-300' : ''}`}>
      <button className="flex w-full items-start justify-between gap-2 text-left" onClick={() => setAbierto(!abierto)}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 font-semibold">
            {r.accionTexto} {r.sensible && <Badge tono="alerta">Revisar</Badge>}
          </div>
          <div className="text-xs text-slate-500">{fechaHora(r.fecha)} · {r.usuario}{r.botica ? ` · ${r.botica}` : ''}{r.ip ? ` · IP ${r.ip}` : ''}</div>
        </div>
        {r.detalle && (abierto ? <ChevronUp size={18} className="text-slate-400" /> : <ChevronDown size={18} className="text-slate-400" />)}
      </button>
      {abierto && r.detalle && <div className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600"><Detalle d={r.detalle} /></div>}
    </Card>
  )
}
