// Crea las tablas en la base indicada por DATABASE_URL (Railway o local).
//   npm run db:init          → solo esquema + datos iniciales (usuarios, sedes, catálogo)
//   npm run db:demo          → además carga stock de prueba (NO usar en producción con datos reales)
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import pg from 'pg'

// En local toma DATABASE_URL de backend/.env (en Railway ya viene en las variables)
if (!process.env.DATABASE_URL) {
  try { process.loadEnvFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.env')) } catch { /* sin .env */ }
}
const url = process.env.DATABASE_URL
if (!url) {
  console.error('Defina DATABASE_URL (Railway → Postgres → Connect → "Public Network" URL)')
  process.exit(1)
}
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'database')
const local = /localhost|127\.0\.0\.1|\.railway\.internal/.test(url)
const client = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } })
await client.connect()
try {
  const archivos = ['schema.sql', ...(process.argv.includes('--demo') ? ['seed_demo.sql'] : [])]
  for (const f of archivos) {
    await client.query(await readFile(path.join(dir, f), 'utf8'))
    console.log(`✓ ${f}`)
  }
} catch (e) {
  console.error('✗ Error:', e.message)
  process.exitCode = 1
} finally {
  await client.end()
}
