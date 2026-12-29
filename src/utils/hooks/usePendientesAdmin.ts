import { esDePrueba } from '@/utils/datosPrueba'
// Pendientes del administrador: lo que hay que atender hoy.
//
// Lo usan la portada «Hoy» y los contadores del menú. Una sola escucha de
// Firestore compartida por todos los que lo usan: se abre con el primero y se
// cierra cuando ya nadie lo necesita, así el menú y la portada no descargan
// las colecciones dos veces.
import { useEffect, useState } from 'react'
import {
    collection,
    onSnapshot,
    Timestamp,
    type DocumentData,
    type QuerySnapshot,
} from 'firebase/firestore'
import { db } from '@/configs/firebaseAssets.config'
import {
    collectActiveTallerDocIdsFromUsersSnapshot,
    getSubscriptionTallerUid,
    isTallerUsuarioEliminado,
} from '@/utils/activeTallerSubscriptionGuards'
import { isPendingPaymentValidationSubscription } from '@/utils/pendingPaymentValidation'

export type Vencimiento = {
    uid: string
    nombre: string
    fechaFin: Date
    telefono: string
}

/** Negocio esperando la revisión de sus documentos (fase 3: bandeja de Inicio). */
export type NegocioPorRevisar = {
    uid: string
    nombre: string
    ciudad: string
    telefono: string
    desde: Date | null
    /** «En espera de documentos»: todavía no se puede aprobar. */
    faltanDocumentos: boolean
}

/** Pago reportado que falta validar. */
export type PagoPorValidar = {
    uid: string
    tallerUid: string
    negocio: string
    plan: string
    metodo: string
    fecha: Date | null
}

/** Registro de un negocio que empezó y no terminó. */
export type RegistroSinTerminar = {
    id: string
    nombre: string
    responsable: string
    telefono: string
    paso: number | null
    actualizado: Date | null
}

export type PendientesAdmin = {
    listo: boolean
    /** No se pudieron leer los datos: las cifras pueden no estar completas. */
    error: boolean
    enEspera: number
    pagosPorValidar: number
    vencenHoy: number
    registrosIncompletos: number
    /** Planes que vencen en los próximos 7 días (incluye hoy), del más cercano al más lejano. */
    proximosVencimientos: Vencimiento[]
    /** Listas para la bandeja de Inicio, del más antiguo al más reciente. */
    porRevisar: NegocioPorRevisar[]
    pagos: PagoPorValidar[]
    /** Del más reciente al más antiguo (los recientes son los más fáciles de recuperar). */
    incompletos: RegistroSinTerminar[]
}

const VACIO: PendientesAdmin = {
    listo: false,
    error: false,
    enEspera: 0,
    pagosPorValidar: 0,
    vencenHoy: 0,
    registrosIncompletos: 0,
    proximosVencimientos: [],
    porRevisar: [],
    pagos: [],
    incompletos: [],
}

const DIA = 24 * 60 * 60 * 1000

const inicioDelDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

const aFecha = (v: unknown): Date | null => {
    if (v instanceof Timestamp) return v.toDate()
    if (v && typeof v === 'object' && 'seconds' in v) {
        const s = Number((v as { seconds: unknown }).seconds)
        return Number.isFinite(s) ? new Date(s * 1000) : null
    }
    // Texto ISO o milisegundos (algunas fichas guardan createdAt así).
    if (typeof v === 'string' || typeof v === 'number') {
        const d = new Date(v)
        return Number.isNaN(d.getTime()) ? null : d
    }
    return null
}

const texto = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim()
const msDe = (d: Date | null) => (d ? d.getTime() : Number.MAX_SAFE_INTEGER)

/** Registros incompletos tal como los guarda el servidor. Función pura. */
export const registrosDesdeDocs = (
    docs: Array<{ id: string; data: () => Record<string, unknown> }>,
): RegistroSinTerminar[] =>
    docs
        .filter((d) => !esDePrueba(d.data()))
        .map((d) => {
            const x = d.data() || {}
            const paso = Number(x.paso)
            return {
                id: d.id,
                nombre: texto(x.nombre) || 'Sin nombre',
                responsable: texto(x.responsable),
                telefono: texto(x.whatsapp) || texto(x.phone),
                paso: Number.isFinite(paso) ? paso : null,
                actualizado: aFecha(x.actualizadoEn) || aFecha(x.creadoEn),
            }
        })
        .sort((a, b) => (b.actualizado?.getTime() || 0) - (a.actualizado?.getTime() || 0))

const enEsperaDeAprobacion = (status: unknown) =>
    String(status || '').toLowerCase().includes('esper')

/** Cálculo puro a partir de las colecciones descargadas (exportado para pruebas). */
export const calcularPendientes = (
    usuarios: QuerySnapshot<DocumentData>,
    subs: QuerySnapshot<DocumentData>,
    incompletos: RegistroSinTerminar[],
    ahora = new Date(),
): PendientesAdmin => {
    const registrosIncompletos = incompletos.length
    const porRevisar: NegocioPorRevisar[] = []
    const pagos: PagoPorValidar[] = []
    const nombres = new Map<string, string>()
    const hoy = inicioDelDia(ahora)
    const enUnaSemana = new Date(hoy.getTime() + 7 * DIA)
    let enEspera = 0
    let vencenHoy = 0
    const proximos: Vencimiento[] = []

    usuarios.forEach((d) => {
        const data = d.data() as Record<string, unknown>
        const tipo = String(data.typeUser || '').trim().toLowerCase()
        if (tipo !== 'taller' || isTallerUsuarioEliminado(data.status) || esDePrueba(data)) return
        const nombreNegocio = texto(data.nombre || data.nombre_taller) || 'Sin nombre'
        nombres.set(d.id, nombreNegocio)
        if (enEsperaDeAprobacion(data.status)) {
            enEspera += 1
            porRevisar.push({
                uid: d.id,
                nombre: nombreNegocio,
                ciudad: texto(data.estado ?? data.Estado ?? data.region),
                telefono: texto(data.whatsapp) || texto(data.phone) || texto(data.telefono),
                desde: aFecha(data.fecha_envio_revision) || aFecha(data.createdAt),
                faltanDocumentos: String(data.status || '').toLowerCase().includes('document'),
            })
        }

        const sub = data.subscripcion_actual as Record<string, unknown> | undefined
        const fin = aFecha(sub?.fecha_fin)
        if (!fin) return
        const diaFin = inicioDelDia(fin)
        if (diaFin.getTime() === hoy.getTime()) vencenHoy += 1
        if (diaFin >= hoy && diaFin < enUnaSemana) {
            proximos.push({
                uid: d.id,
                nombre:
                    String(data.nombre || data.nombre_taller || '')
                        .replace(/\s+/g, ' ')
                        .trim() || 'Sin nombre',
                fechaFin: fin,
                telefono: String(data.phone || data.telefono || data.whatsapp || '').trim(),
            })
        }
    })

    const activos = collectActiveTallerDocIdsFromUsersSnapshot(usuarios)
    let pagosPorValidar = 0
    subs.forEach((d) => {
        const data = d.data() as Record<string, unknown>
        const uid = getSubscriptionTallerUid(data)
        // Mismo criterio que la lista de Validación de pagos, para que el
        // contador coincida con lo que se ve al abrirla.
        if (uid && !activos.has(uid)) return
        if (isPendingPaymentValidationSubscription(data)) {
            pagosPorValidar += 1
            const comprobante = (data.comprobante_pago || {}) as Record<string, unknown>
            pagos.push({
                uid: d.id,
                tallerUid: uid,
                negocio: nombres.get(uid) || texto(data.nombre_taller) || 'Sin nombre',
                plan: texto(data.nombre),
                metodo: texto(comprobante.metodo) || 'Sin método',
                fecha: aFecha(data.fecha_registro) || aFecha(data.fecha_inicio) || aFecha(data.fechaCreacion),
            })
        }
    })
    porRevisar.sort((a, b) => msDe(a.desde) - msDe(b.desde))
    pagos.sort((a, b) => msDe(a.fecha) - msDe(b.fecha))

    proximos.sort((a, b) => a.fechaFin.getTime() - b.fechaFin.getTime())

    return {
        listo: true,
        error: false,
        enEspera,
        pagosPorValidar,
        vencenHoy,
        registrosIncompletos,
        proximosVencimientos: proximos,
        porRevisar,
        pagos,
        incompletos,
    }
}

// --- Escucha compartida ---------------------------------------------------

let estado: PendientesAdmin = VACIO
const oyentes = new Set<(p: PendientesAdmin) => void>()
let cerrar: (() => void) | null = null

const emitir = (p: PendientesAdmin) => {
    estado = p
    oyentes.forEach((fn) => fn(p))
}

const abrir = () => {
    let usuarios: QuerySnapshot<DocumentData> | null = null
    let subs: QuerySnapshot<DocumentData> | null = null
    let incompletos: RegistroSinTerminar[] = []
    // Error por fuente: el aviso se mantiene hasta que esa misma fuente
    // vuelva a responder bien.
    const fallos = { usuarios: false, subs: false }
    const hayError = () => fallos.usuarios || fallos.subs
    const recalcular = () => {
        if (!usuarios || !subs) {
            if (hayError()) emitir({ ...estado, listo: true, error: true })
            return
        }
        try {
            emitir({
                ...calcularPendientes(usuarios, subs, incompletos),
                error: hayError(),
            })
        } catch (error) {
            console.error('No se pudieron calcular los pendientes:', error)
            emitir({ ...estado, listo: true, error: true })
        }
    }
    const falloDe = (fuente: keyof typeof fallos) => (error: unknown) => {
        console.error('No se pudieron leer los pendientes:', error)
        fallos[fuente] = true
        recalcular()
    }
    const cancelar = [
        onSnapshot(
            collection(db, 'Usuarios'),
            (s) => {
                usuarios = s
                fallos.usuarios = false
                recalcular()
            },
            falloDe('usuarios'),
        ),
        onSnapshot(
            collection(db, 'Subscripciones'),
            (s) => {
                subs = s
                fallos.subs = false
                recalcular()
            },
            falloDe('subs'),
        ),
        onSnapshot(
            collection(db, 'RegistrosIncompletos'),
            (s) => {
                incompletos = registrosDesdeDocs(s.docs)
                recalcular()
            },
            // Sin permiso para esta colección, el resto sigue funcionando.
            () => undefined,
        ),
    ]
    return () => cancelar.forEach((c) => c())
}

/**
 * @param activo solo escucha si es true (p. ej. solo para el rol Admin).
 */
const usePendientesAdmin = (activo = true): PendientesAdmin => {
    const [valor, setValor] = useState<PendientesAdmin>(estado)

    useEffect(() => {
        if (!activo) return
        oyentes.add(setValor)
        if (!cerrar) cerrar = abrir()
        setValor(estado)
        return () => {
            oyentes.delete(setValor)
            if (oyentes.size === 0 && cerrar) {
                cerrar()
                cerrar = null
                estado = VACIO
            }
        }
    }, [activo])

    return activo ? valor : VACIO
}

export default usePendientesAdmin
