// Registros incompletos (Req. 005): qué le falta de verdad a cada taller y
// cómo escribirle sin un mensaje robótico.
//
// La app (hasta la 1.4.15) solo informaba el avance al cambiar de paso: al
// entrar al paso 2 enviaba «falta todo el paso 2» y nunca lo actualizaba, así
// que no sabemos qué llegó a llenar. También mandaba como faltantes las fotos
// del taller, que el registro ya no pide (se suben después, desde el perfil).
// Desde la 1.4.16 la app informa también al salir, con lo que falta de verdad.

/** Nombres cortos de los pasos del registro en la app. */
export const PASOS_REGISTRO = ['Tu cuenta', 'Tu negocio', 'Servicios']
export const TOTAL_PASOS = PASOS_REGISTRO.length

const clave = (s: unknown) => String(s || '').trim().toLowerCase()

// Lo que versiones viejas de la app mandaban y el registro ya no pide.
const NO_SE_PIDEN = new Set([
    'documento: frente del taller',
    'documento: interior del taller',
    'horario de atención',
    'contraseña',
    'teléfono',
    'whatsapp',
])

// Campos del paso 2 («Tu negocio») que la app informa al entrar, todos juntos.
const DEL_PASO_2 = [
    'nombre del taller',
    'número de rif',
    'estado',
    'dirección',
    'ubicación en el mapa',
]

/** Faltantes que el registro de hoy sí pide, sin repetidos. */
export const faltantesVigentes = (faltantes?: unknown): string[] => {
    const vistos = new Set<string>()
    const salida: string[] = []
    ;(Array.isArray(faltantes) ? faltantes : []).forEach((f) => {
        const k = clave(f)
        if (!k || NO_SE_PIDEN.has(k) || vistos.has(k)) return
        vistos.add(k)
        salida.push(String(f).trim())
    })
    return salida
}

export const pasoDe = (paso: unknown): number =>
    Math.min(Math.max(Number(paso) || 1, 1), TOTAL_PASOS)

/**
 * ¿Es el aviso de «acaba de entrar al paso 2»? Pasa cuando faltan a la vez
 * todos los datos del negocio: no sabemos qué llegó a llenar después.
 */
export const sinDatosDelNegocio = (paso: unknown, faltantes?: unknown): boolean => {
    if (pasoDe(paso) !== 2) return false
    const k = new Set(faltantesVigentes(faltantes).map(clave))
    return DEL_PASO_2.every((c) => k.has(c))
}

// Nombres más claros para el panel.
const PARA_PANEL: Record<string, string> = {
    'documento: rif': 'Foto del RIF',
    'documento: logo del negocio': 'Logo',
}

/** Lo que se muestra como «Le falta», agrupando el paso 2 si va entero. */
export const faltantesParaMostrar = (paso: unknown, faltantes?: unknown): string[] => {
    const vigentes = faltantesVigentes(faltantes).map((f) => PARA_PANEL[clave(f)] || f)
    if (!sinDatosDelNegocio(paso, faltantes)) return vigentes
    const resto = vigentes.filter((f) => !DEL_PASO_2.includes(clave(f)))
    return ['Datos del negocio (RIF, dirección y mapa)', ...resto]
}

// Cómo se nombra cada faltante dentro de una frase.
const EN_FRASE: Record<string, string> = {
    'nombre del taller': 'el nombre del taller',
    'número de rif': 'el número de RIF',
    estado: 'el estado',
    dirección: 'la dirección',
    'ubicación en el mapa': 'marcar el taller en el mapa',
    'servicios que ofrece': 'elegir los servicios que ofreces',
    'documento: rif': 'la foto del RIF',
    'documento: logo del negocio': 'el logo',
    'nombre del responsable': 'tu nombre',
    correo: 'el correo',
    'nombres y apellidos': 'tus nombres y apellidos',
    cédula: 'tu cédula',
    'zona donde atiende': 'la zona donde atiendes',
    'hasta dónde se desplaza': 'hasta dónde te desplazas',
}

const unir = (xs: string[]): string =>
    xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`

/** Mensaje de WhatsApp corto y humano, según dónde se quedó. */
export const mensajeRegistroIncompleto = (r: {
    responsable?: string
    nombre?: string
    paso?: unknown
    faltantes?: unknown
}): string => {
    const nombre = String(r.responsable || '').trim().split(/\s+/)[0]
    const saludo = `Hola${nombre ? ` ${nombre}` : ''}, te escribimos de Solvers. `
    const negocio = String(r.nombre || '').trim()
    const registro = negocio ? `el registro de "${negocio}"` : 'tu registro'

    if (sinDatosDelNegocio(r.paso, r.faltantes)) {
        return (
            saludo +
            `Vimos que empezaste ${registro} y te quedaste en los datos del negocio. ` +
            '¿Tienes tu RIF a la mano? Si quieres, te ayudamos a terminarlo.'
        )
    }
    const vigentes = faltantesVigentes(r.faltantes)
    const frases = vigentes.slice(0, 4).map((f) => EN_FRASE[clave(f)] || f.toLowerCase())
    if (!frases.length) {
        return saludo + `Vimos que empezaste ${registro} y no lo terminaste. ¿Quieres que te ayudemos a retomarlo?`
    }
    const lista = vigentes.length > 4 ? `${frases.join(', ')}, entre otros datos` : unir(frases)
    return (
        saludo +
        `Vimos que empezaste ${registro} y no lo terminaste. Solo te falta ${lista}. ` +
        '¿Te ayudamos a completarlo?'
    )
}
