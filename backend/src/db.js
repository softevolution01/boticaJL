import pg from 'pg'

// Tipos: numeric → number, bigint/count → number, date → 'YYYY-MM-DD',
// timestamptz → ISO con la zona de Lima ('2026-12-24T15:30:00-05:00') para que el
// frontend nunca "salte" de día por UTC.
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)))
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)))
pg.types.setTypeParser(1082, (v) => v)
pg.types.setTypeParser(1184, (v) => {
  if (v === null) return null
  const s = v.replace(' ', 'T')
  return /[+-]\d\d$/.test(s) ? s + ':00' : s
})

const url = process.env.DATABASE_URL
if (!url) throw new Error('Falta la variable DATABASE_URL')

// Railway exige SSL desde fuera de su red privada; dentro (postgres.railway.internal) no.
const local = /localhost|127\.0\.0\.1|\.railway\.internal/.test(url)

export const pool = new pg.Pool({
  connectionString: url,
  ssl: local || process.env.PGSSL === 'off' ? false : { rejectUnauthorized: false },
  max: Number(process.env.PG_POOL_MAX ?? 5), // pocas conexiones: Railway cobra por uso
  idleTimeoutMillis: 30_000,
  options: '-c timezone=America/Lima',
})

export const query = (text, params) => pool.query(text, params)
export const one = async (text, params) => (await pool.query(text, params)).rows[0] ?? null
export const many = async (text, params) => (await pool.query(text, params)).rows

/** Ejecuta fn dentro de una transacción. Si algo falla, no se guarda nada. */
export async function tx(fn) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const r = await fn({
      q: (t, p) => client.query(t, p),
      one: async (t, p) => (await client.query(t, p)).rows[0] ?? null,
      many: async (t, p) => (await client.query(t, p)).rows,
    })
    await client.query('COMMIT')
    return r
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    client.release()
  }
}

/** Toma el siguiente número de una serie (bloquea la fila hasta el fin de la transacción). */
export async function siguiente(t, clave) {
  const r = await t.one(
    `INSERT INTO correlativos (clave, ultimo) VALUES ($1, 1)
     ON CONFLICT (clave) DO UPDATE SET ultimo = correlativos.ultimo + 1
     RETURNING ultimo`,
    [clave],
  )
  return r.ultimo
}
