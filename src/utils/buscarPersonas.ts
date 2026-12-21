// Búsqueda rápida del panel (rediseño, fase 5): negocios, conductores y
// personal por nombre, RIF/cédula, correo o teléfono. Funciones puras.

export type TipoResultado = 'negocio' | 'conductor' | 'personal'

export type Resultado = {
    uid: string
    tipo: TipoResultado
    nombre: string
    detalle: string
    /** Texto normalizado donde se busca. */
    indice: string
}

export const normalizar = (v: unknown) =>
    String(v ?? '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim()

const soloDigitos = (v: unknown) => String(v ?? '').replace(/\D/g, '')

const tipoDe = (typeUser: unknown): TipoResultado | null => {
    const t = normalizar(typeUser)
    if (t === 'taller') return 'negocio'
    if (t === 'cliente') return 'conductor'
    if (t === 'certificador' || t === 'soporte') return 'personal'
    return null
}

/** Arma un resultado de una ficha de Usuarios, o null si no se busca (eliminados, otros tipos). */
export const resultadoDeFicha = (uid: string, d: Record<string, unknown>): Resultado | null => {
    const tipo = tipoDe(d.typeUser)
    if (!tipo || normalizar(d.status) === 'eliminado') return null
    const nombre =
        String(d.nombre || d.nombre_taller || `${d.nombres || ''} ${d.apellidos || ''}`).replace(/\s+/g, ' ').trim() ||
        'Sin nombre'
    const documento = String(d.rif || d.cedula || '').trim()
    const telefono = String(d.whatsapp || d.phone || d.telefono || '').trim()
    const ciudad = Array.isArray(d.estado) ? String(d.estado[0] || '') : String(d.estado || '')
    const detalle = [documento, String(d.email || '').trim(), telefono, ciudad.trim(), tipo === 'negocio' ? String(d.status || '').trim() : '']
        .filter(Boolean)
        .join(' · ')
    const indice = [
        normalizar(nombre),
        normalizar(documento),
        soloDigitos(documento),
        normalizar(d.email),
        soloDigitos(d.whatsapp),
        soloDigitos(d.phone),
        soloDigitos(d.telefono),
    ]
        .filter(Boolean)
        .join(' | ')
    return { uid, tipo, nombre, detalle, indice }
}

/**
 * Resultados que coinciden con la consulta (todas sus palabras), negocios
 * primero y luego por nombre. Con números se busca también sin guiones ni
 * espacios (J-12345678-9 = 123456789). Mínimo 2 caracteres.
 */
export const buscar = (todos: Resultado[], consulta: string, limite = 20): Resultado[] => {
    const q = normalizar(consulta)
    if (q.length < 2) return []
    const palabras = q.split(' ').filter(Boolean)
    const digitos = soloDigitos(consulta)
    const orden: Record<TipoResultado, number> = { negocio: 0, conductor: 1, personal: 2 }
    return todos
        .filter(
            (r) =>
                palabras.every((p) => r.indice.includes(p)) ||
                (digitos.length >= 4 && r.indice.includes(digitos)),
        )
        .sort((a, b) => orden[a.tipo] - orden[b.tipo] || a.nombre.localeCompare(b.nombre, 'es'))
        .slice(0, limite)
}
