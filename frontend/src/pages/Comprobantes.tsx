import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, FileText, RefreshCw, Send, XCircle } from 'lucide-react'
import { Badge, Card, Cargando, ErrorMsg, Titulo, Vacio } from '../components/ui'
import { useAuth } from '../context/Auth'
import { useDatos } from '../hooks'
import {
  emitirComprobante, enviarComprobante, getAtencion, getComprobantes, getPendientes,
  type ClienteComprobante, type Comprobante, type EstadoComprobante, type TipoComprobante, type VentaPendiente,
} from '../services/facturacion'
import { fechaHora, NOMBRE_MEDIO, S } from '../utils/format'

const ESTADO: Record<EstadoComprobante, { texto: string; tono: 'ok' | 'alerta' | 'peligro' | 'neutro' | 'info'; icon: typeof Clock }> = {
  PENDING: { texto: 'Sin enviar', tono: 'info', icon: Clock },
  ACCEPTED: { texto: 'Aceptado', tono: 'ok', icon: CheckCircle2 },
  OBSERVED: { texto: 'Aceptado con observación', tono: 'alerta', icon: AlertTriangle },
  REJECTED: { texto: 'Rechazado', tono: 'peligro', icon: XCircle },
  FAILED: { texto: 'Falló el envío', tono: 'alerta', icon: AlertTriangle },
  VOIDED: { texto: 'Anulado', tono: 'neutro', icon: XCircle },
}

export default function Comprobantes() {
  const { usuario } = useAuth()
  const soloVer = usuario?.rol !== 'vendedora' // la administradora revisa; emiten las vendedoras
  const [tab, setTab] = useState<'emitir' | 'emitidos'>('emitir')
  const pend = useDatos(getPendientes, [])
  const emit = useDatos(getComprobantes, [])
  const atencion = useDatos(getAtencion, [])
  const [sel, setSel] = useState<Set<number>>(new Set())
  const [dialogo, setDialogo] = useState<VentaPendiente | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [trabajando, setTrabajando] = useState(false)
  const [avisoVisto, setAvisoVisto] = useState(false)

  const recargar = () => { pend.recargar(); emit.recargar(); atencion.recargar() }

  /** Boleta a "clientes varios" para las ventas elegidas (las que superen S/ 700 piden DNI y quedan para hacerlas con datos). */
  async function emitirSeleccion() {
    setTrabajando(true)
    const sinHacer: string[] = []
    let ok = 0
    for (const id of sel) {
      const v = pend.data?.find((x) => x.venta.id === id)
      try {
        await emitirComprobante({ ventaId: id, tipo: 'BOLETA', cliente: { tipoDoc: 'SIN_DOCUMENTO', numeroDoc: '-', nombre: '' }, enviar: true })
        ok++
      } catch (e) { sinHacer.push(`${v?.venta.numero ?? id}: ${(e as Error).message}`) }
    }
    setSel(new Set())
    setTrabajando(false)
    setAviso(`${ok} comprobante${ok === 1 ? '' : 's'} emitido${ok === 1 ? '' : 's'}.${sinHacer.length ? ` No se pudieron emitir:\n${sinHacer.join('\n')}` : ''}`)
    recargar()
  }

  async function reintentar(d: Comprobante) {
    setTrabajando(true)
    try { await enviarComprobante(d.id) } catch (e) { setAviso((e as Error).message) }
    setTrabajando(false)
    recargar()
  }

  const toggle = (id: number) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const pendientes = pend.data ?? []

  return (
    <div>
      <Titulo>Comprobantes SUNAT</Titulo>
      <p className="-mt-2 mb-3 text-sm text-slate-600">Elija qué ventas desea emitir como boleta o factura electrónica.</p>

      <div className="mb-4 flex gap-2">
        <button className={tab === 'emitir' ? 'btn-primario' : 'btn-secundario'} onClick={() => setTab('emitir')}>Por emitir ({pendientes.length})</button>
        <button className={tab === 'emitidos' ? 'btn-primario' : 'btn-secundario'} onClick={() => setTab('emitidos')}>Emitidos</button>
      </div>

      {tab === 'emitir' && (
        <>
          {pend.cargando && <Cargando />}
          {pend.error && <ErrorMsg msg={pend.error} />}
          {!pend.cargando && !pendientes.length && <Vacio>Todas las ventas ya tienen comprobante.</Vacio>}
          {pendientes.length > 0 && (
            <>
              {soloVer && <p className="mb-3 text-sm text-slate-600">Ventas sin boleta ni factura. Las emiten las vendedoras desde su sede.</p>}
              {!soloVer && <div className="mb-3 flex flex-wrap items-center gap-2">
                <button className="btn-secundario" onClick={() => setSel(sel.size === pendientes.length ? new Set() : new Set(pendientes.map((p) => p.venta.id)))}>
                  {sel.size === pendientes.length ? 'Quitar selección' : 'Seleccionar todas'}
                </button>
                <button className="btn-primario" disabled={!sel.size || trabajando} onClick={emitirSeleccion}>
                  <Send size={16} /> Emitir boleta a {sel.size || '…'} seleccionada{sel.size === 1 ? '' : 's'}
                </button>
              </div>}
              <div className="space-y-2">
                {pendientes.map((p) => (
                  <Card key={p.venta.id} className="flex items-center gap-3 p-3">
                    {!soloVer && <input type="checkbox" className="h-5 w-5 accent-marca-700" checked={sel.has(p.venta.id)} onChange={() => toggle(p.venta.id)} aria-label={`Elegir ${p.venta.numero}`} />}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{p.venta.numero}</span>
                        <span className="text-xs text-slate-500">{fechaHora(p.venta.fecha)} · {p.boticaNombre} · {NOMBRE_MEDIO[p.venta.medioPago] ?? p.venta.medioPago}</span>
                        {p.rechazado && <Badge tono="peligro">Rechazado antes: corregir</Badge>}
                      </div>
                      <div className="truncate text-xs text-slate-500">{p.lineas.map((l) => l.descripcion).join(', ')}</div>
                    </div>
                    <div className="text-right">
                      <div className="tabular font-bold">{S(p.venta.total)}</div>
                      {!soloVer && <button className="text-sm font-medium text-marca-700 underline" onClick={() => setDialogo(p)}>Con datos del cliente</button>}
                    </div>
                  </Card>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {tab === 'emitidos' && (
        <>
          {emit.cargando && <Cargando />}
          {emit.error && <ErrorMsg msg={emit.error} />}
          {!emit.cargando && !emit.data?.length && <Vacio>Aún no se emitió ningún comprobante.</Vacio>}
          <div className="space-y-2">
            {emit.data?.map((d) => {
              const e = ESTADO[d.estado]
              const Icono = e.icon
              return (
                <Card key={d.id} className="p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileText size={18} className="text-slate-400" />
                      <span className="font-semibold">{d.numero}</span>
                      <span className="text-xs text-slate-500">{d.tipo === 'BOLETA' ? 'Boleta' : 'Factura'} · {d.ventaNumero}</span>
                    </div>
                    <Badge tono={e.tono}><Icono size={12} /> {e.texto}</Badge>
                  </div>
                  <div className="mt-1 text-sm text-slate-600">{d.cliente.nombre} {d.cliente.numeroDoc !== '-' && `· ${d.cliente.numeroDoc}`}</div>
                  <div className="tabular mt-1 flex flex-wrap gap-x-4 text-xs text-slate-500">
                    <span>Total {S(d.total)}</span>
                    {d.gravado > 0 && <span>Gravado {S(d.gravado)}</span>}
                    {d.exonerado > 0 && <span>Exonerado {S(d.exonerado)}</span>}
                    {d.inafecto > 0 && <span>Inafecto {S(d.inafecto)}</span>}
                    <span>IGV {S(d.igv)}</span>
                  </div>
                  {d.sunatDescripcion && (d.estado === 'REJECTED' || d.estado === 'FAILED') && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-700">{d.sunatDescripcion}</p>}
                  {!soloVer && (d.estado === 'FAILED' || d.estado === 'PENDING') && (
                    <button className="btn-secundario mt-2" disabled={trabajando} onClick={() => reintentar(d)}><RefreshCw size={16} /> {d.estado === 'PENDING' ? 'Enviar a SUNAT' : 'Reintentar envío'}</button>
                  )}
                  {!soloVer && d.estado === 'REJECTED' && (
                    <button className="btn-secundario mt-2" onClick={() => { setTab('emitir'); const v = pendientes.find((p) => p.venta.id === d.ventaId); if (v) setDialogo(v) }}>Corregir y emitir uno nuevo</button>
                  )}
                </Card>
              )
            })}
          </div>
        </>
      )}


      {/* Aviso al entrar: hay comprobantes que requieren acción (rechazados o con fallo de envío) */}
      {!avisoVisto && (atencion.data?.length ?? 0) > 0 && (
        <Modal onClose={() => setAvisoVisto(true)}>
          <div className="flex items-center gap-2 text-amber-700"><AlertTriangle size={22} /><h2 className="text-lg font-bold">Comprobantes que necesitan atención</h2></div>
          <ul className="mt-3 space-y-2 text-sm">
            {atencion.data!.map((d) => (
              <li key={d.id} className="rounded-xl bg-slate-50 p-2">
                <div className="font-semibold">{d.numero} · {d.ventaNumero} · {S(d.total)}</div>
                <div className="text-slate-600">
                  {d.estado === 'REJECTED' ? 'SUNAT lo rechazó: corrija los datos y emita uno nuevo. ' : 'No se pudo enviar: reintente. '}
                  {d.sunatDescripcion}
                </div>
              </li>
            ))}
          </ul>
          <button className="btn-primario mt-4 w-full" onClick={() => { setAvisoVisto(true); setTab('emitidos') }}>Ver comprobantes</button>
        </Modal>
      )}

      {aviso && (
        <Modal onClose={() => setAviso(null)}>
          <p className="whitespace-pre-line text-sm">{aviso}</p>
          <button className="btn-primario mt-4 w-full" onClick={() => setAviso(null)}>Entendido</button>
        </Modal>
      )}

      {dialogo && <DialogoCliente venta={dialogo} cerrar={() => setDialogo(null)} hecho={() => { setDialogo(null); recargar() }} />}
    </div>
  )
}

function Modal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl">{children}</div>
    </div>
  )
}

function DialogoCliente({ venta, cerrar, hecho }: { venta: VentaPendiente; cerrar: () => void; hecho: () => void }) {
  const [tipo, setTipo] = useState<TipoComprobante>('BOLETA')
  const [doc, setDoc] = useState('')
  const [nombre, setNombre] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function emitir() {
    setError(null)
    setEnviando(true)
    const cliente: ClienteComprobante = tipo === 'FACTURA'
      ? { tipoDoc: 'RUC', numeroDoc: doc.trim(), nombre }
      : doc.trim() ? { tipoDoc: 'DNI', numeroDoc: doc.trim(), nombre } : { tipoDoc: 'SIN_DOCUMENTO', numeroDoc: '-', nombre }
    try {
      await emitirComprobante({ ventaId: venta.venta.id, tipo, cliente, enviar: true })
      hecho()
    } catch (e) { setError((e as Error).message) } finally { setEnviando(false) }
  }

  return (
    <Modal onClose={cerrar}>
      <h2 className="text-lg font-bold">Comprobante de {venta.venta.numero}</h2>
      <p className="text-sm text-slate-500">Total {S(venta.venta.total)}</p>
      {venta.rechazado && <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-800">Antes SUNAT lo rechazó: {venta.rechazado.sunatDescripcion}</p>}
      <div className="mt-3 flex gap-2">
        <button className={tipo === 'BOLETA' ? 'btn-primario' : 'btn-secundario'} onClick={() => setTipo('BOLETA')}>Boleta</button>
        <button className={tipo === 'FACTURA' ? 'btn-primario' : 'btn-secundario'} onClick={() => setTipo('FACTURA')}>Factura</button>
      </div>
      <label className="mt-3 block text-sm font-medium text-slate-700">{tipo === 'FACTURA' ? 'RUC del cliente' : 'DNI del cliente (opcional hasta S/ 700)'}</label>
      <input className="input" inputMode="numeric" value={doc} onChange={(e) => setDoc(e.target.value.replace(/\D/g, ''))} maxLength={tipo === 'FACTURA' ? 11 : 8} />
      <label className="mt-3 block text-sm font-medium text-slate-700">{tipo === 'FACTURA' ? 'Razón social' : 'Nombre del cliente'}</label>
      <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} />
      {error && <div className="mt-3"><ErrorMsg msg={error} /></div>}
      <div className="mt-4 flex gap-2">
        <button className="btn-secundario flex-1" onClick={cerrar}>Cancelar</button>
        <button className="btn-primario flex-1" disabled={enviando} onClick={emitir}>{enviando ? 'Enviando…' : 'Emitir y enviar'}</button>
      </div>
    </Modal>
  )
}
