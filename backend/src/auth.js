import { many, one } from './db.js'
import { fallo } from './util.js'

/**
 * Verifica el token en cada petición y vuelve a leer al usuario de la BD:
 * si fue desactivado o se le cerraron las sesiones (token_version), pierde acceso al instante.
 */
export async function autenticar(req) {
  let payload
  try {
    payload = await req.jwtVerify()
  } catch {
    throw fallo('Sesión expirada. Vuelva a ingresar.', 401)
  }
  const u = await one(
    `SELECT u.id, u.nombre, u.usuario, u.rol, u.botica_id, u.activo, u.token_version, u.debe_cambiar_clave,
            b.activa AS botica_activa
       FROM usuarios u LEFT JOIN boticas b ON b.id = u.botica_id WHERE u.id = $1`,
    [payload.id],
  )
  if (!u || !u.activo || u.token_version !== payload.tv) throw fallo('Sesión expirada. Vuelva a ingresar.', 401)
  if (u.rol === 'vendedora' && !u.botica_activa) throw fallo('Su sede está desactivada. Comuníquese con la administradora.', 401)
  req.user = { id: u.id, nombre: u.nombre, usuario: u.usuario, rol: u.rol, boticaId: u.botica_id, debeCambiarClave: u.debe_cambiar_clave }
}

/** Hook de ruta (onRequest, después de autenticar): exige uno de los roles indicados, antes de validar el cuerpo */
export const roles = (...permitidos) => async (req) => {
  if (!permitidos.includes(req.user?.rol)) throw fallo('No tiene permiso para esta acción', 403)
}

export const NEGOCIO = roles('admin', 'vendedora') // soporte técnico no ve datos del negocio
export const SOLO_ADMIN = roles('admin')
export const SOLO_VENDEDORA = roles('vendedora')
export const SOLO_SOPORTE = roles('soporte')

/**
 * Sedes que el usuario puede consultar. La vendedora SIEMPRE queda limitada a su sede,
 * aunque manipule la petición. La admin ve todas las activas o la que elija.
 */
export async function alcance(req, botica) {
  const u = req.user
  if (u.rol === 'vendedora') return [u.boticaId]
  if (u.rol !== 'admin') throw fallo('No autorizado', 403)
  const activas = (await many('SELECT id FROM boticas WHERE activa ORDER BY id')).map((b) => b.id)
  if (botica === undefined || botica === null || botica === '' || botica === 'todas') return activas
  const id = Number(botica)
  if (!Number.isInteger(id) || !activas.includes(id)) throw fallo('Sede no encontrada', 404)
  return [id]
}

/** Sede donde se registra una operación: la vendedora en la suya; la admin debe elegir una. */
export async function sedeOperacion(req, boticaId) {
  const u = req.user
  if (u.rol === 'vendedora') return u.boticaId
  if (u.rol !== 'admin') throw fallo('No autorizado', 403)
  const id = Number(boticaId)
  const b = Number.isInteger(id) ? await one('SELECT id FROM boticas WHERE id = $1 AND activa', [id]) : null
  if (!b) throw fallo('Seleccione una sede')
  return b.id
}
