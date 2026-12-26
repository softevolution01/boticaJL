// Traslados entre sedes.
//  1) La sede ORIGEN registra la salida (hora de salida): el stock sale de sus lotes (FEFO) y queda "en tránsito".
//  2) La sede DESTINO lo ve en "Por recibir" y confirma el ingreso (hora de ingreso), indicando lo que realmente llegó.
//     Los lotes se crean/suman en destino con el mismo número, vencimiento y costo.
//  3) Si el destino lo rechaza, o el origen lo anula antes de que llegue, el stock vuelve a los lotes de origen.
// Funciona con cualquier número de sedes.
import { many, one, siguiente, tx } from '../db.js'
import { auditar } from '../auditoria.js'
import { alcance, NEGOCIO, sedeOperacion, SOLO_VENDEDORA } from '../auth.js'
import { descontarFEFO, devolverALote, ingresarLote } from '../inventario.js'
import { fallo, unidadesDe } from '../util.js'

const SELECT = `SELECT t.*, bo.nombre AS origen_nombre, bd.nombre AS destino_nombre,
                       ue.nombre AS usuario_envia, ur.nombre AS usuario_recibe,
                       (SELECT count(*)::int FROM traslado_items i WHERE i.traslado_id = t.id) AS num_items,
                       (SELECT COALESCE(sum(i.unidades_enviadas),0)::int FROM traslado_items i WHERE i.traslado_id = t.id) AS unidades
                  FROM traslados t
                  JOIN boticas bo ON bo.id = t.origen_id JOIN boticas bd ON bd.id = t.destino_id
                  JOIN usuarios ue ON ue.id = t.usuario_envia_id LEFT JOIN usuarios ur ON ur.id = t.usuario_recibe_id`

const dto = (t) => ({
  id: t.id, numero: t.numero, estado: t.estado,
  origenId: t.origen_id, origenNombre: t.origen_nombre, destinoId: t.destino_id, destinoNombre: t.destino_nombre,
  usuarioEnvia: t.usuario_envia, fechaSalida: t.fecha_salida, observacionEnvio: t.observacion_envio,
  usuarioRecibe: t.usuario_recibe, fechaIngreso: t.fecha_ingreso, observacionRecepcion: t.observacion_recepcion,
  numItems: t.num_items, unidades: t.unidades,
})

async function detalle(id) {
  const t = await one(`${SELECT} WHERE t.id = $1`, [id])
  if (!t) return null
  const items = await many(
    `SELECT i.*, p.nombre, p.concentracion, p.unidades_por_blister, p.blisters_por_caja,
            COALESCE(json_agg(json_build_object('numero', l.numero_lote, 'vencimiento', l.vencimiento, 'unidades', l.unidades, 'recibidas', l.unidades_recibidas) ORDER BY l.vencimiento)
                     FILTER (WHERE l.id IS NOT NULL), '[]') AS lotes
       FROM traslado_items i JOIN productos p ON p.id = i.producto_id LEFT JOIN traslado_item_lotes l ON l.traslado_item_id = i.id
      WHERE i.traslado_id = $1 GROUP BY i.id, p.id ORDER BY i.id`,
    [id],
  )
  return {
    ...dto(t),
    items: items.map((i) => ({
      id: i.id, productoId: i.producto_id, producto: `${i.nombre} ${i.concentracion}`.trim(),
      presentacion: i.presentacion, cantidad: i.cantidad, unidadesEnviadas: i.unidades_enviadas, unidadesRecibidas: i.unidades_recibidas,
      unidadesPorBlister: i.unidades_por_blister, blistersPorCaja: i.blisters_por_caja, lotes: i.lotes,
    })),
  }
}

/** Devuelve todo lo enviado a los lotes de origen (rechazo o anulación) */
async function devolverOrigen(t, tr, usuarioId, motivo) {
  const lotes = await t.many(
    `SELECT l.lote_origen_id, l.unidades FROM traslado_item_lotes l JOIN traslado_items i ON i.id = l.traslado_item_id WHERE i.traslado_id = $1`,
    [tr.id],
  )
  for (const l of lotes) {
    await devolverALote(t, { loteId: l.lote_origen_id, unidades: l.unidades, tipo: 'traslado_devolucion', usuarioId, referencia: `${tr.numero} ${motivo}`, refTabla: 'traslados', refId: tr.id })
  }
}

export default async function trasladosRoutes(app) {
  /** Lista. vista = 'recibir' (pendientes hacia mi sede) | 'enviados' | 'todos' */
  app.get('/traslados', { onRequest: NEGOCIO }, async (req) => {
    const ids = await alcance(req, req.query.botica)
    const vista = req.query.vista ?? 'todos'
    const cond = {
      recibir: `t.destino_id = ANY($1) AND t.estado = 'en_transito'`,
      enviados: `t.origen_id = ANY($1)`,
      todos: `(t.origen_id = ANY($1) OR t.destino_id = ANY($1))`,
    }[vista]
    if (!cond) throw fallo('Vista inválida')
    const filas = await many(`${SELECT} WHERE ${cond} ORDER BY t.fecha_salida DESC LIMIT 200`, [ids])
    return filas.map(dto)
  })

  /** Para el aviso del menú: cuántos traslados esperan confirmación en mi sede */
  app.get('/traslados/pendientes', { onRequest: NEGOCIO }, async (req) => {
    const ids = await alcance(req)
    const r = await one(`SELECT count(*)::int AS n FROM traslados WHERE destino_id = ANY($1) AND estado = 'en_transito'`, [ids])
    return { porRecibir: r.n }
  })

  app.get('/traslados/:id', { onRequest: NEGOCIO }, async (req) => {
    const ids = await alcance(req)
    const d = await detalle(Number(req.params.id))
    if (!d || !(ids.includes(d.origenId) || ids.includes(d.destinoId))) throw fallo('Traslado no encontrado', 404)
    return d
  })

  // ---------- 1) Salida ----------
  // La vendedora envía desde su sede; la administradora (jefa) elige la sede de origen.
  app.post('/traslados', {
    onRequest: NEGOCIO,
    schema: {
      body: {
        type: 'object', required: ['destinoId', 'items'],
        properties: {
          origenId: { type: 'integer' },
          destinoId: { type: 'integer' },
          observacion: { type: 'string', maxLength: 200 },
          items: {
            type: 'array', minItems: 1, maxItems: 100,
            items: {
              type: 'object', required: ['productoId', 'presentacion', 'cantidad'],
              properties: { productoId: { type: 'integer' }, presentacion: { type: 'string', enum: ['unidad', 'blister', 'caja'] }, cantidad: { type: 'integer', minimum: 1, maximum: 100000 } },
            },
          },
        },
      },
    },
  }, async (req) => {
    const u = req.user
    const { n: activas } = await one('SELECT count(*)::int AS n FROM boticas WHERE activa')
    if (activas < 2) throw fallo('Los traslados se activan cuando hay más de una sede activa')
    const origenId = await sedeOperacion(req, req.body.origenId)
    const destino = await one('SELECT id, nombre FROM boticas WHERE id = $1 AND activa', [req.body.destinoId])
    if (!destino) throw fallo('Sede destino inválida')
    if (destino.id === origenId) throw fallo('El destino debe ser otra sede')
    const id = await tx(async (t) => {
      const n = await siguiente(t, 'TRASLADO')
      const numero = `TR-${String(n).padStart(6, '0')}`
      const tr = await t.one(
        `INSERT INTO traslados (numero, origen_id, destino_id, usuario_envia_id, observacion_envio) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        [numero, origenId, destino.id, u.id, (req.body.observacion ?? '').trim() || null],
      )
      const resumen = []
      for (const it of req.body.items) {
        const p = await t.one('SELECT * FROM productos WHERE id = $1 AND activo', [it.productoId])
        if (!p) throw fallo('Producto inválido')
        const unidades = unidadesDe(p, it.presentacion, it.cantidad)
        const ti = await t.one(
          'INSERT INTO traslado_items (traslado_id, producto_id, presentacion, cantidad, unidades_enviadas) VALUES ($1,$2,$3,$4,$5) RETURNING id',
          [tr.id, p.id, it.presentacion, it.cantidad, unidades],
        )
        const usados = await descontarFEFO(t, {
          productoId: p.id, boticaId: origenId, unidades, tipo: 'traslado_salida', usuarioId: u.id,
          referencia: `${numero} → ${destino.nombre}`, refTabla: 'traslados', refId: tr.id, nombre: p.nombre,
        })
        for (const l of usados) {
          await t.q(
            `INSERT INTO traslado_item_lotes (traslado_item_id, lote_origen_id, numero_lote, vencimiento, costo_unidad, unidades) VALUES ($1,$2,$3,$4,$5,$6)`,
            [ti.id, l.loteId, l.numero, l.vencimiento, l.costoUnidad, l.unidades],
          )
        }
        resumen.push({ producto: p.nombre, presentacion: it.presentacion, cantidad: it.cantidad, unidades })
      }
      await auditar(req, 'TRASLADO_ENVIAR', { entidad: 'traslado', entidadId: tr.id, detalle: { numero, destino: destino.nombre, items: resumen } }, t)
      return tr.id
    })
    return detalle(id)
  })

  // ---------- 2) Ingreso confirmado por la sede destino ----------
  app.post('/traslados/:id/recibir', {
    onRequest: SOLO_VENDEDORA,
    schema: {
      body: {
        type: 'object', required: ['items'],
        properties: {
          observacion: { type: 'string', maxLength: 200 },
          items: { type: 'array', items: { type: 'object', required: ['itemId', 'unidadesRecibidas'], properties: { itemId: { type: 'integer' }, unidadesRecibidas: { type: 'integer', minimum: 0 } } } },
        },
      },
    },
  }, async (req) => {
    const u = req.user
    const id = Number(req.params.id)
    await tx(async (t) => {
      const tr = await t.one('SELECT * FROM traslados WHERE id = $1 FOR UPDATE', [id])
      if (!tr || tr.destino_id !== u.boticaId) throw fallo('Traslado no encontrado para su sede', 404)
      if (tr.estado !== 'en_transito') throw fallo('Este traslado ya fue procesado')
      const items = await t.many('SELECT i.*, p.nombre FROM traslado_items i JOIN productos p ON p.id = i.producto_id WHERE i.traslado_id = $1 ORDER BY i.id', [id])
      const recibido = new Map(req.body.items.map((x) => [x.itemId, x.unidadesRecibidas]))
      let diferencia = false
      const faltantes = []
      for (const it of items) {
        const rec = recibido.has(it.id) ? recibido.get(it.id) : it.unidades_enviadas
        if (rec > it.unidades_enviadas) throw fallo(`${it.nombre}: no puede recibir más de lo enviado (${it.unidades_enviadas} und)`)
        if (rec < it.unidades_enviadas) {
          diferencia = true
          faltantes.push({ producto: it.nombre, enviadas: it.unidades_enviadas, recibidas: rec })
        }
        await t.q('UPDATE traslado_items SET unidades_recibidas = $2 WHERE id = $1', [it.id, rec])
        // Lo recibido se asigna a los lotes en orden de vencimiento
        let pendiente = rec
        const lotes = await t.many('SELECT * FROM traslado_item_lotes WHERE traslado_item_id = $1 ORDER BY vencimiento, id', [it.id])
        for (const l of lotes) {
          const toma = Math.min(l.unidades, pendiente)
          pendiente -= toma
          let loteDestino = null
          if (toma > 0) {
            loteDestino = await ingresarLote(t, {
              productoId: it.producto_id, boticaId: u.boticaId, numero: l.numero_lote, vencimiento: l.vencimiento, costoUnidad: l.costo_unidad,
              unidades: toma, tipo: 'traslado_ingreso', usuarioId: u.id, referencia: `${tr.numero} recibido`, refTabla: 'traslados', refId: tr.id,
            })
          }
          await t.q('UPDATE traslado_item_lotes SET unidades_recibidas = $2, lote_destino_id = $3 WHERE id = $1', [l.id, toma, loteDestino])
        }
      }
      const obs = (req.body.observacion ?? '').trim()
      if (diferencia && !obs) throw fallo('Llegó menos de lo enviado: explique la diferencia en la observación')
      await t.q(
        `UPDATE traslados SET estado = $2, usuario_recibe_id = $3, fecha_ingreso = now(), observacion_recepcion = $4 WHERE id = $1`,
        [id, diferencia ? 'recibido_con_diferencia' : 'recibido', u.id, obs || null],
      )
      await auditar(req, diferencia ? 'TRASLADO_RECIBIR_DIFERENCIA' : 'TRASLADO_RECIBIR', {
        entidad: 'traslado', entidadId: id, detalle: { numero: tr.numero, ...(diferencia ? { faltantes, observacion: obs } : {}) },
      }, t)
    })
    return detalle(id)
  })

  app.post('/traslados/:id/rechazar', {
    onRequest: SOLO_VENDEDORA,
    schema: { body: { type: 'object', required: ['motivo'], properties: { motivo: { type: 'string', minLength: 5, maxLength: 200 } } } },
  }, async (req) => {
    const id = Number(req.params.id)
    await tx(async (t) => {
      const tr = await t.one('SELECT * FROM traslados WHERE id = $1 FOR UPDATE', [id])
      if (!tr || tr.destino_id !== req.user.boticaId) throw fallo('Traslado no encontrado para su sede', 404)
      if (tr.estado !== 'en_transito') throw fallo('Este traslado ya fue procesado')
      await devolverOrigen(t, tr, req.user.id, 'rechazado')
      await t.q(`UPDATE traslados SET estado = 'rechazado', usuario_recibe_id = $2, fecha_ingreso = now(), observacion_recepcion = $3 WHERE id = $1`, [id, req.user.id, req.body.motivo.trim()])
      await auditar(req, 'TRASLADO_RECHAZAR', { entidad: 'traslado', entidadId: id, detalle: { numero: tr.numero, motivo: req.body.motivo.trim() } }, t)
    })
    return detalle(id)
  })

  // Anula quien está en la sede de origen o la administradora
  app.post('/traslados/:id/anular', {
    onRequest: NEGOCIO,
    schema: { body: { type: 'object', required: ['motivo'], properties: { motivo: { type: 'string', minLength: 5, maxLength: 200 } } } },
  }, async (req) => {
    const id = Number(req.params.id)
    await tx(async (t) => {
      const tr = await t.one('SELECT * FROM traslados WHERE id = $1 FOR UPDATE', [id])
      if (!tr || (req.user.rol === 'vendedora' && tr.origen_id !== req.user.boticaId)) throw fallo('Traslado no encontrado para su sede', 404)
      if (tr.estado !== 'en_transito') throw fallo('Solo se anula un traslado que aún no fue recibido')
      await devolverOrigen(t, tr, req.user.id, 'anulado')
      await t.q(`UPDATE traslados SET estado = 'anulado', observacion_recepcion = $2 WHERE id = $1`, [id, (req.user.rol === 'admin' ? 'Anulado por administración: ' : 'Anulado por origen: ') + req.body.motivo.trim()])
      await auditar(req, 'TRASLADO_ANULAR', { entidad: 'traslado', entidadId: id, detalle: { numero: tr.numero, motivo: req.body.motivo.trim() } }, t)
    })
    return detalle(id)
  })
}

