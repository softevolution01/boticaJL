import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import { AuthProvider, useAuth } from './context/Auth'
import type { Rol } from './types'
import Login from './pages/Login'
import CambiarClave from './pages/CambiarClave'
import Dashboard from './pages/admin/Dashboard'
import Usuarios from './pages/admin/Usuarios'
import Reportes from './pages/admin/Reportes'
import Productos from './pages/admin/Productos'
import CierreDetalle from './pages/CierreDetalle'
import Stock from './pages/Stock'
import ProductoDetalle from './pages/ProductoDetalle'
import Vencimientos from './pages/Vencimientos'
import MiCaja from './pages/vendedora/MiCaja'
import Venta from './pages/vendedora/Venta'
import Ingreso from './pages/Ingreso'
import Conteo from './pages/Conteo'
import Comprobantes from './pages/Comprobantes'
import Traslados from './pages/Traslados'
import { Cargando } from './components/ui'

function Protegida({ children }: { children: ReactNode }) {
  const { usuario } = useAuth()
  if (!usuario) return <Navigate to="/login" replace />
  if (usuario.debeCambiarClave) return <CambiarClave obligatorio />
  return <>{children}</>
}
/** Traslados solo existe cuando hay más de una sede activa */
function ConTraslados({ children }: { children: ReactNode }) {
  const { config } = useAuth()
  return config.sedesActivas > 1 ? <>{children}</> : <Navigate to="/" replace />
}
/** Para la administradora, comprobantes se ven dentro de Reportes */
function VendedoraOReporte({ ver, children }: { ver: string; children: ReactNode }) {
  const { usuario } = useAuth()
  if (usuario?.rol === 'admin') return <Navigate to={`/reportes?ver=${ver}`} replace />
  return <>{children}</>
}
function Solo({ rol, children }: { rol: Rol | Rol[]; children: ReactNode }) {
  const { usuario } = useAuth()
  const permitidos = Array.isArray(rol) ? rol : [rol]
  return usuario && permitidos.includes(usuario.rol) ? <>{children}</> : <Navigate to="/" replace />
}
const NEGOCIO: Rol[] = ['admin', 'vendedora'] // soporte técnico no ve datos del negocio

function Inicio() {
  const { usuario } = useAuth()
  return <Navigate to={usuario?.rol === 'admin' ? '/inicio' : usuario?.rol === 'soporte' ? '/usuarios' : '/vender'} replace />
}

function Rutas() {
  const { usuario, cargando } = useAuth()
  if (cargando) return <div className="mx-auto max-w-md p-8"><Cargando /></div>
  return (
    <Routes>
      <Route path="/login" element={usuario ? <Navigate to="/" replace /> : <Login />} />
      <Route element={<Protegida><Layout /></Protegida>}>
        <Route index element={<Inicio />} />
        {/* Solo administradora: reportes, contabilidad, auditoría y catálogo */}
        <Route path="inicio" element={<Solo rol="admin"><Dashboard /></Solo>} />
        <Route path="reportes" element={<Solo rol="admin"><Reportes /></Solo>} />
        {/* Direcciones antiguas: ahora son pestañas de Reportes */}
        <Route path="caja" element={<Navigate to="/reportes?ver=caja" replace />} />
        <Route path="contabilidad" element={<Navigate to="/reportes" replace />} />
        <Route path="auditoria" element={<Navigate to="/reportes?ver=auditoria" replace />} />
        <Route path="productos" element={<Solo rol="admin"><Productos /></Solo>} />
        <Route path="usuarios" element={<Solo rol="soporte"><Usuarios /></Solo>} />
        {/* Compartidas */}
        <Route path="caja/:id" element={<Solo rol={NEGOCIO}><CierreDetalle /></Solo>} />
        <Route path="stock" element={<Solo rol={NEGOCIO}><Stock /></Solo>} />
        <Route path="stock/:id" element={<Solo rol={NEGOCIO}><ProductoDetalle /></Solo>} />
        <Route path="vencimientos" element={<Solo rol={NEGOCIO}><Vencimientos /></Solo>} />
        <Route path="ingreso" element={<Solo rol={NEGOCIO}><Ingreso /></Solo>} />
        <Route path="conteo" element={<Solo rol={NEGOCIO}><Conteo /></Solo>} />
        <Route path="comprobantes" element={<Solo rol={NEGOCIO}><VendedoraOReporte ver="comprobantes"><Comprobantes /></VendedoraOReporte></Solo>} />
        <Route path="traslados" element={<Solo rol={NEGOCIO}><ConTraslados><Traslados /></ConTraslados></Solo>} />
        {/* Solo vendedoras */}
        <Route path="vender" element={<Solo rol="vendedora"><Venta /></Solo>} />
        <Route path="mi-caja" element={<Solo rol="vendedora"><MiCaja /></Solo>} />
        <Route path="clave" element={<Solo rol="soporte"><CambiarClave /></Solo>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Rutas />
      </BrowserRouter>
    </AuthProvider>
  )
}
