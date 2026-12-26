import { useCallback, useEffect, useState } from 'react'

export function useDatos<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cargar = useCallback(() => {
    setCargando(true)
    fn().then((d) => { setData(d); setError(null) }).catch((e: Error) => setError(e.message)).finally(() => setCargando(false))
  }, deps)
  useEffect(() => { cargar() }, [cargar])
  return { data, error, cargando, recargar: cargar }
}
