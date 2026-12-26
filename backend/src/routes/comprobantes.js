// Comprobantes electrónicos (boleta / factura).
// FACTURACION_MODO=simulado: numera y "acepta" localmente, con las mismas reglas que el billing-service.
// Al conectar el servicio real, solo cambia enviarASunat(); la API key queda aquí en el servidor, nunca en el navegador.
import { many, one, siguiente, tx } from '../db.js'
import { auditar } from '../auditoria.js'
import { alcance, NEGOCIO, SOLO_VENDEDORA } from '../auth.js'
import { fallo, r2 } from '../util.js'

const IGV = 0.18
const MAX_BOLETA_ANONIMA = 700

const dto = (d) => ({
  id: d.id, ventaId: d.venta_id, ventaNumero: d.venta_numero, boticaId: d.botica_id, boticaNombre: d.botica_nombre,
  tipo: d.tipo, numero: d.numero, fecha: d.fecha, estado: d.estado, sunatDescripcion: d.sunat_descripcion, intentos: d.intentos,
  cliente: { tipoDoc: d.cliente_tipo_doc, numeroDoc: d.cliente_num_doc, nombre: d.cliente_nombre },
  gravado: d.gravado, exonerado: d.exonerado, inafecto: d.inafecto, igv: d.igv, total: d.total, reemplaza: d.reemplaza_id,
})

const SELECT = `SELECT c.*, v.numero AS venta_numero, b.nombre AS botica_nombre FROM comprobantes c
                  JOIN ventas v ON v.id = c.venta_id JOIN boticas b ON b.id = c.botica_id`

async function lineasDe(ventaIds) {
  if (!ventaIds.length) return new Map()
  const filas = await many(
    `SELECT vi.venta_id, p.nombre || ' ' || p.concentracion AS descripcion, vi.presentacion, vi.cantidad, vi.precio_unitario AS precio,
            vi.total AS subtotal, p.afectacion
       FROM venta_items vi JOIN productos p ON p.id = vi.producto_id WHERE vi.venta_id = ANY($1) ORDER BY vi.id`,
    [ventaIds],
  )
  const m = new Map()
  for (const f of filas) m.set(f.venta_id, [...(m.get(f.venta_id) ?? []), { ...f, descripcion: f.descripcion.trim() }])
  return m
}

function totales(lineas, total) {
  let gravado = 0, exonerado = 0, inafecto = 0, igv = 0
  for (const l of lineas) {
    if (l.afectacion === 'gravado') { const base = r2(l.subtotal / (1 + IGV)); gravado += base; igv += r2(l.subtotal - base) }
    else if (l.afectacion === 'exonerado') exonerado += l.subtotal
    else inafecto += l.subtotal
  }
  return { gravado: r2(gravado), exonerado: r2(exonerado), inafecto: r2(inafecto), igv: r2(igv), total: r2(total) }
}

function validarCliente(tipo, c, total) {
  if (tipo === 'FACTURA') {
    if (c.tipoDoc !== 'RUC') return 'La factura solo se emite a un RUC. Para DNI emita una boleta.'
    if (!/^\d{11}$/.test(c.numeroDoc)) return 'El RUC debe tener 11 dígitos.'
    if (c.nombre.length < 3) return 'Indique la razón social del cliente.'
    return null
  }
  if (c.tipoDoc === 'SIN_DOCUMENTO') return total > MAX_BOLETA_ANONIMA ? `La venta supera S/ ${MAX_BOLETA_ANONIMA}: la boleta debe llevar DNI y nombre del cliente.` : null
  if (c.tipoDoc === 'DNI') {
    if (!/^\d{8}$/.test(c.numeroDoc)) return 'El DNI debe tener 8 dígitos.'
    if (c.nombre.length < 3) return 'Indique el nombre del cliente.'
  }
  if (c.tipoDoc === 'RUC') return 'Para un RUC emita una factura.'
  return null
}

/** Simulación de SUNAT. Con el billing-service real se reemplaza por POST /v1/documents/{id}/send */
async function enviarASunat(d) {
  if (process.env.FACTURACION_MODO !== 'simulado') {
    return { estado: 'FAILED', descripcion: 'Servicio de facturación no configurado. Avise a soporte.' }
  }
  if (d.tipo === 'FACTURA' && !/^(10|15|17|20)\d{9}$/.test(d.cliente_num_doc)) {
    return { estado: 'REJECTED', descripcion: 'El RUC del cliente no existe o no es válido en SUNAT. (simulado)' }
  }
  return { estado: 'ACCEPTED', descripcion: 'Aceptado por SUNAT (simulado).' }
}

async function enviar(req, id) {
  return tx(async (t) => {
    const d = await t.one('SELECT * FROM comprobantes WHERE id = $1 FOR UPDATE', [id])
    if (!d) throw fallo('Comprobante no encontrado', 404)
    if (req.user.rol === 'vendedora' && d.botica_id !== req.user.boticaId) throw fallo('Comprobante no encontrado', 404)
    if (d.estado === 'ACCEPTED' || d.estado === 'OBSERVED') throw fallo(`${d.numero} ya fue aceptado por SUNAT.`)
    if (d.estado === 'REJECTED') throw fallo(`SUNAT rechazó ${d.numero}. Corrija los datos y emita un comprobante nuevo.`)
    if (d.estado === 'VOIDED') throw fallo(`${d.numero} está anulado.`)
    const r = await enviarASunat(d)
    await t.q('UPDATE comprobantes SET estado = $2, sunat_descripcion = $3, intentos = intentos + 1 WHERE id = $1', [id, r.estado, r.descripcion])
    await auditar(req, 'COMPROBANTE_ENVIAR', { entidad: 'comprobante', entidadId: id, boticaId: d.botica_id, detalle: { numero: d.numero, estado: r.estado } }, t)
    return dto(await t.one(`${SELECT} WHERE c.id = $1`, [id]))
  })
}

export default async function comprobantesRoutes(app) {
  /** Ventas de los últimos 30 días sin comprobante vigente */
  app.get('/comprobantes/pendientes', { onRequest: NEGOCIO }, async (req) => {
    const ids = await alcance(req)
    const ventas = await many(
      `SELECT v.id, v.numero, v.fecha, v.total, v.medio_pago, v.botica_id, b.nombre AS botica_nombre
         FROM ventas v JOIN boticas b ON b.id = v.botica_id
        WHERE v.botica_id = ANY($1) AND NOT v.anulada AND v.total > 0 AND v.fecha >= current_date - 30
          AND NOT EXISTS (SELECT 1 FROM comprobantes c WHERE c.venta_id = v.id AND c.estado NOT IN ('REJECTED','VOIDED'))
        ORDER BY v.fecha DESC LIMIT 300`,
      [ids],
    )
    const lineas = await lineasDe(ventas.map((v) => v.id))
    const rechazados = ventas.length
      ? await many(`${SELECT} WHERE c.venta_id = ANY($1) AND c.estado = 'REJECTED' ORDER BY c.id DESC`, [ventas.map((v) => v.id)])
      : []
    return ventas.map((v) => {
      const rech = rechazados.find((r) => r.venta_id === v.id)
      return {
        venta: { id: v.id, numero: v.numero, fecha: v.fecha, total: v.total, medioPago: v.medio_pago, boticaId: v.botica_id },
        boticaNombre: v.botica_nombre,
        lineas: lineas.get(v.id) ?? [],
        rechazado: rech ? dto(rech) : null,
      }
    })
  })

  app.get('/comprobantes', { onRequest: NEGOCIO }, async (req) => {
    const ids = await alcance(req)
    return (await many(`${SELECT} WHERE c.botica_id = ANY($1) ORDER BY c.fecha DESC LIMIT 300`, [ids])).map(dto)
  })

  /** Rechazados (sin reemplazo) o con fallo de envío: requieren acción */
  app.get('/comprobantes/atencion', { onRequest: NEGOCIO }, async (req) => {
    const ids = await alcance(req)
    return (await many(
      `${SELECT} WHERE c.botica_id = ANY($1) AND c.estado IN ('FAILED','PENDING','REJECTED')
         AND NOT EXISTS (SELECT 1 FROM comprobantes r WHERE r.reemplaza_id = c.id) ORDER BY c.fecha DESC`,
      [ids],
    )).map(dto)
  })

  app.post('/comprobantes', {
    onRequest: SOLO_VENDEDORA,
    schema: {
      body: {
        type: 'object', required: ['ventaId', 'tipo', 'cliente'],
        properties: {
          ventaId: { type: 'integer' },
          tipo: { type: 'string', enum: ['BOLETA', 'FACTURA'] },
          enviar: { type: 'boolean' },
          cliente: {
            type: 'object', required: ['tipoDoc'],
            properties: { tipoDoc: { type: 'string', enum: ['DNI', 'RUC', 'SIN_DOCUMENTO'] }, numeroDoc: { type: 'string', maxLength: 11 }, nombre: { type: 'string', maxLength: 150 } },
          },
        },
      },
    },
  }, async (req) => {
    const u = req.user
    const b = req.body
    const id = await tx(async (t) => {
      const v = await t.one(
        `SELECT v.*, bo.serie_boleta, bo.serie_factura FROM ventas v JOIN boticas bo ON bo.id = v.botica_id WHERE v.id = $1 FOR UPDATE OF v`,
        [b.ventaId],
      )
      if (!v || v.botica_id !== u.boticaId) throw fallo('La venta no existe o no tiene acceso a ella.', 404)
      if (v.anulada) throw fallo('La venta está anulada.')
      const vig = await t.one(`SELECT numero FROM comprobantes WHERE venta_id = $1 AND estado NOT IN ('REJECTED','VOIDED')`, [v.id])
      if (vig) throw fallo(`La venta ${v.numero} ya tiene el comprobante ${vig.numero}.`)
      const lineas = (await lineasDe([v.id])).get(v.id) ?? []
      const tot = totales(lineas, v.total)
      if (tot.total <= 0) throw fallo('La venta no tiene monto cobrado.')
      const nombre = (b.cliente.nombre ?? '').trim().toUpperCase()
      const cliente = b.cliente.tipoDoc === 'SIN_DOCUMENTO'
        ? { tipoDoc: 'SIN_DOCUMENTO', numeroDoc: '-', nombre: nombre || 'CLIENTES VARIOS' }
        : { tipoDoc: b.cliente.tipoDoc, numeroDoc: (b.cliente.numeroDoc ?? '').trim(), nombre }
      const err = validarCliente(b.tipo, cliente, tot.total)
      if (err) throw fallo(err)
      const serie = b.tipo === 'BOLETA' ? v.serie_boleta : v.serie_factura
      const n = await siguiente(t, serie)
      const numero = `${serie}-${String(n).padStart(8, '0')}`
      const rech = await t.one(`SELECT id FROM comprobantes WHERE venta_id = $1 AND estado = 'REJECTED' ORDER BY id DESC LIMIT 1`, [v.id])
      const c = await t.one(
        `INSERT INTO comprobantes (venta_id, botica_id, tipo, numero, cliente_tipo_doc, cliente_num_doc, cliente_nombre,
                                   gravado, exonerado, inafecto, igv, total, reemplaza_id, usuario_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
        [v.id, v.botica_id, b.tipo, numero, cliente.tipoDoc, cliente.numeroDoc, cliente.nombre, tot.gravado, tot.exonerado, tot.inafecto, tot.igv, tot.total, rech?.id ?? null, u.id],
      )
      await auditar(req, 'COMPROBANTE_EMITIR', { entidad: 'comprobante', entidadId: c.id, detalle: { numero, venta: v.numero, cliente } }, t)
      return c.id
    })
    if (b.enviar) return enviar(req, id)
    return dto(await one(`${SELECT} WHERE c.id = $1`, [id]))
  })

  app.post('/comprobantes/:id/enviar', { onRequest: SOLO_VENDEDORA }, async (req) => enviar(req, Number(req.params.id)))
}
