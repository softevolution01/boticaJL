import colors from 'tailwindcss/colors'
import plugin from 'tailwindcss/plugin'

/**
 * Un solo tema, de colores neutros, pensado para usarse todo el día:
 *  - fondo gris cálido y tarjetas marfil (sin blanco puro: no deslumbra de día)
 *  - texto gris carbón en lugar de negro (menos contraste duro: no cansa de noche)
 *  - verde de marca sobrio solo para botones y acentos
 * Todos los colores son variables CSS, así que se ajustan aquí sin tocar pantallas.
 */
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]
const ESTADO = ['emerald', 'red', 'amber', 'sky', 'violet', 'rose', 'teal']

// Gris cálido neutro (reemplaza al gris azulado por defecto)
const neutro = {
  50: '#efeeeb', 100: '#e7e5e1', 200: '#dad8d3', 300: '#c4c1bb', 400: '#a29f98', 500: '#7d7a74',
  600: '#5f5c57', 700: '#4a4844', 800: '#36342f', 900: '#2a2825', 950: '#1c1b19',
}
// Verde de marca, algo apagado para que no brille
const marca = {
  50: '#e9f2ee', 100: '#d5e7df', 200: '#b0d1c3', 300: '#82b4a0', 400: '#55947d', 500: '#3b7d66',
  600: '#2f6d58', 700: '#285e4c', 800: '#224f40', 900: '#1d4236', 950: '#11281f',
}

const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16)
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`
}
const vars = (nombre, paleta) => Object.fromEntries(SHADES.map((s) => [`--${nombre}-${s}`, rgb(paleta[s])]))
const usar = (nombre) => Object.fromEntries(SHADES.map((s) => [s, `rgb(var(--${nombre}-${s}) / <alpha-value>)`]))

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        slate: usar('slate'),
        marca: usar('marca'),
        ...Object.fromEntries(ESTADO.map((p) => [p, usar(p)])),
      },
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
      // Pantallas bajas: el menú se compacta para entrar sin desplazarse
      screens: { bajo: { raw: '(max-height: 620px)' }, enano: { raw: '(max-height: 520px)' }, acostado: { raw: '(max-height: 460px)' } },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({
        ':root': {
          ...vars('slate', neutro),
          ...vars('marca', marca),
          ...Object.assign({}, ...ESTADO.map((p) => vars(p, colors[p]))),
          '--fondo': rgb('#e6e4df'),
          '--tarjeta': rgb('#f3f2ee'),
          '--texto': rgb('#2a2825'),
          'color-scheme': 'light',
        },
      })
    }),
  ],
}
