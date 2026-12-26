import { Store } from 'lucide-react'
import { useAuth } from '../context/Auth'
import { useDatos } from '../hooks'
import { getBoticas } from '../services/api'
import { colorSede } from '../utils/format'
import { Filtro, Opciones } from './Filtros'

/** "¿Qué sede quiere ver?" → Todas / Sede 1 / Sede 2 / … Solo la administradora lo ve. Sirve para cualquier número de sedes. */
export default function BoticaSelector() {
  const { usuario, boticaSel, setBoticaSel } = useAuth()
  const { data } = useDatos(getBoticas, [])
  if (usuario?.rol !== 'admin' || !data || data.length < 2) return null
  return (
    <Filtro icono={Store} titulo="¿Qué sede quiere ver?">
      <Opciones
        valor={boticaSel}
        cambiar={setBoticaSel}
        opciones={[
          { valor: 'todas', texto: 'Todas las sedes' },
          ...data.map((b) => ({
            valor: String(b.id),
            texto: <><span className="h-2.5 w-2.5 rounded-full ring-1 ring-white/60" style={{ background: colorSede(b.id) }} />{b.nombre}</>,
          })),
        ]}
      />
    </Filtro>
  )
}
