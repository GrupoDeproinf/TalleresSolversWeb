// Embudo de talleres (Estadísticas): cuántos negocios llegan a cada paso,
// desde que se registran hasta que tienen un plan de pago. Es una foto del
// estado actual (no por fecha de registro). Cada etapa es un
// subconjunto de la anterior, así que la caída entre etapas es real.
// Función pura: se prueba sin Firebase (reglas-pruebas no la usa).

export type TallerParaEmbudo = {
    uid: string
    status?: unknown
    subscripcion_actual?: { nombre?: unknown; fecha_fin?: unknown; es_cortesia?: unknown } | null
}

export type EtapaEmbudo = {
    clave: 'registrados' | 'aprobados' | 'publicaron' | 'planVigente' | 'pagan'
    nombre: string
    detalle: string
    cantidad: number
}

const sinTildes = (v: unknown) =>
    String(v ?? '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')

export const estaEliminado = (status: unknown) => sinTildes(status) === 'eliminado'

// «En espera por aprobación» también contiene «aprob»: se descarta primero.
export const estaAprobado = (status: unknown) => {
    const s = sinTildes(status)
    return !s.includes('esper') && !s.includes('rechaz') && s.includes('aprob')
}

/** Fecha de un Timestamp de Firestore, un {seconds}, un Date o un texto. */
export const fechaDe = (v: unknown): Date | null => {
    if (!v) return null
    if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v
    const o = v as { toDate?: () => Date; seconds?: number; _seconds?: number }
    if (typeof o.toDate === 'function') return o.toDate()
    const seg = typeof o.seconds === 'number' ? o.seconds : o._seconds
    if (typeof seg === 'number') return new Date(seg * 1000)
    if (typeof v === 'string' || typeof v === 'number') {
        const d = new Date(v)
        return Number.isNaN(d.getTime()) ? null : d
    }
    return null
}

export const planVigente = (t: TallerParaEmbudo, hoy: Date) => {
    const fin = fechaDe(t.subscripcion_actual?.fecha_fin)
    return !!fin && fin.getTime() >= hoy.getTime()
}

export const planPagado = (t: TallerParaEmbudo) => {
    // Un plan de cortesía (regalado, sin cobro) no es un plan de pago.
    if (t.subscripcion_actual?.es_cortesia === true) return false
    const nombre = sinTildes(t.subscripcion_actual?.nombre)
    return nombre !== '' && nombre !== 'gratis'
}

export const calcularEmbudo = (
    talleres: TallerParaEmbudo[],
    uidsConServicio: Set<string>,
    hoy: Date,
): EtapaEmbudo[] => {
    const registrados = talleres.filter((t) => !estaEliminado(t.status))
    const aprobados = registrados.filter((t) => estaAprobado(t.status))
    const publicaron = aprobados.filter((t) => uidsConServicio.has(t.uid))
    const conPlan = publicaron.filter((t) => planVigente(t, hoy))
    const pagan = conPlan.filter(planPagado)
    return [
        { clave: 'registrados', nombre: 'Se registraron', detalle: 'Terminaron el registro en la app', cantidad: registrados.length },
        { clave: 'aprobados', nombre: 'Aprobados', detalle: 'Pasaron la revisión de documentos', cantidad: aprobados.length },
        { clave: 'publicaron', nombre: 'Publicaron un servicio', detalle: 'Tienen al menos un servicio activo', cantidad: publicaron.length },
        { clave: 'planVigente', nombre: 'Con plan vigente', detalle: 'Su plan (gratis o pagado) no ha vencido', cantidad: conPlan.length },
        { clave: 'pagan', nombre: 'Con plan de pago vigente', detalle: 'Su plan vigente no es el gratis ni de cortesía', cantidad: pagan.length },
    ]
}

/** Porcentaje (entero) de `parte` sobre `total`; null si no hay total. */
export const porcentaje = (parte: number, total: number) =>
    total > 0 ? Math.round((parte / total) * 100) : null
