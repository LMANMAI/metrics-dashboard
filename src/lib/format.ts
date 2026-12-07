/** Formato de números, duraciones y horas, en español de Argentina. */

const entero = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })
const unDecimal = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const dosDecimales = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 })

/** 1284 → "1.284"; 12940 → "12,9 mil"; 4200000 → "4,2 M". */
export function num(v: number): string {
  const a = Math.abs(v)
  if (a >= 1_000_000) return `${unDecimal.format(v / 1_000_000)} M`
  if (a >= 10_000) return `${unDecimal.format(v / 1000)} mil`
  if (a >= 100 || Number.isInteger(v)) return entero.format(v)
  if (a >= 10) return unDecimal.format(v)
  return dosDecimales.format(v)
}

/** Para ejes: sin decimales innecesarios y compacto desde 10.000. */
export function eje(v: number): string {
  const a = Math.abs(v)
  if (a >= 1_000_000) return `${dosDecimales.format(v / 1_000_000)} M`
  if (a >= 10_000) return `${dosDecimales.format(v / 1000)} mil`
  return dosDecimales.format(v)
}

/** Milisegundos legibles: "84 ms", "1,2 s", "2 min 5 s". */
export function ms(v: number): string {
  if (v < 1) return `${dosDecimales.format(v)} ms`
  if (v < 1000) return `${entero.format(v)} ms`
  if (v < 60_000) return `${unDecimal.format(v / 1000)} s`
  const min = Math.floor(v / 60_000)
  const s = Math.round((v % 60_000) / 1000)
  return s ? `${min} min ${s} s` : `${min} min`
}

/** Duración para las marcas de un eje: corta y sin mezclar unidades ("250 ms", "1,5 s", "2 min"). */
export function msEje(v: number): string {
  if (v < 1000) return `${dosDecimales.format(v)} ms`
  if (v < 60_000) return `${dosDecimales.format(v / 1000)} s`
  return `${dosDecimales.format(v / 60_000)} min`
}

export function pct(fraccion: number): string {
  const v = fraccion * 100
  if (v === 0) return '0 %'
  if (v < 0.1) return '< 0,1 %'
  return `${v < 10 ? unDecimal.format(v) : entero.format(v)} %`
}

export function megas(bytes: number): string {
  const mb = bytes / (1024 * 1024)
  return mb >= 1024 ? `${unDecimal.format(mb / 1024)} GB` : `${entero.format(mb)} MB`
}

/** "3 d 4 h", "2 h 10 min", "45 s". */
export function duracion(segundos: number): string {
  const s = Math.max(0, Math.round(segundos))
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (d) return h ? `${d} d ${h} h` : `${d} d`
  if (h) return m ? `${h} h ${m} min` : `${h} h`
  if (m) return `${m} min`
  return `${s} s`
}

const hora = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const diaHora = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const dia = new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: 'numeric' })
const fechaLarga = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export const horaDe = (t: number): string => hora.format(t * 1000)
export const diaHoraDe = (t: number): string => diaHora.format(t * 1000)
export const diaDe = (t: number): string => dia.format(t * 1000)
export const fechaLargaDe = (t: number): string => fechaLarga.format(t * 1000)

/** El intervalo que cubre un punto del gráfico: "10:40 – 10:45" o "10 nov, 08:00 – 10:00". */
export function intervalo(t: number, paso: number, conDia: boolean): string {
  const fin = t + paso
  if (paso <= 60) return conDia ? diaHoraDe(t) : horaDe(t)
  return `${conDia ? diaHoraDe(t) : horaDe(t)} – ${horaDe(fin)}`
}

/** Para tooltips y tablas de conteos: "12,4 por min". */
export const porMinuto = (v: number): string => `${num(v)} por min`

/** Un valor que puede faltar: con dato se formatea, sin dato es una raya. */
export function oRaya(v: number | null | undefined, formato: (v: number) => string): string {
  return v === null || v === undefined ? '—' : formato(v)
}

/** "12 (0,4 %)" o "0": una cantidad con su peso sobre el total. */
export function conPorcentaje(parte: number, total: number): string {
  return parte > 0 && total > 0 ? `${num(parte)} (${pct(parte / total)})` : '0'
}
