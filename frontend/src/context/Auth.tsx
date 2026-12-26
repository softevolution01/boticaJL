import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Config, Usuario } from '../types'
import * as api from '../services/api'

interface Ctx {
  usuario: Usuario | null
  config: Config
  cargando: boolean
  entrar: (u: string, c: string) => Promise<void>
  salir: () => void
  aplicarPerfil: (p: api.Perfil) => void
  /** Sede elegida por la administradora: 'todas' o el id como texto */
  boticaSel: string
  setBoticaSel: (b: string) => void
}
const AuthCtx = createContext<Ctx>(null!)
const CONFIG_DEF: Config = { nombreNegocio: 'Botica', descuentoMaxPct: 0, sedesActivas: 1 }

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null)
  const [config, setConfig] = useState<Config>(CONFIG_DEF)
  const [cargando, setCargando] = useState(api.hayToken())
  const [boticaSel, setBoticaSel] = useState('todas')

  const aplicarPerfil = useCallback((p: api.Perfil) => { setUsuario(p.usuario); setConfig(p.config) }, [])
  const limpiar = useCallback(() => { setUsuario(null); setConfig(CONFIG_DEF); setBoticaSel('todas') }, [])

  useEffect(() => {
    api.onSesionExpirada(limpiar)
    if (!api.hayToken()) return
    api.getPerfil().then(aplicarPerfil).catch(() => { api.setToken(null); limpiar() }).finally(() => setCargando(false))
  }, [aplicarPerfil, limpiar])

  return (
    <AuthCtx.Provider
      value={{
        usuario, config, cargando,
        entrar: async (u, c) => aplicarPerfil(await api.login(u, c)),
        salir: () => { api.logout(); limpiar() },
        aplicarPerfil,
        boticaSel, setBoticaSel,
      }}
    >
      {children}
    </AuthCtx.Provider>
  )
}
export const useAuth = () => useContext(AuthCtx)
