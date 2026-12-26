// Sedes, usuarios, licencia, configuración y proveedores
import bcrypt from 'bcryptjs'
import { many, one, query } from '../db.js'
import { auditar } from '../auditoria.js'
import { NEGOCIO, roles, SOLO_ADMIN, SOLO_SOPORTE } from '../auth.js'
import { fallo } from '../util.js'

const ADMIN_O_SOPORTE = roles('admin', 'soporte')

const boticaDTO = (b) => ({ id: b.id, nombre: b.nombre, direccion: b.direccion, activa: b.activa, serieBoleta: b.serie_boleta, serieFactura: b.serie_factura })
const usuarioDTO = (u) => ({ id: u.id, nombre: u.nombre, usuario: u.usuario, rol: u.rol, boticaId: u.botica_id, activo: u.activo, debeCambiarClave: u.debe_cambiar_clave })

const empleadosActivos = async () => (await one(`SELECT count(*)::int AS n FROM usuarios WHERE rol = 'vendedora' AND activo`)).n
const licencia = () => one('SELECT * FROM configuracion WHERE id = 1')

export default async function adminRoutes(app) {
  // ---------- Sedes ----------
  app.get('/boticas', async (req) => {
    const u = req.user
    if (u.rol === 'vendedora') return (await many('SELECT * FROM boticas WHERE id = $1', [u.boticaId])).map(boticaDTO)
    const filtro = u.rol === 'soporte' ? '' : 'WHERE activa'
    return (await many(`SELECT * FROM boticas ${filtro} ORDER BY id`)).map(boticaDTO)
  })

  /** Sedes a las que se puede enviar un traslado (todas las activas menos la propia) */
  app.get('/boticas/destinos', { onRequest: NEGOCIO }, async (req) => {
    return (await many('SELECT * FROM boticas WHERE activa AND id IS DISTINCT FROM $1 ORDER BY id', [req.user.boticaId])).map(boticaDTO)
  })

  app.post('/boticas', {
    onRequest: SOLO_SOPORTE,
    schema: { body: { type: 'object', required: ['nombre'], properties: { nombre: { type: 'string', minLength: 2, maxLength: 60 }, direccion: { type: 'string', maxLength: 150 } } } },
  }, async (req) => {
    const lic = await licencia()
    const { n } = await one('SELECT count(*)::int AS n FROM boticas WHERE activa')
    if (n >= lic.max_sedes) throw fallo(`La licencia permite ${lic.max_sedes} sede(s). Amplíe la licencia primero.`)
    const { sig } = await one('SELECT COALESCE(max(id), 0) + 1 AS sig FROM boticas')
    const serie = String(sig).padStart(3, '0')
    const b = await one(
      `INSERT INTO boticas (nombre, direccion, serie_boleta, serie_factura) VALUES ($1, $2, $3, $4) RETURNING *`,
      [req.body.nombre.trim(), (req.body.direccion ?? '').trim(), 'B' + serie, 'F' + serie],
    )
    await auditar(req, 'SEDE_CREAR', { entidad: 'botica', entidadId: b.id, detalle: boticaDTO(b) })
    return boticaDTO(b)
  })

  app.patch('/boticas/:id', {
    onRequest: SOLO_SOPORTE,
    schema: { body: { type: 'object', properties: { nombre: { type: 'string', minLength: 2, maxLength: 60 }, direccion: { type: 'string', maxLength: 150 }, activa: { type: 'boolean' } } } },
  }, async (req) => {
    const antes = await one('SELECT * FROM boticas WHERE id = $1', [Number(req.params.id)])
    if (!antes) throw fallo('Sede no encontrada', 404)
    const { nombre = antes.nombre, direccion = antes.direccion, activa = antes.activa } = req.body
    if (activa && !antes.activa) {
      const lic = await licencia()
      const { n } = await one('SELECT count(*)::int AS n FROM boticas WHERE activa')
      if (n >= lic.max_sedes) throw fallo(`La licencia permite ${lic.max_sedes} sede(s).`)
    }
    if (!activa && antes.activa) {
      const abierta = await one(`SELECT 1 FROM cajas WHERE botica_id = $1 AND estado = 'abierta'`, [antes.id])
      if (abierta) throw fallo('La sede tiene una caja abierta. Debe cerrarse antes de desactivarla.')
    }
    const b = await one('UPDATE boticas SET nombre = $2, direccion = $3, activa = $4 WHERE id = $1 RETURNING *', [antes.id, nombre.trim(), direccion.trim(), activa])
    await auditar(req, 'SEDE_EDITAR', { entidad: 'botica', entidadId: b.id, detalle: { antes: boticaDTO(antes), despues: boticaDTO(b) } })
    return boticaDTO(b)
  })

  // ---------- Licencia (soporte) y configuración (admin) ----------
  app.get('/licencia', { onRequest: ADMIN_O_SOPORTE }, async () => {
    const lic = await licencia()
    const { n: sedes } = await one('SELECT count(*)::int AS n FROM boticas WHERE activa')
    return {
      nombreNegocio: lic.nombre_negocio, ruc: lic.ruc,
      maxSedes: lic.max_sedes, maxEmpleados: lic.max_empleados,
      sedesActivas: sedes, empleadosActivos: await empleadosActivos(),
      descuentoMaxPct: lic.descuento_max_pct,
    }
  })

  app.put('/licencia', {
    onRequest: SOLO_SOPORTE,
    schema: { body: { type: 'object', required: ['maxSedes', 'maxEmpleados'], properties: { maxSedes: { type: 'integer', minimum: 1, maximum: 50 }, maxEmpleados: { type: 'integer', minimum: 1, maximum: 200 } } } },
  }, async (req) => {
    const { maxSedes, maxEmpleados } = req.body
    const { n } = await one('SELECT count(*)::int AS n FROM boticas WHERE activa')
    if (n > maxSedes) throw fallo(`Hay ${n} sedes activas. Desactive alguna antes de bajar el límite.`)
    const emp = await empleadosActivos()
    if (emp > maxEmpleados) throw fallo(`Hay ${emp} vendedoras activas. Desactive alguna antes de bajar el límite.`)
    await query('UPDATE configuracion SET max_sedes = $1, max_empleados = $2, actualizado_en = now() WHERE id = 1', [maxSedes, maxEmpleados])
    await auditar(req, 'LICENCIA_CAMBIAR', { detalle: { maxSedes, maxEmpleados } })
    return { ok: true }
  })

  app.put('/configuracion', {
    onRequest: SOLO_ADMIN,
    schema: {
      body: {
        type: 'object', required: ['descuentoMaxPct'],
        properties: {
          descuentoMaxPct: { type: 'number', minimum: 0, maximum: 100 },
          nombreNegocio: { type: 'string', minLength: 2, maxLength: 80 },
          ruc: { type: 'string', pattern: '^(\\d{11})?$' },
        },
      },
    },
  }, async (req) => {
    const antes = await licencia()
    const b = req.body
    await query(
      'UPDATE configuracion SET descuento_max_pct = $1, nombre_negocio = $2, ruc = $3, actualizado_en = now() WHERE id = 1',
      [b.descuentoMaxPct, b.nombreNegocio?.trim() || antes.nombre_negocio, b.ruc === undefined ? antes.ruc : b.ruc || null],
    )
    await auditar(req, 'CONFIGURACION_CAMBIAR', { detalle: { antes: { descuentoMaxPct: antes.descuento_max_pct, nombreNegocio: antes.nombre_negocio, ruc: antes.ruc }, despues: b } })
    return { ok: true }
  })

  // ---------- Usuarios (solo soporte los gestiona; la admin los ve) ----------
  app.get('/usuarios', { onRequest: ADMIN_O_SOPORTE }, async (req) => {
    const roles = req.user.rol === 'soporte' ? `('vendedora','admin')` : `('vendedora')`
    return (await many(`SELECT * FROM usuarios WHERE rol IN ${roles} ORDER BY rol, nombre`)).map(usuarioDTO)
  })

  app.post('/usuarios', {
    onRequest: SOLO_SOPORTE,
    schema: {
      body: {
        type: 'object', required: ['nombre', 'usuario', 'clave'],
        properties: {
          rol: { type: 'string', enum: ['vendedora', 'admin'] },
          nombre: { type: 'string', minLength: 3, maxLength: 80 },
          usuario: { type: 'string', pattern: '^[a-zA-Z0-9._]{3,20}$' },
          clave: { type: 'string', minLength: 8, maxLength: 100 },
          boticaId: { type: ['integer', 'null'] },
        },
      },
    },
  }, async (req) => {
    const rol = req.body.rol ?? 'vendedora'
    let boticaId = null
    // La licencia limita a las vendedoras; la administradora no tiene sede (ve todas)
    if (rol === 'vendedora') {
      const lic = await licencia()
      if ((await empleadosActivos()) >= lic.max_empleados) throw fallo(`La licencia permite ${lic.max_empleados} vendedora(s). Amplíela o desactive una.`)
      const b = await one('SELECT id FROM boticas WHERE id = $1 AND activa', [req.body.boticaId])
      if (!b) throw fallo('Elija una sede activa para la vendedora')
      boticaId = b.id
    }
    const usuario = req.body.usuario.toLowerCase()
    if (await one('SELECT 1 FROM usuarios WHERE usuario = $1', [usuario])) throw fallo('Ese usuario ya existe')
    const u = await one(
      `INSERT INTO usuarios (nombre, usuario, clave_hash, rol, botica_id, debe_cambiar_clave) VALUES ($1, $2, $3, $4, $5, false) RETURNING *`,
      [req.body.nombre.trim(), usuario, await bcrypt.hash(req.body.clave, 10), rol, boticaId],
    )
    await auditar(req, 'USUARIO_CREAR', { entidad: 'usuario', entidadId: u.id, detalle: usuarioDTO(u) })
    return usuarioDTO(u)
  })

  app.patch('/usuarios/:id', {
    onRequest: SOLO_SOPORTE,
    schema: { body: { type: 'object', properties: { activo: { type: 'boolean' }, boticaId: { type: 'integer' }, nombre: { type: 'string', minLength: 3, maxLength: 80 } } } },
  }, async (req) => {
    const antes = await one('SELECT * FROM usuarios WHERE id = $1', [Number(req.params.id)])
    if (!antes || antes.rol === 'soporte') throw fallo('Usuario no encontrado', 404)
    const { activo = antes.activo, nombre = antes.nombre } = req.body
    let boticaId = antes.botica_id
    if (req.body.boticaId !== undefined && antes.rol === 'vendedora') {
      const b = await one('SELECT id FROM boticas WHERE id = $1 AND activa', [req.body.boticaId])
      if (!b) throw fallo('Sede inválida')
      const abierta = await one(`SELECT 1 FROM cajas WHERE usuario_id = $1 AND estado = 'abierta'`, [antes.id])
      if (abierta && b.id !== antes.botica_id) throw fallo('Tiene una caja abierta; debe cerrarla antes de cambiar de sede')
      boticaId = b.id
    }
    if (activo && !antes.activo && antes.rol === 'vendedora') {
      const lic = await licencia()
      if ((await empleadosActivos()) >= lic.max_empleados) throw fallo(`La licencia permite ${lic.max_empleados} vendedora(s).`)
    }
    if (!activo && antes.rol === 'admin') {
      const { n } = await one(`SELECT count(*)::int AS n FROM usuarios WHERE rol = 'admin' AND activo AND id <> $1`, [antes.id])
      if (!n) throw fallo('Debe quedar al menos una administradora activa')
    }
    // Desactivar o mover de sede cierra sus sesiones al instante
    const cerrarSesion = (!activo && antes.activo) || boticaId !== antes.botica_id
    const u = await one(
      `UPDATE usuarios SET activo = $2, nombre = $3, botica_id = $4, token_version = token_version + $5 WHERE id = $1 RETURNING *`,
      [antes.id, activo, nombre.trim(), boticaId, cerrarSesion ? 1 : 0],
    )
    await auditar(req, 'USUARIO_EDITAR', { entidad: 'usuario', entidadId: u.id, detalle: { antes: usuarioDTO(antes), despues: usuarioDTO(u) } })
    return usuarioDTO(u)
  })

  app.post('/usuarios/:id/clave', {
    onRequest: SOLO_SOPORTE,
    schema: { body: { type: 'object', required: ['clave'], properties: { clave: { type: 'string', minLength: 8, maxLength: 100 } } } },
  }, async (req) => {
    const u = await one(`SELECT * FROM usuarios WHERE id = $1 AND rol <> 'soporte'`, [Number(req.params.id)])
    if (!u) throw fallo('Usuario no encontrado', 404)
    await query(
      `UPDATE usuarios SET clave_hash = $2, debe_cambiar_clave = false, intentos_fallidos = 0, bloqueado_hasta = NULL,
              token_version = token_version + 1 WHERE id = $1`,
      [u.id, await bcrypt.hash(req.body.clave, 10)],
    )
    await auditar(req, 'USUARIO_RESET_CLAVE', { entidad: 'usuario', entidadId: u.id })
    return { ok: true }
  })

  // ---------- Proveedores ----------
  app.get('/proveedores', { onRequest: NEGOCIO }, async () =>
    many('SELECT id, nombre, ruc FROM proveedores WHERE activo ORDER BY nombre'))

  app.post('/proveedores', {
    onRequest: NEGOCIO,
    schema: { body: { type: 'object', required: ['nombre'], properties: { nombre: { type: 'string', minLength: 3, maxLength: 100 }, ruc: { type: 'string', pattern: '^(\\d{11})?$' } } } },
  }, async (req) => {
    const p = await one(
      `INSERT INTO proveedores (nombre, ruc) VALUES ($1, $2)
       ON CONFLICT (nombre) DO UPDATE SET activo = true RETURNING id, nombre, ruc`,
      [req.body.nombre.trim(), req.body.ruc || null],
    )
    await auditar(req, 'PROVEEDOR_CREAR', { entidad: 'proveedor', entidadId: p.id, detalle: p })
    return p
  })
}
