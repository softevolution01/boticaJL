import bcrypt from 'bcryptjs'
import { one, query } from '../db.js'
import { auditar } from '../auditoria.js'
import { fallo } from '../util.js'
import { SOLO_SOPORTE } from '../auth.js'

const MAX_INTENTOS = 5
const BLOQUEO_MIN = 15
const HASH_FALSO = bcrypt.hashSync('usuario-inexistente', 10) // para responder en tiempo constante

async function perfil(id) {
  const u = await one(
    `SELECT u.id, u.nombre, u.usuario, u.rol, u.botica_id, u.activo, u.debe_cambiar_clave, b.nombre AS botica_nombre
       FROM usuarios u LEFT JOIN boticas b ON b.id = u.botica_id WHERE u.id = $1`,
    [id],
  )
  const c = await one('SELECT nombre_negocio, descuento_max_pct FROM configuracion WHERE id = 1')
  const { n: sedesActivas } = await one('SELECT count(*)::int AS n FROM boticas WHERE activa')
  return {
    usuario: {
      id: u.id, nombre: u.nombre, usuario: u.usuario, rol: u.rol, boticaId: u.botica_id,
      boticaNombre: u.botica_nombre, activo: u.activo, debeCambiarClave: u.debe_cambiar_clave,
    },
    config: { nombreNegocio: c?.nombre_negocio ?? 'Botica', descuentoMaxPct: c?.descuento_max_pct ?? 0, sedesActivas },
  }
}

const firmar = (app, u) => app.jwt.sign({ id: u.id, tv: u.token_version })

/** Rutas públicas */
export async function loginRoutes(app) {
  app.post('/auth/login', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    schema: {
      body: {
        type: 'object', required: ['usuario', 'clave'],
        properties: { usuario: { type: 'string', minLength: 1, maxLength: 30 }, clave: { type: 'string', minLength: 1, maxLength: 100 } },
      },
    },
  }, async (req) => {
    const nombre = req.body.usuario.trim().toLowerCase()
    const u = await one(
      `SELECT u.*, b.activa AS botica_activa FROM usuarios u LEFT JOIN boticas b ON b.id = u.botica_id WHERE u.usuario = $1`,
      [nombre],
    )
    const error = 'Usuario o contraseña incorrectos'
    if (!u) {
      await bcrypt.compare(req.body.clave, HASH_FALSO)
      await auditar(req, 'LOGIN_FALLIDO', { detalle: { usuario: nombre } })
      throw fallo(error, 401)
    }
    if (u.bloqueado_hasta && new Date(u.bloqueado_hasta) > new Date()) {
      throw fallo(`Usuario bloqueado por intentos fallidos. Intente después de ${BLOQUEO_MIN} minutos.`, 423)
    }
    const ok = await bcrypt.compare(req.body.clave, u.clave_hash)
    const quien = { id: u.id, nombre: u.nombre, rol: u.rol, boticaId: u.botica_id }
    if (!ok) {
      const intentos = u.intentos_fallidos + 1
      await query(
        `UPDATE usuarios SET intentos_fallidos = $2::int,
                bloqueado_hasta = CASE WHEN $2::int >= $3::int THEN now() + make_interval(mins => $4::int) ELSE NULL END
          WHERE id = $1`,
        [u.id, intentos, MAX_INTENTOS, BLOQUEO_MIN],
      )
      await auditar(req, intentos >= MAX_INTENTOS ? 'USUARIO_BLOQUEADO' : 'LOGIN_FALLIDO', { usuario: quien, detalle: { intentos } })
      throw fallo(error, 401)
    }
    if (!u.activo) throw fallo('Usuario desactivado. Comuníquese con la administradora.', 403)
    if (u.rol === 'vendedora' && !u.botica_activa) throw fallo('Su sede está desactivada.', 403)
    await query('UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = $1', [u.id])
    await auditar(req, 'LOGIN', { usuario: quien })
    return { token: firmar(app, u), ...(await perfil(u.id)) }
  })
}

/** Rutas con sesión */
export default async function authRoutes(app) {
  app.get('/auth/yo', async (req) => perfil(req.user.id))

  // Solo soporte cambia su propia clave; a admin y vendedoras se la asigna soporte
  app.post('/auth/clave', {
    onRequest: SOLO_SOPORTE,
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    schema: {
      body: {
        type: 'object', required: ['actual', 'nueva'],
        properties: { actual: { type: 'string', maxLength: 100 }, nueva: { type: 'string', minLength: 8, maxLength: 100 } },
      },
    },
  }, async (req) => {
    const u = await one('SELECT * FROM usuarios WHERE id = $1', [req.user.id])
    if (!(await bcrypt.compare(req.body.actual, u.clave_hash))) throw fallo('La contraseña actual no es correcta')
    const nueva = req.body.nueva
    if (nueva === req.body.actual) throw fallo('La nueva contraseña debe ser distinta a la actual')
    if (!/[A-Za-z]/.test(nueva) || !/\d/.test(nueva)) throw fallo('La contraseña debe tener letras y números')
    const hash = await bcrypt.hash(nueva, 10)
    // token_version + 1: cierra las sesiones abiertas en otros equipos
    const r = await one(
      'UPDATE usuarios SET clave_hash = $2, debe_cambiar_clave = false, token_version = token_version + 1 WHERE id = $1 RETURNING id, token_version',
      [u.id, hash],
    )
    await auditar(req, 'CAMBIO_CLAVE', { entidad: 'usuario', entidadId: u.id })
    return { token: firmar(app, r), ...(await perfil(u.id)) }
  })

  app.post('/auth/salir', async (req) => {
    await auditar(req, 'LOGOUT')
    return { ok: true }
  })
}
