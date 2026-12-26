import { useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { KeyRound, Plus, Store, X } from 'lucide-react'
import { Badge, Card, Cargando, ErrorMsg, Modal, Seccion, Titulo } from '../../components/ui'
import { useAuth } from '../../context/Auth'
import { useDatos } from '../../hooks'
import {
  crearBotica, crearUsuario, editarBotica, editarUsuario, getBoticas, getLicencia, getUsuarios, resetClave, setLicencia, type Licencia,
} from '../../services/api'
import type { Botica } from '../../types'
import { colorSede } from '../../utils/format'

/**
 * Solo soporte (SOFTEVOLUTION): licencia (límites), sedes y usuarios (crear, activar, restablecer clave).
 * Soporte puede crear vendedoras (dentro de la licencia) y administradoras, y editar nombre/dirección de cada sede.
 */
export default function Usuarios() {
  const { usuario } = useAuth()
  const esSoporte = usuario?.rol === 'soporte'
  const [version, setVersion] = useState(0)
  const recargar = () => setVersion((v) => v + 1)
  const lic = useDatos(getLicencia, [version])
  const boticas = useDatos(getBoticas, [version])
  const usuarios = useDatos(getUsuarios, [version])
  const [nuevo, setNuevo] = useState(false)
  const [err, setErr] = useState('')

  async function hacer(fn: () => Promise<unknown>) {
    setErr('')
    try { await fn(); recargar() } catch (e) { setErr((e as Error).message) }
  }

  if (!lic.data || !boticas.data || !usuarios.data) return lic.error ? <ErrorMsg msg={lic.error} /> : <Cargando />
  const L = lic.data
  const lleno = L.empleadosActivos >= L.maxEmpleados

  return (
    <div className="mx-auto max-w-3xl">
      <Titulo extra={esSoporte && <button className="btn-primario py-2 text-sm" onClick={() => setNuevo(true)}><Plus size={16} /> Nuevo usuario</button>}>
        Licencia y usuarios del cliente
      </Titulo>

      {esSoporte && <EditorLicencia L={L} listo={recargar} />}
      {err && <div className="mb-3"><ErrorMsg msg={err} /></div>}

      {esSoporte && usuarios.data.filter((u) => u.rol === 'admin').map((u) => (
        <Card key={u.id} className="mb-3 flex items-center justify-between">
          <div><div className="font-semibold">{u.nombre} <Badge tono="info">Administradora</Badge></div><div className="text-sm text-slate-500">Usuario: {u.usuario}</div></div>
          <BotonClave id={u.id} nombre={u.nombre} hacer={hacer} />
        </Card>
      ))}

      {boticas.data.map((b) => {
        const delaSede = usuarios.data!.filter((u) => u.rol === 'vendedora' && u.boticaId === b.id)
        return (
          <div key={b.id}>
            <Seccion>
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: colorSede(b.id) }} /><Store size={16} /> {b.nombre} · {b.direccion}
                {b.activa === false && <span className="normal-case"><Badge>Desactivada</Badge></span>}
                {esSoporte && <EditarSede b={b} hacer={hacer} />}
              </span>
            </Seccion>
            <Card className="divide-y divide-slate-100 p-0">
              {delaSede.length === 0 && <div className="p-4 text-sm text-slate-500">Sin vendedoras registradas.</div>}
              {delaSede.map((u) => (
                <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold ${u.activo ? 'bg-marca-100 text-marca-800' : 'bg-slate-100 text-slate-400'}`}>
                      {u.nombre.split(' ').map((x) => x[0]).join('').slice(0, 2)}
                    </div>
                    <div>
                      <div className={`font-medium ${u.activo ? '' : 'text-slate-400'}`}>{u.nombre}</div>
                      <div className="text-sm text-slate-500">Usuario: {u.usuario}</div>
                    </div>
                  </div>
                  {esSoporte ? (
                    <div className="flex items-center gap-2">
                      <BotonClave id={u.id} nombre={u.nombre} hacer={hacer} />
                      <select className="input w-auto py-1 text-sm" value={u.boticaId ?? ''} onChange={(e) => hacer(() => editarUsuario(u.id, { boticaId: Number(e.target.value) }))}>
                        {boticas.data!.filter((x) => x.activa !== false || x.id === u.boticaId).map((x) => <option key={x.id} value={x.id} disabled={x.activa === false}>{x.nombre}{x.activa === false ? ' (desactivada)' : ''}</option>)}
                      </select>
                      <label className="flex cursor-pointer items-center gap-2">
                        {u.activo ? <Badge tono="ok">Activa</Badge> : <Badge>Inactiva</Badge>}
                        <input type="checkbox" className="h-5 w-5 accent-marca-700" checked={u.activo} onChange={(e) => hacer(() => editarUsuario(u.id, { activo: e.target.checked }))} />
                      </label>
                    </div>
                  ) : u.activo ? <Badge tono="ok">Con acceso</Badge> : <Badge>Sin acceso</Badge>}
                </div>
              ))}
            </Card>
          </div>
        )
      })}
      {esSoporte && <NuevaSede L={L} hacer={hacer} />}
      {nuevo && <NuevoUsuario lleno={lleno} L={L} boticas={boticas.data.filter((b) => b.activa !== false)} cerrar={() => setNuevo(false)} listo={() => { setNuevo(false); recargar() }} />}
    </div>
  )
}

/** Vista de soporte: límites de la licencia */
function EditorLicencia({ L, listo }: { L: Licencia; listo: () => void }) {
  const [sedes, setSedes] = useState(String(L.maxSedes))
  const [emp, setEmp] = useState(String(L.maxEmpleados))
  const [err, setErr] = useState('')
  const [ok, setOk] = useState(false)
  async function guardar() {
    setErr(''); setOk(false)
    try { await setLicencia(Number(sedes), Number(emp)); setOk(true); listo() } catch (e) { setErr((e as Error).message) }
  }
  return (
    <Card className="mb-3 border-amber-200 bg-amber-50/40">
      <div className="mb-3 text-sm font-semibold uppercase tracking-wide text-amber-800">Panel de soporte · no visible para el cliente</div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block"><span className="mb-1 block text-sm font-medium">Máx. sedes</span><input className="input" inputMode="numeric" value={sedes} onChange={(e) => setSedes(e.target.value.replace(/\D/g, ''))} /></label>
        <label className="block"><span className="mb-1 block text-sm font-medium">Máx. vendedoras</span><input className="input" inputMode="numeric" value={emp} onChange={(e) => setEmp(e.target.value.replace(/\D/g, ''))} /></label>
        <div className="flex items-end"><button className="btn-primario w-full" onClick={guardar}>Guardar licencia</button></div>
      </div>
      <div className="mt-2 text-sm text-slate-600">En uso: {L.sedesActivas} sede(s) · {L.empleadosActivos} vendedora(s) activas</div>
      {err && <div className="mt-2"><ErrorMsg msg={err} /></div>}
      {ok && <div className="mt-2 text-sm font-medium text-emerald-700">Licencia actualizada.</div>}
    </Card>
  )
}

function BotonClave({ id, nombre, hacer }: { id: number; nombre: string; hacer: (fn: () => Promise<unknown>) => void }) {
  const [abierto, setAbierto] = useState(false)
  const [clave, setClave] = useState('')
  return (
    <>
      <button className="btn-secundario py-1 text-sm" onClick={() => { setClave(''); setAbierto(true) }}><KeyRound size={14} /> Clave</button>
      {abierto && (
        <Modal titulo={`Nueva contraseña para ${nombre}`} cerrar={() => setAbierto(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); hacer(() => resetClave(id, clave)); setAbierto(false) }}>
            <p className="text-sm text-slate-600">Entréguesela a la persona: ella no puede cambiarla. Su sesión abierta se cerrará.</p>
            <input className="input" autoFocus autoComplete="new-password" placeholder="Mínimo 8 caracteres" value={clave} onChange={(e) => setClave(e.target.value)} />
            <div className="grid grid-cols-2 gap-3">
              <button type="button" className="btn-secundario" onClick={() => setAbierto(false)}>Cancelar</button>
              <button className="btn-primario" disabled={clave.length < 8}>Guardar</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

function EditarSede({ b, hacer }: { b: Botica; hacer: (fn: () => Promise<unknown>) => void }) {
  const [abierto, setAbierto] = useState(false)
  const [f, setF] = useState({ nombre: b.nombre, direccion: b.direccion ?? '' })
  return (
    <>
      <button className="ml-2 text-xs font-medium normal-case text-marca-700 underline" onClick={() => { setF({ nombre: b.nombre, direccion: b.direccion ?? '' }); setAbierto(true) }}>
        Editar nombre y dirección
      </button>
      <button className="ml-2 text-xs font-medium normal-case text-marca-700 underline" onClick={() => hacer(() => editarBotica(b.id, { activa: !b.activa }))}>
        {b.activa ? 'Desactivar' : 'Activar'}
      </button>
      {abierto && createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={() => setAbierto(false)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => { e.preventDefault(); hacer(() => editarBotica(b.id, { nombre: f.nombre.trim(), direccion: f.direccion.trim() })); setAbierto(false) }}
            className="w-full max-w-md space-y-3 rounded-t-3xl bg-white p-5 text-left text-base text-slate-900 sm:rounded-3xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Editar sede</h2>
              <button type="button" onClick={() => setAbierto(false)} aria-label="Cerrar"><X /></button>
            </div>
            <label className="block"><span className="mb-1 block text-sm font-medium text-slate-700">Nombre de la sede</span>
              <input className="input" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} maxLength={60} required minLength={2} /></label>
            <label className="block"><span className="mb-1 block text-sm font-medium text-slate-700">Dirección</span>
              <input className="input" value={f.direccion} onChange={(e) => setF({ ...f, direccion: e.target.value })} maxLength={150} /></label>
            <p className="text-sm text-slate-500">El cambio se ve al instante en todo el sistema. Las ventas, cajas y stock de la sede no se modifican.</p>
            <button className="btn-primario w-full" disabled={f.nombre.trim().length < 2}>Guardar</button>
          </form>
        </div>,
        document.body,
      )}
    </>
  )
}

function NuevaSede({ L, hacer }: { L: Licencia; hacer: (fn: () => Promise<unknown>) => void }) {
  const [f, setF] = useState({ nombre: '', direccion: '' })
  if (L.sedesActivas >= L.maxSedes) return <p className="mt-4 text-sm text-slate-500">Para agregar otra sede, primero amplíe la licencia.</p>
  return (
    <Card className="mt-4 space-y-2">
      <div className="font-semibold">Agregar sede</div>
      <div className="grid gap-2 sm:grid-cols-[1fr_1.5fr_auto]">
        <input className="input" placeholder="Nombre (ej. Sede Sur)" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
        <input className="input" placeholder="Dirección" value={f.direccion} onChange={(e) => setF({ ...f, direccion: e.target.value })} />
        <button className="btn-primario" disabled={f.nombre.trim().length < 2} onClick={() => { hacer(() => crearBotica(f)); setF({ nombre: '', direccion: '' }) }}>Crear</button>
      </div>
    </Card>
  )
}

function NuevoUsuario({ boticas, lleno, L, cerrar, listo }: { boticas: Botica[]; lleno: boolean; L: Licencia; cerrar: () => void; listo: () => void }) {
  const [f, setF] = useState({ rol: (lleno ? 'admin' : 'vendedora') as 'vendedora' | 'admin', nombre: '', usuario: '', boticaId: String(boticas[0]?.id ?? ''), clave: '' })
  const [error, setError] = useState('')
  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError('')
    try {
      await crearUsuario({ ...f, boticaId: f.rol === 'vendedora' ? Number(f.boticaId) : null })
      listo()
    } catch (err) { setError((err as Error).message) }
  }
  const opcion = (rol: 'vendedora' | 'admin', titulo: string, ayuda: string, deshabilitado = false) => (
    <button type="button" disabled={deshabilitado} onClick={() => setF({ ...f, rol })}
      className={`rounded-xl p-3 text-left ring-2 disabled:opacity-50 ${f.rol === rol ? 'bg-marca-50 ring-marca-600' : 'bg-white ring-slate-200'}`}>
      <div className="font-semibold">{titulo}</div>
      <div className="text-xs text-slate-500">{ayuda}</div>
    </button>
  )
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={cerrar}>
      <form onSubmit={enviar} onClick={(e) => e.stopPropagation()} className="max-h-[94vh] w-full max-w-md space-y-3 overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Nuevo usuario</h2>
          <button type="button" onClick={cerrar} aria-label="Cerrar"><X /></button>
        </div>
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-700">¿Qué tipo de usuario?</span>
          <div className="grid grid-cols-2 gap-2">
            {opcion('vendedora', 'Vendedora', lleno ? `Licencia llena (${L.empleadosActivos} de ${L.maxEmpleados})` : 'Vende y maneja su caja en una sede', lleno)}
            {opcion('admin', 'Administradora', 'Reportes, stock y precios de todas las sedes')}
          </div>
          {lleno && <p className="mt-1 text-xs text-amber-700">Para crear otra vendedora, amplíe la licencia o desactive una.</p>}
        </div>
        <label className="block"><span className="mb-1 block text-sm font-medium text-slate-700">Nombre completo</span>
          <input className="input" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} required minLength={3} /></label>
        <label className="block"><span className="mb-1 block text-sm font-medium text-slate-700">Usuario para entrar (sin espacios)</span>
          <input className="input" placeholder="ej. pamela" value={f.usuario} onChange={(e) => setF({ ...f, usuario: e.target.value.replace(/\s/g, '') })} autoCapitalize="none" required /></label>
        {f.rol === 'vendedora' && (
          <label className="block"><span className="mb-1 block text-sm font-medium text-slate-700">Sede donde trabaja</span>
            <select className="input" value={f.boticaId} onChange={(e) => setF({ ...f, boticaId: e.target.value })}>
              {boticas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
            </select></label>
        )}
        <label className="block"><span className="mb-1 block text-sm font-medium text-slate-700">Contraseña (mín. 8)</span>
          <input className="input" type="text" value={f.clave} onChange={(e) => setF({ ...f, clave: e.target.value })} required minLength={8} autoComplete="off" /></label>
        <p className="text-xs text-slate-500">Entréguele la contraseña a la persona: ella no puede cambiarla. Si la olvida, restablézcala desde aquí.</p>
        {error && <ErrorMsg msg={error} />}
        <button className="btn-primario w-full">Crear usuario</button>
      </form>
    </div>
  )
}
