// Renovación rápida del plan gratuito desde la lista de Negocios.
//
// Hace lo mismo que «Suscribirse» al plan gratuito en la ficha del taller
// (crea el registro en Subscripciones, actualiza Usuarios.subscripcion_actual
// y vuelve a encender sus servicios si estaban apagados), con dos diferencias:
//   · si el plan actual todavía no ha vencido, los días se suman a su fecha
//     de fin en vez de contar desde hoy: renovar nunca acorta un plan;
//   · lee la ficha y escribe en una sola transacción, y se niega si hay un
//     pago por aprobar, un plan de pago vigente o datos que no entiende.
import {
    collection,
    doc,
    getDoc,
    getDocs,
    runTransaction,
    Timestamp,
} from 'firebase/firestore'
import { db } from '@/configs/firebaseAssets.config'
import {
    FREE_PLAN_DIAS_POR_DEFECTO,
    isFreePlanAmount,
    maybeActivateServicesOnSubscription,
} from '@/utils/subscriptionServiceActivation'

const MS_POR_DIA = 24 * 60 * 60 * 1000

/**
 * Milisegundos de un Timestamp, {seconds}, Date, número o texto.
 * null = no hay fecha; NaN = hay algo pero no se entiende.
 */
export function aMs(v: unknown): number | null {
    if (v === undefined || v === null || v === '') return null
    if (v instanceof Timestamp) return v.toMillis()
    if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.getTime() : NaN
    if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : NaN
    if (typeof v === 'object' && 'seconds' in (v as object)) {
        const s = Number((v as { seconds: unknown }).seconds)
        return Number.isFinite(s) && s > 0 ? s * 1000 : NaN
    }
    if (typeof v === 'string') {
        const t = new Date(v).getTime()
        return Number.isFinite(t) ? t : NaN
    }
    return NaN
}

export type FichaRenovable = {
    status?: unknown
    subscripcion_actual?: {
        uid?: unknown
        status?: unknown
        monto?: unknown
        fecha_fin?: unknown
        nombre?: unknown
    } | null
}

/** Por qué no se puede renovar rápido ('' si se puede). */
export function motivoSinRenovar(
    ficha: FichaRenovable,
    ahoraMs: number = Date.now(),
): string {
    const estado = String(ficha.status ?? '').trim()
    if (estado === 'Eliminado') return 'El negocio está eliminado.'
    if (estado !== 'Aprobado') return 'El negocio no está aprobado.'
    const sub = ficha.subscripcion_actual
    if (!sub) return ''
    if (String(sub.status ?? '').trim() === 'Por Aprobar') {
        return 'Tiene un pago por aprobar: revísalo en Validación de pagos.'
    }
    const fin = aMs(sub.fecha_fin)
    if (fin !== null && Number.isNaN(fin)) {
        return 'Su fecha de vencimiento no se puede leer: revísalo desde su ficha.'
    }
    const vigente = fin !== null && fin > ahoraMs
    // Monto ausente o ilegible: no se da por gratis.
    const esGratis = sub.monto !== undefined && isFreePlanAmount(sub.monto)
    if (vigente && !esGratis) {
        return 'Tiene un plan de pago vigente: cámbialo desde su ficha.'
    }
    return ''
}

export type PlanGratis = {
    nombre: string
    monto: unknown
    vigencia: string
    dias: number
    cantidad_servicios: unknown
}

/**
 * Lee de Planes el plan gratuito (monto 0). Null si no existe. Lanza error
 * si su vigencia no es un número entero de días mayor que 0.
 */
export async function leerPlanGratis(): Promise<PlanGratis | null> {
    const snap = await getDocs(collection(db, 'Planes'))
    const d = snap.docs.find((p) => isFreePlanAmount(p.data().monto))
    if (!d) return null
    const p = d.data()
    const bruto = p.vigencia
    let dias = FREE_PLAN_DIAS_POR_DEFECTO
    if (bruto !== undefined && bruto !== null && String(bruto).trim() !== '') {
        const n = Number(String(bruto).trim())
        if (!Number.isSafeInteger(n) || n <= 0 || n > 366) {
            throw new Error('La vigencia del plan gratuito no es válida.')
        }
        dias = n
    }
    return {
        nombre: String(p.nombre || 'GRATIS'),
        monto: p.monto ?? 0,
        vigencia: String(dias),
        dias,
        cantidad_servicios: p.cantidad_servicios ?? 0,
    }
}

/** Desde cuándo y hasta cuándo quedaría el plan al renovar ahora. */
export function calcularRenovacion(
    finActualMs: number | null,
    dias: number,
    ahoraMs: number = Date.now(),
): { inicio: Date; fin: Date; sumaAlActual: boolean } {
    const sumaAlActual = finActualMs !== null && finActualMs > ahoraMs
    const desde = sumaAlActual ? (finActualMs as number) : ahoraMs
    // Inicio a las 00:00 de hoy, no «ahora»: la tarea del servidor vence los
    // planes con inicio futuro, y el reloj de este equipo puede ir adelantado.
    const inicio = new Date(ahoraMs)
    inicio.setHours(0, 0, 0, 0)
    return {
        inicio,
        fin: new Date(desde + dias * MS_POR_DIA),
        sumaAlActual,
    }
}

/** Lee la ficha real del taller (para la vista previa del diálogo). */
export async function leerFichaRenovable(
    tallerUid: string,
): Promise<FichaRenovable | null> {
    const snap = await getDoc(doc(db, 'Usuarios', tallerUid))
    if (!snap.exists()) return null
    const d = snap.data() || {}
    return { status: d.status, subscripcion_actual: d.subscripcion_actual ?? null }
}

/** Huella de lo que decide la renovación, para detectar cambios. */
export function huellaFicha(f: FichaRenovable | null): string {
    const s = f?.subscripcion_actual
    return JSON.stringify([
        String(f?.status ?? ''),
        String(s?.uid ?? ''),
        String(s?.status ?? ''),
        String(s?.monto ?? ''),
        aMs(s?.fecha_fin),
    ])
}

export type ResultadoRenovacion = {
    fin: Date
    /** false si el plan quedó renovado pero no se pudieron revisar sus servicios. */
    serviciosOk: boolean
}

export class FichaCambiadaError extends Error {}

/**
 * Renueva el plan gratuito de un taller. La lectura, las comprobaciones y las
 * dos escrituras van en una transacción. huellaEsperada es la de la ficha que
 * vio el administrador: si cambió, no escribe y lanza FichaCambiadaError.
 */
export async function renovarPlanGratis(params: {
    tallerUid: string
    plan: PlanGratis
    huellaEsperada: string
}): Promise<ResultadoRenovacion> {
    const { tallerUid, plan, huellaEsperada } = params
    if (!Number.isSafeInteger(plan.dias) || plan.dias <= 0) {
        throw new Error('La vigencia del plan gratuito no es válida.')
    }
    const usuarioRef = doc(db, 'Usuarios', tallerUid)
    const subRef = doc(collection(db, 'Subscripciones'))

    const fin = await runTransaction(db, async (tx) => {
        const snap = await tx.get(usuarioRef)
        if (!snap.exists()) throw new Error('No encontramos la ficha del negocio.')
        const d = snap.data() || {}
        const ficha: FichaRenovable = {
            status: d.status,
            subscripcion_actual: d.subscripcion_actual ?? null,
        }
        if (huellaFicha(ficha) !== huellaEsperada) {
            throw new FichaCambiadaError(
                'La ficha del negocio cambió mientras confirmabas. Revisa los datos nuevos.',
            )
        }
        const motivo = motivoSinRenovar(ficha)
        if (motivo) throw new Error(motivo)
        const { inicio, fin } = calcularRenovacion(
            aMs(ficha.subscripcion_actual?.fecha_fin),
            plan.dias,
        )
        const datosPlan = {
            uid: subRef.id,
            nombre: plan.nombre,
            monto: plan.monto,
            vigencia: plan.vigencia,
            cantidad_servicios: plan.cantidad_servicios,
            status: 'Aprobado',
            fecha_inicio: Timestamp.fromDate(inicio),
            fecha_fin: Timestamp.fromDate(fin),
        }
        tx.set(subRef, {
            ...datosPlan,
            taller_uid: tallerUid,
            fechaCreacion: Timestamp.fromDate(new Date()),
        })
        tx.update(usuarioRef, { subscripcion_actual: datosPlan })
        return fin
    })

    // Ya renovado. Encender servicios va aparte: si falla, el plan se queda.
    try {
        const activation = await maybeActivateServicesOnSubscription({
            tallerUid,
            subscriptionDocId: subRef.id,
            newPlanCantidadServiciosRaw: plan.cantidad_servicios,
            newPlanMontoRaw: plan.monto,
        })
        if (activation.usuarioCantidadServicios !== undefined) {
            // Solo si su plan sigue siendo el que acabamos de crear.
            await runTransaction(db, async (tx) => {
                const snap = await tx.get(usuarioRef)
                if (snap.data()?.subscripcion_actual?.uid !== subRef.id) return
                tx.update(usuarioRef, {
                    'subscripcion_actual.cantidad_servicios':
                        activation.usuarioCantidadServicios,
                })
            })
        }
        return { fin, serviciosOk: true }
    } catch (error) {
        console.error('Plan renovado, pero falló revisar sus servicios:', error)
        return { fin, serviciosOk: false }
    }
}
