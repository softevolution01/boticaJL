import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lock, ShieldCheck, User } from 'lucide-react'
import { useAuth } from '../context/Auth'

export default function Login() {
  const { entrar } = useAuth()
  const nav = useNavigate()
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(false)

  async function enviar(e?: FormEvent, u = usuario, c = clave) {
    e?.preventDefault()
    setCargando(true)
    setError('')
    try {
      await entrar(u, c)
      nav('/', { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setCargando(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col degradado-marca px-4 py-10">
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-8 text-center text-white">
          <img src="/icon.svg" alt="" className="mx-auto mb-3 h-16 w-16 rounded-2xl shadow-lg ring-2 ring-white/20" />
          <h1 className="text-2xl font-bold">Botica</h1>
          <p className="text-sm text-white/75">Sistema de caja, ventas y stock</p>
        </div>

        <form onSubmit={enviar} className="space-y-3 rounded-2xl bg-white p-5 shadow-xl">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">Usuario</span>
            <div className="relative">
              <User size={18} className="absolute left-3 top-3 text-slate-400" />
              <input className="input pl-10" value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="username" autoCapitalize="none" required />
            </div>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">Contraseña</span>
            <div className="relative">
              <Lock size={18} className="absolute left-3 top-3 text-slate-400" />
              <input className="input pl-10" type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="current-password" required />
            </div>
          </label>
          {error && <div className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</div>}
          <button className="btn-primario w-full" disabled={cargando}>{cargando ? 'Ingresando…' : 'Ingresar'}</button>
          <p className="flex items-center justify-center gap-1 text-xs text-slate-500">
            <ShieldCheck size={14} /> Conexión cifrada · cada usuario solo ve su sede
          </p>
        </form>

      </div>
    </div>
  )
}
