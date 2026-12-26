import Fastify from 'fastify'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import jwt from '@fastify/jwt'
import rateLimit from '@fastify/rate-limit'
import { pool } from './db.js'
import { autenticar } from './auth.js'
import { HttpError } from './util.js'
import authRoutes, { loginRoutes } from './routes/auth.js'
import adminRoutes from './routes/administracion.js'
import productosRoutes from './routes/productos.js'
import stockRoutes from './routes/stock.js'
import cajaRoutes from './routes/caja.js'
import ventasRoutes from './routes/ventas.js'
import trasladosRoutes from './routes/traslados.js'
import contabilidadRoutes from './routes/contabilidad.js'
import auditoriaRoutes from './routes/auditoria.js'
import comprobantesRoutes from './routes/comprobantes.js'

const secreto = process.env.JWT_SECRET
if (!secreto || secreto.length < 32) throw new Error('JWT_SECRET debe tener al menos 32 caracteres')

const app = Fastify({
  logger: { level: process.env.LOG_LEVEL ?? 'info' },
  trustProxy: true, // Railway está detrás de un proxy: la IP real viene en X-Forwarded-For
  bodyLimit: 512 * 1024,
})

await app.register(helmet, { contentSecurityPolicy: false }) // API JSON: sin HTML que proteger
await app.register(cors, {
  origin: (process.env.CORS_ORIGIN ?? 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
})
await app.register(rateLimit, { max: 300, timeWindow: '1 minute' })
await app.register(jwt, { secret: secreto, sign: { expiresIn: process.env.JWT_EXPIRA ?? '12h' } })

app.setErrorHandler((err, req, reply) => {
  if (err instanceof HttpError) return reply.code(err.statusCode).send({ error: err.message })
  if (err.validation) return reply.code(400).send({ error: 'Datos incompletos o inválidos: ' + err.message })
  if (err.statusCode === 429) return reply.code(429).send({ error: 'Demasiados intentos. Espere un momento.' })
  // Errores de la base que protegen la integridad
  if (err.code === '23514' && /cantidad/.test(err.constraint ?? err.message)) return reply.code(409).send({ error: 'Stock insuficiente: otro usuario acaba de vender o mover ese producto. Revise y vuelva a intentar.' })
  if (err.code === '22P02' || err.code === '22003') return reply.code(400).send({ error: 'Dato inválido en la petición' })
  if (err.code === '23505') {
    if (err.constraint === 'una_caja_abierta_por_sede') return reply.code(409).send({ error: 'Ya hay una caja abierta en esta sede' })
    if (err.constraint === 'un_comprobante_vigente_por_venta') return reply.code(409).send({ error: 'Esa venta ya tiene un comprobante vigente' })
    return reply.code(409).send({ error: 'Ya existe un registro con esos datos' })
  }
  if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: err.message })
  req.log.error(err)
  return reply.code(500).send({ error: 'Error interno. Intente de nuevo; si persiste, avise a soporte.' })
})

app.get('/api/salud', async () => {
  await pool.query('SELECT 1')
  return { ok: true }
})

// Rutas públicas
await app.register(loginRoutes, { prefix: '/api' })

// Rutas protegidas: todas exigen sesión válida
await app.register(async (privado) => {
  privado.addHook('onRequest', autenticar)
  // Clave temporal: hasta cambiarla solo puede usar /auth/*
  privado.addHook('preHandler', async (req) => {
    if (req.user.debeCambiarClave && !req.routeOptions.url.startsWith('/api/auth/')) {
      throw new HttpError(403, 'Debe cambiar su contraseña temporal antes de continuar')
    }
  })
  await privado.register(authRoutes)
  await privado.register(adminRoutes)
  await privado.register(productosRoutes)
  await privado.register(stockRoutes)
  await privado.register(cajaRoutes)
  await privado.register(ventasRoutes)
  await privado.register(trasladosRoutes)
  await privado.register(contabilidadRoutes)
  await privado.register(auditoriaRoutes)
  await privado.register(comprobantesRoutes)
}, { prefix: '/api' })

const port = Number(process.env.PORT ?? 3000)
try {
  await app.listen({ port, host: '0.0.0.0' })
} catch (e) {
  app.log.error(e)
  process.exit(1)
}

for (const s of ['SIGTERM', 'SIGINT']) {
  process.on(s, async () => {
    await app.close()
    await pool.end()
    process.exit(0)
  })
}
