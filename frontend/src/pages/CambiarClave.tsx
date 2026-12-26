import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { KeyRound } from 'lucide-react'
import { Card, ErrorMsg, Titulo } from '../components/ui'
import { useAuth } from '../context/Auth'
import { cambiarClave } from '../services/api'

/** Cambio de contraseña. "obligatorio": primer ingreso con clave temporal (no deja usar el sistema antes). */
export default function CambiarClave({ obligatorio = false }: { obligatorio?: boolean }) {
  const { aplicarPerfil, salir } = useAuth()
  const nav = useNavigate()
  const [f, setF] = useState({ actual: '', nueva: '', repetir: '' })
  const [error, setError] = useState('')
  const [ok, setOk] = useState(false)
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (f.nueva !== f.repetir) return setError('Las dos contraseñas nuevas no coinciden')
    if (f.nueva.length < 8 || !/[A-Za-z]/.test(f.nueva) || !/\d/.test(f.nueva)) return setError('Use al menos 8 caracteres, con letras y números')
    setEnviando(true)
    try {
      aplicarPerfil(await cambiarClave(f.actual, f.nueva))
      setOk(true)
      if (!obligatorio) setTimeout(() => nav('/'), 1200)
    } catch (err) { setError((err as Error).message) } finally { setEnviando(false) }
  }

  const form = (
    <Card className="mx-auto max-w-md">
      <form onSubmit={enviar} className="space-y-3">
        {obligatorio && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Por seguridad, cambie la contraseña temporal antes de empezar. Nadie más debe conocerla.</p>}
        <input className="input" type="password" placeholder="Contraseña actual" value={f.actual} onChange={(e) => setF({ ...f, actual: e.target.value })} autoComplete="current-password" required />
        <input className="input" type="password" placeholder="Nueva contraseña (mín. 8, letras y números)" value={f.nueva} onChange={(e) => setF({ ...f, nueva: e.target.value })} autoComplete="new-password" required />
        <input className="input" type="password" placeholder="Repita la nueva contraseña" value={f.repetir} onChange={(e) => setF({ ...f, repetir: e.target.value })} autoComplete="new-password" required />
        {error && <ErrorMsg msg={error} />}
        {ok && <p className="text-sm font-medium text-emerald-700">Contraseña actualizada. Se cerraron sus sesiones en otros equipos.</p>}
        <button className="btn-primario w-full" disabled={enviando}><KeyRound size={18} /> Guardar contraseña</button>
        {obligatorio && <button type="button" className="w-full text-sm text-slate-500 underline" onClick={salir}>Salir</button>}
      </form>
    </Card>
  )
  if (!obligatorio) return <div><Titulo>Cambiar mi contraseña</Titulo>{form}</div>
  return (
    <div className="flex min-h-screen flex-col justify-center degradado-marca px-4 py-10">
      <h1 className="mb-4 text-center text-2xl font-bold text-white">Nueva contraseña</h1>
      {form}
    </div>
  )
}
