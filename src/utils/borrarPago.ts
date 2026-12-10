// Qué se quita del negocio al borrar un pago en «Validación de pagos»
// (hallazgos U2 y U3 de la auditoría del 7 dic 2026). Función pura.
//
// - El aviso de «pago en revisión» (pago_pendiente) solo si es de este pago.
// - El plan actual solo si viene de este pago: lleva su id (uid), o es una
//   copia antigua sin id que coincide sin duda con él (mismo plan, «Por
//   Aprobar» y misma fecha de inicio). Si hay duda, el plan se conserva.

type Datos = Record<string, unknown> | null | undefined

const msDe = (v: unknown): number => {
    if (!v) return Number.NaN
    const o = v as { toMillis?: () => number; seconds?: number; _seconds?: number }
    if (typeof o.toMillis === 'function') return o.toMillis()
    if (typeof o.seconds === 'number') return o.seconds * 1000
    if (typeof o._seconds === 'number') return o._seconds * 1000
    return Number.NaN
}

export const cambiosAlBorrarPago = (
    uidPago: string,
    pago: Datos,
    planActual: Datos,
    pendiente: Datos,
): { quitarPlanActual: boolean; quitarPendiente: boolean } => {
    const quitarPendiente = !!pendiente && pendiente.uid === uidPago
    let quitarPlanActual = false
    if (planActual && typeof planActual === 'object') {
        if (typeof planActual.uid === 'string' && planActual.uid !== '') {
            quitarPlanActual = planActual.uid === uidPago
        } else if (pago && planActual.status === 'Por Aprobar') {
            const inicioPlan = msDe(planActual.fecha_inicio)
            const inicioPago = msDe(pago.fecha_inicio)
            quitarPlanActual =
                Number.isFinite(inicioPlan) &&
                inicioPlan === inicioPago &&
                planActual.nombre === pago.nombre
        }
    }
    return { quitarPlanActual, quitarPendiente }
}
