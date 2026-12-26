// Catálogo de productos: todas lo consultan; solo la administradora crea y cambia precios.
import { many, one, tx } from '../db.js'
import { auditar } from '../auditoria.js'
import { NEGOCIO, SOLO_ADMIN } from '../auth.js'
import { fallo, productoDTO } from '../util.js'

const precio = { type: ['number', 'null'], minimum: 0, maximum: 99999 }
const cuerpo = {
  type: 'object',
  required: ['nombre', 'precioUnidad'],
  additionalProperties: false,
  properties: {
    nombre: { type: 'string', minLength: 2, maxLength: 100 },
    dci: { type: 'string', maxLength: 150 },
    concentracion: { type: 'string', maxLength: 60 },
    forma: { type: 'string', maxLength: 40 },
    laboratorio: { type: 'string', maxLength: 60 },
    registroSanitario: { type: 'string', maxLength: 40 },
    requiereReceta: { type: 'boolean' },
    afectacion: { type: 'string', enum: ['gravado', 'exonerado', 'inafecto'] },
    unidadesPorBlister: { type: 'integer', minimum: 1, maximum: 1000 },
    blistersPorCaja: { type: 'integer', minimum: 1, maximum: 1000 },
    precioUnidad: { type: 'number', minimum: 0, maximum: 99999 },
    precioBlister: precio,
    precioCaja: precio,
    costoUnidad: precio,
    stockMinimo: { type: 'integer', minimum: 0, maximum: 1000000 },
    activo: { type: 'boolean' },
  },
}

function valores(b, antes = {}) {
  const v = (k, col, def) => (b[k] !== undefined ? b[k] : antes[col] !== undefined ? antes[col] : def)
  const upb = v('unidadesPorBlister', 'unidades_por_blister', 1)
  const bpc = v('blistersPorCaja', 'blisters_por_caja', 1)
  const fraccionable = upb * bpc > 1
  return [
    b.nombre.trim(), v('dci', 'dci', ''), v('concentracion', 'concentracion', ''), v('forma', 'forma', 'Tableta'),
    v('laboratorio', 'laboratorio', ''), v('registroSanitario', 'registro_sanitario', ''), v('requiereReceta', 'requiere_receta', false),
    v('afectacion', 'afectacion', 'gravado'), upb, bpc, b.precioUnidad,
    fraccionable ? v('precioBlister', 'precio_blister', null) : null,
    fraccionable ? v('precioCaja', 'precio_caja', null) : null,
    v('costoUnidad', 'costo_unidad', null), v('stockMinimo', 'stock_minimo', 0), v('activo', 'activo', true),
  ]
}

export default async function productosRoutes(app) {
  app.get('/productos', { onRequest: NEGOCIO }, async (req) => {
    const esAdmin = req.user.rol === 'admin'
    const q = `%${String(req.query.q ?? '').trim().toLowerCase()}%`
    const inactivos = esAdmin && req.query.todos === '1'
    const filas = await many(
      `SELECT * FROM productos
        WHERE ($2 OR activo) AND (lower(nombre) LIKE $1 OR lower(dci) LIKE $1 OR lower(laboratorio) LIKE $1)
        ORDER BY nombre, concentracion LIMIT 500`,
      [q, inactivos],
    )
    return filas.map((p) => productoDTO(p, esAdmin))
  })

  app.post('/productos', { onRequest: SOLO_ADMIN, schema: { body: cuerpo } }, async (req) => {
    const p = await tx(async (t) => {
      const r = await t.one(
        `INSERT INTO productos (nombre, dci, concentracion, forma, laboratorio, registro_sanitario, requiere_receta, afectacion,
                                unidades_por_blister, blisters_por_caja, precio_unidad, precio_blister, precio_caja, costo_unidad, stock_minimo, activo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
        valores(req.body),
      )
      await auditar(req, 'PRODUCTO_CREAR', { entidad: 'producto', entidadId: r.id, detalle: productoDTO(r, true) }, t)
      return r
    })
    return productoDTO(p, true)
  })

  app.put('/productos/:id', { onRequest: SOLO_ADMIN, schema: { body: cuerpo } }, async (req) => {
    const p = await tx(async (t) => {
      const antes = await t.one('SELECT * FROM productos WHERE id = $1 FOR UPDATE', [Number(req.params.id)])
      if (!antes) throw fallo('Producto no encontrado', 404)
      const r = await t.one(
        `UPDATE productos SET nombre=$2, dci=$3, concentracion=$4, forma=$5, laboratorio=$6, registro_sanitario=$7, requiere_receta=$8,
                afectacion=$9, unidades_por_blister=$10, blisters_por_caja=$11, precio_unidad=$12, precio_blister=$13, precio_caja=$14,
                costo_unidad=$15, stock_minimo=$16, activo=$17, actualizado_en=now()
          WHERE id = $1 RETURNING *`,
        [antes.id, ...valores(req.body, antes)],
      )
      // Cambios de precio se auditan aparte: son los que más interesan a la dueña
      const precios = ['precio_unidad', 'precio_blister', 'precio_caja']
      const cambioPrecio = precios.some((k) => Number(antes[k] ?? -1) !== Number(r[k] ?? -1))
      const A = productoDTO(antes, true)
      const D = productoDTO(r, true)
      const cambios = Object.fromEntries(Object.keys(D).filter((k) => JSON.stringify(A[k]) !== JSON.stringify(D[k])).map((k) => [k, { antes: A[k], despues: D[k] }]))
      if (Object.keys(cambios).length) {
        await auditar(req, cambioPrecio ? 'CAMBIO_PRECIO' : 'PRODUCTO_EDITAR', { entidad: 'producto', entidadId: r.id, detalle: { producto: r.nombre, cambios } }, t)
      }
      return r
    })
    return productoDTO(p, true)
  })
}
