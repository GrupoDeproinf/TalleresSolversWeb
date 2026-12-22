// Filtros compartidos por las pestañas de Actividad (Solicitudes, Contactos a
// talleres y Reseñas): el rango de fechas se recuerda una sola vez para las
// tres y el negocio va en la URL (?taller=<uid>), que se conserva al cambiar
// de pestaña. Así se puede mirar «todo lo de este negocio en diciembre» sin
// volver a elegirlo en cada pestaña.
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '@/configs/firebaseAssets.config'
import useEstadoRecordado from '@/utils/hooks/useEstadoRecordado'
import type { DatePickerRangeValue } from '@/components/ui/DatePicker/DatePickerRange'

export const CLAVE_FECHAS_ACTIVIDAD = 'Actividad:fechas'
import { PARAM_FILTRO_NEGOCIO } from '@/views/secciones/rutas'
export { PARAM_FILTRO_NEGOCIO }

const fechaValida = (v: unknown): Date | null => {
    if (!v) return null
    const d = new Date(String(v))
    return Number.isNaN(d.getTime()) ? null : d
}

/** Rango guardado (texto ISO) → rango del selector. Función pura. */
export const rangoDesdeGuardado = (g: unknown): DatePickerRangeValue => {
    const arr = Array.isArray(g) ? g : []
    return [fechaValida(arr[0]), fechaValida(arr[1])]
}

/** Rango del selector → texto ISO para guardarlo. Función pura. */
export const rangoParaGuardar = (v: DatePickerRangeValue): [string | null, string | null] => [
    v[0] ? new Date(v[0]).toISOString() : null,
    v[1] ? new Date(v[1]).toISOString() : null,
]

const diaLocal = (d: Date) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()

/**
 * ¿La fecha cae en el rango? Compara por día (los dos extremos incluidos).
 * Sin rango, todo vale; con rango, una fecha que falta no entra. Función pura.
 */
export const enRangoDeDias = (fecha: Date | null | undefined, rango: DatePickerRangeValue) => {
    const [desde, hasta] = rango
    if (!desde && !hasta) return true
    if (!fecha || Number.isNaN(fecha.getTime())) return false
    const dia = diaLocal(fecha)
    if (desde && dia < diaLocal(new Date(desde))) return false
    if (hasta && dia > diaLocal(new Date(hasta))) return false
    return true
}

/** Rango de fechas compartido por las tres pestañas de Actividad. */
export const useFechasActividad = () => {
    const [guardado, setGuardado] = useEstadoRecordado<[string | null, string | null]>(
        CLAVE_FECHAS_ACTIVIDAD,
        [null, null],
    )
    const rango = useMemo(() => rangoDesdeGuardado(guardado), [guardado])
    const setRango = (v: DatePickerRangeValue) => setGuardado(rangoParaGuardar(v))
    const limpiar = () => setGuardado([null, null])
    return { rango, setRango, limpiar }
}

/** Negocio elegido en la URL (?taller=<uid>), con su nombre leído de su ficha. */
export const useNegocioActividad = (nombreConocido = '') => {
    const [params, setParams] = useSearchParams()
    const uid = (params.get(PARAM_FILTRO_NEGOCIO) || '').trim()
    const [nombreFicha, setNombreFicha] = useState('')

    useEffect(() => {
        setNombreFicha('')
        if (!uid || nombreConocido) return
        let vivo = true
        getDoc(doc(db, 'Usuarios', uid))
            .then((s) => {
                const d = s.data() || {}
                const n = String(d.nombre || d.nombre_taller || '').trim()
                if (vivo) setNombreFicha(n)
            })
            .catch(() => undefined)
        return () => {
            vivo = false
        }
    }, [uid, nombreConocido])

    const quitar = () => {
        const next = new URLSearchParams(params)
        next.delete(PARAM_FILTRO_NEGOCIO)
        setParams(next, { replace: true })
    }
    return { uid, nombre: nombreConocido || nombreFicha, quitar }
}
