// Detección de datos de prueba (solo lectura). Recorre los campos de texto de
// cada documento y marca los que parecen de prueba: «Test Negocios»,
// «cliente_test123», «Probando servicio desde admin», correos de ejemplo…
// La búsqueda no borra ni cambia nada: el resultado es una lista para que el
// dueño decida. Lo que el administrador marca como prueba lleva `es_prueba:
// true` y el panel lo oculta (sin borrarlo); la marca se quita en Mantenimiento.

/** Campo con el que se marca un registro como de prueba. */
export const CAMPO_PRUEBA = 'es_prueba'

/** ¿El administrador marcó este registro como de prueba? */
export function esDePrueba(data: unknown): boolean {
    return (data as Record<string, unknown> | null | undefined)?.[CAMPO_PRUEBA] === true
}

export type Coincidencia = { campo: string; valor: string; motivo: string }

export type Candidato = {
    coleccion: string
    id: string
    /** Nombre legible del registro (nombre, correo, título…). */
    etiqueta: string
    /** «directa»: su propio texto parece de prueba. «relacionada»: apunta a una cuenta marcada. */
    tipo: 'directa' | 'relacionada'
    /** Por qué se marcó: palabras de prueba o pertenecer a una cuenta de prueba. */
    motivos: string[]
    coincidencias: Coincidencia[]
    /** Ya está marcado como de prueba (`es_prueba: true`). */
    marcado: boolean
}

// Palabras que delatan una prueba. «test» va con borde para no marcar
// «Testarossa» ni «contestar»; «prueba» no, porque «prueba de frenos» sí
// puede ser un servicio real: por eso todo queda como «candidato».
const PATRONES: { re: RegExp; motivo: string }[] = [
    { re: /(^|[^a-záéíóúñ])test(s|ing|eo|ear)?(?=[^a-záéíóúñ]|$)/i, motivo: 'contiene «test»' },
    { re: /(^|[^a-záéíóúñ])prueba(s)?(?=[^a-záéíóúñ]|$)/i, motivo: 'contiene «prueba»' },
    { re: /(^|[^a-záéíóúñ])probando(?=[^a-záéíóúñ]|$)/i, motivo: 'contiene «probando»' },
    { re: /(^|[^a-záéíóúñ])(demo|dummy|fake|lorem|asdf\w*|qwerty|xxx+)(?=[^a-záéíóúñ]|$)/i, motivo: 'texto de relleno' },
    { re: /@(example|ejemplo|test|mailinator|yopmail)\./i, motivo: 'correo de ejemplo' },
]

// Campos que no son texto escrito por una persona: no se revisan. Los mapas
// anidados (p. ej. subscripcion_actual) tampoco: solo el primer nivel.
const IGNORAR = /^(uid|id|.*_uid|uid_.*|.*Id|.*url|.*Url|.*URL|foto.*|imagen.*|image.*|logo.*|token.*|.*token|fcm.*|comprobante.*|.*_path|path)$/

// Campos que guardan el id de una cuenta (para la segunda pasada).
const REFERENCIA = /^(uid|.*_uid|uid_.*|.*Id|.*_id|taller|cliente|usuario.*|user.*)$/

const ETIQUETAS = [
    'nombre_taller',
    'nombre',
    'nombre_servicio',
    'titulo',
    'email',
    'correo',
    'descripcion',
]

const cortar = (s: string, n = 120) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** Coincidencias de prueba en los campos de texto de primer nivel de un documento. */
export function buscarEnDocumento(data: Record<string, unknown>): Coincidencia[] {
    const out: Coincidencia[] = []
    for (const [campo, valor] of Object.entries(data ?? {})) {
        if (typeof valor !== 'string' || !valor.trim() || IGNORAR.test(campo)) continue
        for (const p of PATRONES) {
            if (p.re.test(valor)) {
                out.push({ campo, valor: cortar(valor), motivo: p.motivo })
                break
            }
        }
    }
    return out
}

export function etiquetaDe(data: Record<string, unknown>, id: string): string {
    for (const k of ETIQUETAS) {
        const v = data?.[k]
        if (typeof v === 'string' && v.trim()) return cortar(v.trim(), 80)
    }
    return id
}

export type Documento = { coleccion: string; id: string; data: Record<string, unknown> }

/**
 * Dos pasadas: (1) documentos con texto de prueba; (2) documentos que apuntan
 * a una cuenta de Usuarios marcada en (1) (cualquier campo de texto cuyo
 * valor sea su id), p. ej. los servicios o solicitudes de «Test Negocios».
 */
export function detectarDatosPrueba(docs: Documento[]): Candidato[] {
    const porClave = new Map<string, Candidato>()
    const clave = (d: Documento) => `${d.coleccion}/${d.id}`

    for (const d of docs) {
        const c = buscarEnDocumento(d.data)
        // El id del documento también cuenta (p. ej. «cliente_test123»).
        const enId = buscarEnDocumento({ ID: d.id })
        c.push(...enId)
        const marcado = esDePrueba(d.data)
        // Lo ya marcado sale siempre, aunque su texto ya no lo delate, para
        // poder quitarle la marca.
        if (!c.length && !marcado) continue
        porClave.set(clave(d), {
            coleccion: d.coleccion,
            id: d.id,
            tipo: 'directa',
            etiqueta: etiquetaDe(d.data, d.id),
            motivos: c.length
                ? Array.from(new Set(c.map((x) => x.motivo)))
                : ['marcado como prueba'],
            coincidencias: c,
            marcado,
        })
    }

    const cuentas = new Map<string, string>()
    for (const c of porClave.values()) {
        if (c.coleccion === 'Usuarios') cuentas.set(c.id, c.etiqueta)
    }
    const marcadoPorClave = new Map(docs.map((d) => [clave(d), esDePrueba(d.data)]))
    if (cuentas.size) {
        for (const d of docs) {
            if (d.coleccion === 'Usuarios') continue
            for (const [campo, valor] of Object.entries(d.data ?? {})) {
                if (typeof valor !== 'string' || !REFERENCIA.test(campo) || !cuentas.has(valor)) continue
                const motivo = `relacionado con la posible cuenta de prueba «${cuentas.get(valor)}» (campo ${campo})`
                const k = clave(d)
                const prev = porClave.get(k)
                if (prev) {
                    // Solo estaba por su marca: lo que lo explica es la relación.
                    if (!prev.coincidencias.length) {
                        prev.tipo = 'relacionada'
                        prev.motivos = [motivo]
                        prev.coincidencias = [{ campo, valor, motivo }]
                    } else if (!prev.motivos.includes(motivo)) prev.motivos.push(motivo)
                } else {
                    porClave.set(k, {
                        coleccion: d.coleccion,
                        id: d.id,
                        tipo: 'relacionada',
                        etiqueta: etiquetaDe(d.data, d.id),
                        motivos: [motivo],
                        coincidencias: [{ campo, valor, motivo }],
                        marcado: marcadoPorClave.get(k) ?? false,
                    })
                }
                break
            }
        }
    }

    return Array.from(porClave.values()).sort(
        (a, b) => a.coleccion.localeCompare(b.coleccion) || a.etiqueta.localeCompare(b.etiqueta),
    )
}
