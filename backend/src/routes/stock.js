// Stock, lotes, kardex, vencimientos, ingreso de mercadería, conteo físico y mermas
import { many, one, tx } from '../db.js'
import { auditar } from '../auditoria.js'
import { alcance, NEGOCIO, sedeOperacion } from '../auth.js'
import { asiento, ingresarLote } from '../inventario.js'
import { fallo, productoDTO, r2, unidadesDe } from '../util.js'

export async function calcularStock(ids, q = '', esAdmin = false) {
  const filtro = `%${q.trim().toLowerCase()}%`
  const productos = await many(
    `SELECT * FROM productos WHERE activo AND (lower(nombre) LIKE $1 OR lower(dci) LIKE $1 OR lower(laboratorio) LIKE $1)
      ORDER BY nombre, concentracion`,
    [filtro],
  )
  const st = await many(
    `SELECT producto_id, botica_id, sum(cantidad)::int AS stock, min(vencimiento) AS proximo
       FROM lotes WHERE botica_id = ANY($1) AND cantidad > 0 AND vencimiento > current_date
      GROUP BY producto_id, botica_id`,
    [ids],
  )
  const mapa = new Map(st.map((s) => [`${s.producto_id}-${s.botica_id}`, s]))
  return productos.map((p) => {
    const porBotica = ids.map((b) => ({ boticaId: b, stock: mapa.get(`${p.id}-${b}`)?.stock ?? 0 }))
    const proximos = ids.map((b) => mapa.get(`${p.id}-${b}`)?.proximo).filter(Boolean).sort()
    return {
      producto: productoDTO(p, esAdmin),
      stock: porBotica.reduce((s, x) => s + x.stock, 0),
      porBotica,
      proximoVencimiento: proximos[0] ?? null,
      bajo: porBotica.some((x) => x.stock < p.stock_minimo),
    }
  })
}

const loteDTO = (l, esAdmin) => ({
  id: l.id, productoId: l.producto_id, boticaId: l.botica_id, numero: l.numero, vencimiento: l.vencimiento, cantidad: l.cantidad,
  ...(esAdmin ? { costoUnidad: l.costo_unidad } : {}),
  ...(l.botica_nombre ? { boticaNombre: l.botica_nombre } : {}),
})

export default async function stockRoutes(app) {
  app.get('/stock', { onRequest: NEGOCIO }, async (req) =>
    calcularStock(await alcance(req, req.query.botica), String(req.query.q ?? ''), req.user.rol === 'admin'))

  app.get('/stock/:id', { onRequest: NEGOCIO }, async (req) => {
    const esAdmin = req.user.rol === 'admin'
    const ids = await alcance(req, req.query.botica)
    const p = await one('SELECT * FROM productos WHERE id = $1', [Number(req.params.id)])
    if (!p) throw fallo('Producto no encontrado', 404)
    const lotes = await many(
      `SELECT l.*, b.nombre AS botica_nombre FROM lotes l JOIN boticas b ON b.id = l.botica_id
        WHERE l.producto_id = $1 AND l.botica_id = ANY($2) AND l.cantidad > 0 ORDER BY l.vencimiento, l.id`,
      [p.id, ids],
    )
    const kardex = await many(
      `SELECT m.id, m.fecha, m.tipo, m.cantidad, m.referencia, m.botica_id, b.nombre AS botica_nombre, l.numero AS lote, u.nombre AS usuario
         FROM movimientos m JOIN boticas b ON b.id = m.botica_id JOIN lotes l ON l.id = m.lote_id JOIN usuarios u ON u.id = m.usuario_id
        WHERE m.producto_id = $1 AND m.botica_id = ANY($2) ORDER BY m.fecha DESC, m.id DESC LIMIT 60`,
      [p.id, ids],
    )
    return {
      producto: productoDTO(p, esAdmin),
      lotes: lotes.map((l) => loteDTO(l, esAdmin)),
      kardex: kardex.map((m) => ({
        id: m.id, fecha: m.fecha, tipo: m.tipo, cantidad: m.cantidad, referencia: m.referencia,
        boticaId: m.botica_id, boticaNombre: m.botica_nombre, lote: m.lote, usuario: m.usuario,
      })),
    }
  })

  app.get('/vencimientos', { onRequest: NEGOCIO }, async (req) => {
    const esAdmin = req.user.rol === 'admin'
    const ids = await alcance(req, req.query.botica)
    const filas = await many(
      `SELECT l.*, b.nombre AS botica_nombre, p.* , l.id AS lote_id, l.cantidad AS lote_cantidad, l.costo_unidad AS lote_costo
         FROM lotes l JOIN productos p ON p.id = l.producto_id JOIN boticas b ON b.id = l.botica_id
        WHERE l.botica_id = ANY($1) AND l.cantidad > 0 AND l.vencimiento <= current_date + 90
        ORDER BY l.vencimiento`,
      [ids],
    )
    return filas.map((f) => ({
      loteId: f.lote_id, numero: f.numero, vencimiento: f.vencimiento, cantidad: f.lote_cantidad, boticaId: f.botica_id, boticaNombre: f.botica_nombre,
      producto: productoDTO({ ...f, id: f.producto_id }, esAdmin),
      valorCosto: esAdmin ? r2(f.lote_cantidad * (f.lote_costo ?? 0)) : undefined,
    }))
  })

  /** Lotes de un producto en la sede donde se opera (conteo, mermas) */
  app.get('/lotes', { onRequest: NEGOCIO }, async (req) => {
    const boticaId = await sedeOperacion(req, req.query.botica)
    const filas = await many(
      'SELECT * FROM lotes WHERE producto_id = $1 AND botica_id = $2 AND cantidad > 0 ORDER BY vencimiento, id',
      [Number(req.query.producto), boticaId],
    )
    return filas.map((l) => loteDTO(l, req.user.rol === 'admin'))
  })

  // ---------- Ingreso de mercadería (compra) ----------
  app.post('/compras', {
    onRequest: NEGOCIO,
    schema: {
      body: {
        type: 'object', required: ['documento', 'items'],
        properties: {
          boticaId: { type: ['integer', 'null'] },
          proveedorId: { type: ['integer', 'null'] }, // opcional: por ahora la compra se identifica por sede + N° de factura
          documento: { type: 'string', minLength: 3, maxLength: 30 },
          items: {
            type: 'array', minItems: 1, maxItems: 200,
            items: {
              type: 'object', required: ['productoId', 'presentacion', 'cantidad', 'lote', 'vencimiento'],
              properties: {
                productoId: { type: 'integer' },
                presentacion: { type: 'string', enum: ['unidad', 'blister', 'caja'] },
                cantidad: { type: 'integer', minimum: 1, maximum: 100000 },
                lote: { type: 'string', minLength: 1, maxLength: 30 },
                vencimiento: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
                costoTotal: { type: ['number', 'null'], minimum: 0 },
              },
            },
          },
        },
      },
    },
  }, async (req) => {
    const boticaId = await sedeOperacion(req, req.body.boticaId)
    let prov = null
    if (req.body.proveedorId) {
      prov = await one('SELECT id, nombre FROM proveedores WHERE id = $1', [req.body.proveedorId])
      if (!prov) throw fallo('Proveedor inválido')
    }
    const { hoy } = await one('SELECT current_date::text AS hoy')
    const documento = req.body.documento.trim().toUpperCase()
    const referencia = `Factura ${documento}${prov ? ` · ${prov.nombre}` : ''}`
    return tx(async (t) => {
      const repetida = await t.one('SELECT id FROM compras WHERE documento = $1 AND botica_id = $2', [documento, boticaId])
      if (repetida) throw fallo(`La factura ${documento} ya fue ingresada en esta sede`, 409)
      const c = await t.one(
        'INSERT INTO compras (botica_id, proveedor_id, documento, usuario_id) VALUES ($1,$2,$3,$4) RETURNING id',
        [boticaId, prov?.id ?? null, documento, req.user.id],
      )
      let unidadesTotal = 0
      let total = 0
      for (const it of req.body.items) {
        if (it.vencimiento <= hoy) throw fallo(`El lote ${it.lote} ya está vencido: no se puede ingresar`)
        const p = await t.one('SELECT * FROM productos WHERE id = $1 AND activo', [it.productoId])
        if (!p) throw fallo('Producto inválido')
        const unidades = unidadesDe(p, it.presentacion, it.cantidad)
        const costoUnidad = it.costoTotal ? Math.round((it.costoTotal / unidades) * 10000) / 10000 : p.costo_unidad
        const loteId = await ingresarLote(t, {
          productoId: p.id, boticaId, numero: it.lote.trim().toUpperCase(), vencimiento: it.vencimiento, costoUnidad,
          unidades, tipo: 'compra', usuarioId: req.user.id, referencia, refTabla: 'compras', refId: c.id,
        })
        if (it.costoTotal) await t.q('UPDATE productos SET costo_unidad = $2 WHERE id = $1', [p.id, costoUnidad])
        await t.q(
          'INSERT INTO compra_items (compra_id, producto_id, lote_id, presentacion, cantidad, unidades, costo_total) VALUES ($1,$2,$3,$4,$5,$6,$7)',
          [c.id, p.id, loteId, it.presentacion, it.cantidad, unidades, it.costoTotal ?? null],
        )
        unidadesTotal += unidades
        total += it.costoTotal ?? 0
      }
      total = r2(total)
      await t.q('UPDATE compras SET total = $2 WHERE id = $1', [c.id, total])
      if (total > 0) {
        await asiento(t, { botica: boticaId, tipo: 'egreso', categoria: 'compra', descripcion: referencia, monto: total, refTabla: 'compras', refId: c.id, usuarioId: req.user.id })
      }
      await auditar(req, 'COMPRA_INGRESO', { entidad: 'compra', entidadId: c.id, boticaId, detalle: { documento, ...(prov ? { proveedor: prov.nombre } : {}), items: req.body.items.length, unidades: unidadesTotal, total } }, t)
      return { productos: req.body.items.length, unidades: unidadesTotal, referencia }
    })
  })

  // ---------- Conteo físico: corrige el stock y deja el ajuste en kardex ----------
  app.post('/conteos', {
    onRequest: NEGOCIO,
    schema: {
      body: {
        type: 'object', required: ['productoId', 'conteos'],
        properties: {
          boticaId: { type: ['integer', 'null'] },
          productoId: { type: 'integer' },
          observacion: { type: 'string', maxLength: 200 },
          conteos: { type: 'array', minItems: 1, items: { type: 'object', required: ['loteId', 'contado'], properties: { loteId: { type: 'integer' }, contado: { type: 'integer', minimum: 0 } } } },
        },
      },
    },
  }, async (req) => {
    const boticaId = await sedeOperacion(req, req.body.boticaId)
    const obs = (req.body.observacion ?? '').trim()
    return tx(async (t) => {
      let ajustes = 0
      let diferenciaTotal = 0
      const detalle = []
      for (const c of req.body.conteos) {
        const l = await t.one('SELECT * FROM lotes WHERE id = $1 AND botica_id = $2 AND producto_id = $3 FOR UPDATE', [c.loteId, boticaId, req.body.productoId])
        if (!l) continue
        const dif = c.contado - l.cantidad
        if (dif === 0) continue
        if (!obs) throw fallo('Indique el motivo de la diferencia')
        await t.q('UPDATE lotes SET cantidad = $2 WHERE id = $1', [l.id, c.contado])
        await t.q(
          `INSERT INTO movimientos (producto_id, botica_id, lote_id, tipo, cantidad, costo_unidad, usuario_id, referencia, ref_tabla)
           VALUES ($1,$2,$3,'ajuste',$4,$5,$6,$7,'conteo')`,
          [l.producto_id, boticaId, l.id, dif, l.costo_unidad, req.user.id, `Conteo físico · ${obs}`],
        )
        ajustes++
        diferenciaTotal += dif
        detalle.push({ lote: l.numero, sistema: l.cantidad, contado: c.contado, diferencia: dif })
      }
      if (ajustes) {
        await auditar(req, 'AJUSTE_CONTEO', { entidad: 'producto', entidadId: req.body.productoId, boticaId, detalle: { observacion: obs, lotes: detalle } }, t)
      }
      return { ajustes, diferenciaTotal }
    })
  })

  // ---------- Merma / baja (vencido, roto, robo…) ----------
  app.post('/mermas', {
    onRequest: NEGOCIO,
    schema: {
      body: {
        type: 'object', required: ['loteId', 'unidades', 'motivo'],
        properties: {
          boticaId: { type: ['integer', 'null'] },
          loteId: { type: 'integer' },
          unidades: { type: 'integer', minimum: 1 },
          motivo: { type: 'string', enum: ['vencido', 'roto', 'robo', 'devolucion_proveedor', 'otro'] },
          observacion: { type: 'string', maxLength: 200 },
        },
      },
    },
  }, async (req) => {
    const boticaId = await sedeOperacion(req, req.body.boticaId)
    return tx(async (t) => {
      const l = await t.one(
        'SELECT l.*, p.nombre FROM lotes l JOIN productos p ON p.id = l.producto_id WHERE l.id = $1 AND l.botica_id = $2 FOR UPDATE OF l',
        [req.body.loteId, boticaId],
      )
      if (!l) throw fallo('Lote no encontrado en la sede', 404)
      if (req.body.unidades > l.cantidad) throw fallo(`El lote solo tiene ${l.cantidad} und`)
      await t.q('UPDATE lotes SET cantidad = cantidad - $2 WHERE id = $1', [l.id, req.body.unidades])
      const ref = `Baja: ${req.body.motivo.replace('_', ' ')}${req.body.observacion ? ' · ' + req.body.observacion.trim() : ''}`
      await t.q(
        `INSERT INTO movimientos (producto_id, botica_id, lote_id, tipo, cantidad, costo_unidad, usuario_id, referencia, ref_tabla)
         VALUES ($1,$2,$3,'merma',$4,$5,$6,$7,'merma')`,
        [l.producto_id, boticaId, l.id, -req.body.unidades, l.costo_unidad, req.user.id, ref],
      )
      await auditar(req, 'MERMA', {
        entidad: 'lote', entidadId: l.id, boticaId,
        detalle: { producto: l.nombre, lote: l.numero, unidades: req.body.unidades, motivo: req.body.motivo, observacion: req.body.observacion, valorCosto: r2(req.body.unidades * (l.costo_unidad ?? 0)) },
      }, t)
      return { ok: true }
    })
  })
}
