import { query } from './db.js'

/**
 * Registra una acción en la auditoría. Si se pasa `t` (transacción), queda dentro de ella:
 * si la operación falla, tampoco queda el registro.
 */
export async function auditar(req, accion, { entidad = null, entidadId = null, detalle = null, boticaId = null, usuario = null } = {}, t = null) {
  const u = usuario ?? req.user ?? null
  const sql = `INSERT INTO auditoria (usuario_id, usuario_nombre, rol, botica_id, accion, entidad, entidad_id, detalle, ip)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`
  const params = [
    u?.id ?? null, u?.nombre ?? null, u?.rol ?? null, boticaId ?? u?.boticaId ?? null,
    accion, entidad, entidadId == null ? null : String(entidadId), detalle ? JSON.stringify(detalle) : null, req.ip,
  ]
  if (t) await t.q(sql, params)
  else await query(sql, params).catch((e) => req.log.error(e, 'auditoria'))
}
