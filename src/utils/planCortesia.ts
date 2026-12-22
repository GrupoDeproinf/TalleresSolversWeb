// Plan de cortesía: el administrador regala un plan de pago a un negocio, sin
// cobro y con un motivo. No es un pago: no pasa por «Pagos», no suma dinero
// en Estadísticas ni cuenta como «Con plan de pago» en el embudo.
//
// Queda marcado con `es_cortesia: true` en el registro de Subscripciones y en
// Usuarios.subscripcion_actual. Quién la dio, cuándo y por qué (`cortesia`)
// va SOLO en Subscripciones, que lee únicamente el personal: el taller puede
// leer su propia ficha de Usuarios y no debe ver el motivo ni el correo.
// Empieza hoy y reemplaza al plan actual (se pierden sus días restantes).
import { getAuth } from 'firebase/auth'
import { collection, doc, runTransaction, Timestamp } from 'firebase/firestore'
import { db } from '@/configs/firebaseAssets.config'
import {
    isFreePlanAmount,
    maybeActivateServicesOnSubscription,
} from '@/utils/subscriptionServiceActivation'
import { estaPorAprobar } from '@/utils/pagos'

export const DIAS_CORTESIA = [15, 30, 60, 90] as const
export const MOTIVO_CORTESIA_MIN = 5
export const MOTIVO_CORTESIA_MAX = 300

const MS_POR_DIA = 24 * 60 * 60 * 1000

/** ¿Este plan (subscripcion_actual o registro de Subscripciones) es de cortesía? */
export const esCortesia = (s: unknown): boolean =>
    !!s && typeof s === 'object' && (s as { es_cortesia?: unknown }).es_cortesia === true

export type PlanParaCortesia = {
    nombre: string
    monto: unknown
    cantidad_servicios: unknown
}

/** Qué impide dar la cortesía con estos datos ('' si nada). Función pura. */
export function errorCortesia(plan: PlanParaCortesia, dias: number, motivo: string): string {
    if (isFreePlanAmount(plan.monto)) return 'La cortesía es para planes de pago.'
    if (!(DIAS_CORTESIA as readonly number[]).includes(dias)) return 'Elige la duración.'
    const m = motivo.trim()
    if (m.length < MOTIVO_CORTESIA_MIN) return 'Escribe el motivo (al menos 5 letras).'
    if (m.length > MOTIVO_CORTESIA_MAX) return `El motivo es muy largo (máximo ${MOTIVO_CORTESIA_MAX}).`
    return ''
}

/** Fin de la cortesía: hoy + días. Función pura. */
export const finCortesia = (inicio: Date, dias: number) =>
    new Date(inicio.getTime() + dias * MS_POR_DIA)

export class HayPagoPendienteError extends Error {}
export class PlanCambiadoError extends Error {}

export type ResultadoCortesia = {
    fin: Date
    /** false si la cortesía quedó dada pero no se pudieron revisar sus servicios. */
    serviciosOk: boolean
}

export async function darPlanCortesia(params: {
    tallerUid: string
    plan: PlanParaCortesia
    dias: number
    motivo: string
    /** uid de subscripcion_actual que vio el administrador ('' si no tenía plan). */
    planUidVisto: string
}): Promise<ResultadoCortesia> {
    const { tallerUid, plan, dias } = params
    const motivo = params.motivo.trim()
    const error = errorCortesia(plan, dias, motivo)
    if (error) throw new Error(error)

    const quien = getAuth().currentUser
    if (!quien) throw new Error('Tu sesión expiró. Vuelve a entrar.')

    const usuarioRef = doc(db, 'Usuarios', tallerUid)
    const subRef = doc(collection(db, 'Subscripciones'))

    const fin = await runTransaction(db, async (tx) => {
        const snap = await tx.get(usuarioRef)
        if (!snap.exists()) throw new Error('No encontramos la ficha del negocio.')
        const d = snap.data() || {}

        // Si el plan cambió desde que se abrió el diálogo (otro administrador
        // validó un pago, renovó…), no se reemplaza a ciegas.
        const planUidActual = String(
            (d.subscripcion_actual as { uid?: unknown } | undefined)?.uid || '',
        ).trim()
        if (planUidActual !== params.planUidVisto.trim()) {
            throw new PlanCambiadoError(
                'El plan del negocio cambió mientras preparabas la cortesía. Revisa la ficha y vuelve a intentarlo.',
            )
        }

        // Un pago por validar, al aprobarse, reemplazaría la cortesía.
        const uidPendiente = String(
            (d.pago_pendiente as { uid?: unknown } | undefined)?.uid || '',
        ).trim()
        if (uidPendiente) {
            const previo = await tx.get(doc(db, 'Subscripciones', uidPendiente))
            if (previo.exists() && estaPorAprobar(previo.data()?.status)) {
                throw new HayPagoPendienteError(
                    'Este negocio tiene un pago por validar. Valídalo o recházalo antes de darle una cortesía.',
                )
            }
        }

        const ahora = new Date()
        const fin = finCortesia(ahora, dias)
        const cortesia = {
            motivo,
            dias,
            otorgado_por_uid: quien.uid,
            otorgado_por_email: quien.email || '',
            fecha: Timestamp.fromDate(ahora),
        }
        const datosPlan = {
            uid: subRef.id,
            nombre: plan.nombre,
            monto: plan.monto,
            vigencia: String(dias),
            cantidad_servicios: plan.cantidad_servicios,
            status: 'Aprobado',
            fecha_inicio: Timestamp.fromDate(ahora),
            fecha_fin: Timestamp.fromDate(fin),
            es_cortesia: true,
        }
        tx.set(subRef, {
            ...datosPlan,
            cortesia,
            monto_cobrado: 0,
            taller_uid: tallerUid,
            fechaCreacion: Timestamp.fromDate(ahora),
            origen: 'panel',
        })
        tx.update(usuarioRef, { subscripcion_actual: datosPlan })
        return fin
    })

    // Ya dada. Encender servicios va aparte: si falla, la cortesía se queda.
    try {
        const activation = await maybeActivateServicesOnSubscription({
            tallerUid,
            subscriptionDocId: subRef.id,
            newPlanCantidadServiciosRaw: plan.cantidad_servicios,
            newPlanMontoRaw: plan.monto,
        })
        if (activation.usuarioCantidadServicios !== undefined) {
            await runTransaction(db, async (tx) => {
                const snap = await tx.get(usuarioRef)
                if (snap.data()?.subscripcion_actual?.uid !== subRef.id) return
                tx.update(usuarioRef, {
                    'subscripcion_actual.cantidad_servicios': activation.usuarioCantidadServicios,
                })
            })
        }
        return { fin, serviciosOk: true }
    } catch (e) {
        console.error('Cortesía dada, pero falló revisar sus servicios:', e)
        return { fin, serviciosOk: false }
    }
}
