// Fechas del panel (rediseño, fase 1). Firestore y la API guardan fechas en
// varias formas: Timestamp, {seconds}, {_seconds} (JSON de la API), Date,
// texto ISO o milisegundos. Antes cada pantalla leía solo `.seconds` y
// mostraba «NaN/NaN/NaN» con las demás. Funciones puras.

type ConToDate = { toDate: () => Date }

/** Fecha válida a partir de cualquiera de esas formas, o null. */
export const aFecha = (v: unknown): Date | null => {
    if (v == null || v === '') return null
    let d: Date | null = null
    if (v instanceof Date) d = v
    else if (typeof v === 'number') d = new Date(v)
    else if (typeof v === 'string') d = new Date(v)
    else if (typeof v === 'object') {
        const o = v as Partial<ConToDate> & { seconds?: unknown; _seconds?: unknown }
        if (typeof o.toDate === 'function') d = o.toDate()
        else if (typeof o.seconds === 'number') d = new Date(o.seconds * 1000)
        else if (typeof o._seconds === 'number') d = new Date(o._seconds * 1000)
    }
    return d && !Number.isNaN(d.getTime()) ? d : null
}

/** «dd/mm/aaaa», o `siNo` si no hay fecha válida. */
export const fechaCorta = (v: unknown, siNo = '—') => {
    const d = aFecha(v)
    if (!d) return siNo
    const dd = String(d.getDate()).padStart(2, '0')
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    return `${dd}/${mm}/${d.getFullYear()}`
}

/**
 * Días que faltan hasta la fecha, o null sin fecha. Si ya pasó (aunque sea
 * hace minutos) es negativo, así coincide con estadoPlan = «vencido»; si
 * todavía no pasó, es 1 o más (también si vence más tarde hoy).
 */
export const diasHasta = (v: unknown, ahora = Date.now()) => {
    const d = aFecha(v)
    if (!d) return null
    const dif = (d.getTime() - ahora) / 86400000
    return dif >= 0 ? Math.max(1, Math.ceil(dif)) : Math.min(-1, Math.floor(dif))
}

/** Texto de días: «Vence en 1 día», «Vencido hace 3 días», «Sin fecha de vencimiento». */
export const textoDias = (dias: number | null) => {
    if (dias == null) return 'Sin fecha de vencimiento'
    const n = Math.abs(dias)
    const unidad = n === 1 ? 'día' : 'días'
    return dias < 0 ? `Vencido hace ${n} ${unidad}` : `Vence en ${n} ${unidad}`
}

export type EstadoPlan = 'activo' | 'vencido' | 'sinfecha' | 'sinplan'

/**
 * Estado del plan actual de un negocio: sin plan; con plan pero sin fecha de
 * vencimiento válida; vencido; o activo. Antes los tres primeros salían todos
 * como «SUSPENDIDO».
 */
export const estadoPlan = (
    sub: { nombre?: unknown; fecha_fin?: unknown } | null | undefined,
    ahora = Date.now(),
): EstadoPlan => {
    if (!sub || (typeof sub === 'object' && Object.keys(sub).length === 0)) return 'sinplan'
    const fin = aFecha(sub.fecha_fin)
    if (!fin) return 'sinfecha'
    return fin.getTime() >= ahora ? 'activo' : 'vencido'
}

export const ETIQUETA_ESTADO_PLAN: Record<EstadoPlan, string> = {
    activo: 'ACTIVO',
    vencido: 'VENCIDO',
    sinfecha: 'SIN FECHA',
    sinplan: 'SIN PLAN',
}
