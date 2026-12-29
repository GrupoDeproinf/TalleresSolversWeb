import { esDePrueba } from '@/utils/datosPrueba'
import { useEffect, useMemo, useState } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { FaWhatsapp } from 'react-icons/fa'
import { db } from '@/configs/firebaseAssets.config'
import { whatsappUrlDe } from '@/utils/whatsapp'
import EncabezadoApp from '@/components/shared/EncabezadoApp'
import SelectorVista, { type Vista } from '@/components/shared/SelectorVista'
import useEstadoRecordado from '@/utils/hooks/useEstadoRecordado'
import {
    PASOS_REGISTRO,
    TOTAL_PASOS,
    faltantesParaMostrar,
    mensajeRegistroIncompleto,
    pasoDe,
    sinDatosDelNegocio,
} from '@/utils/registroIncompleto'

// Req. 005: talleres que empezaron el registro en la app y no lo terminaron.
// La app informa el avance al servidor (colección RegistrosIncompletos); aquí
// se ve a quién escribirle y qué le falta, sin depender del webhook externo.

type Registro = {
    id: string
    responsable?: string
    nombre?: string
    email?: string
    phone?: string
    whatsapp?: string
    paso?: number
    faltantes?: string[]
    avisado?: boolean
    creadoEn?: unknown
    actualizadoEn?: unknown
}

const aFecha = (v: unknown): Date | null => {
    if (!v) return null
    const x = v as { toDate?: () => Date; seconds?: number }
    if (typeof x.toDate === 'function') return x.toDate()
    if (typeof x.seconds === 'number') return new Date(x.seconds * 1000)
    const d = new Date(v as string)
    return isNaN(d.getTime()) ? null : d
}

const haceCuanto = (d: Date | null): string => {
    if (!d) return '—'
    const min = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000))
    if (min < 60) return `hace ${min} min`
    const h = Math.round(min / 60)
    if (h < 48) return `hace ${h} h`
    return `hace ${Math.round(h / 24)} días`
}

/** Enlace de WhatsApp con un mensaje corto según dónde se quedó. */
const enlaceWhatsApp = (r: Registro): string =>
    whatsappUrlDe([r.whatsapp, r.phone], mensajeRegistroIncompleto(r))

const RegistrosIncompletos = () => {
    const [registros, setRegistros] = useState<Registro[]>([])
    const [cargando, setCargando] = useState(true)
    const [error, setError] = useState('')
    // Vista tipo app (tarjetas) por defecto; la tabla sigue disponible.
    const [vista, setVista] = useEstadoRecordado<Vista>(
        'RegistrosIncompletos:vista',
        'tarjetas',
    )

    useEffect(() => {
        setCargando(true)
        setError('')
        const cancelar = onSnapshot(
            collection(db, 'RegistrosIncompletos'),
            (snap) => {
                setRegistros(
                    snap.docs
                        .filter((d) => !esDePrueba(d.data()))
                        .map((d) => ({ id: d.id, ...(d.data() as object) })),
                )
                setCargando(false)
            },
            () => {
                setError('No se pudieron cargar los registros incompletos.')
                setCargando(false)
            },
        )
        return cancelar
    }, [])

    const ordenados = useMemo(
        () =>
            [...registros].sort(
                (a, b) =>
                    (aFecha(b.actualizadoEn)?.getTime() || 0) -
                    (aFecha(a.actualizadoEn)?.getTime() || 0),
            ),
        [registros],
    )

    return (
        <div>
            {/* La lista se actualiza sola (onSnapshot): no hace falta botón. */}
            <EncabezadoApp
                titulo="Registros incompletos"
                subtitulo="Talleres que empezaron el registro en la app y no lo terminaron. Escríbeles por WhatsApp: el mensaje ya dice lo que les falta. Cada registro sale de la lista cuando el taller lo completa, o a los 30 días."
            />

            {error ? (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                    {error}
                </div>
            ) : cargando ? (
                <p className="text-sm text-gray-500">Cargando…</p>
            ) : !ordenados.length ? (
                <div className="sv-card rounded-3xl border border-gray-200 bg-white px-6 py-10 text-center text-sm text-gray-600">
                    No hay registros incompletos en este momento.
                </div>
            ) : (
                <>
                <div className="mb-3 flex items-center justify-between gap-3">
                    <p className="text-sm text-[#5B6078]">
                        {ordenados.length}{' '}
                        {ordenados.length === 1 ? 'registro sin terminar' : 'registros sin terminar'}
                    </p>
                    <SelectorVista vista={vista} onCambio={setVista} />
                </div>
                {vista === 'tarjetas' ? (
                    <ul className="flex flex-col gap-3">
                        {ordenados.map((r) => {
                            const numero = String(r.whatsapp || r.phone || '')
                            const enlace = enlaceWhatsApp(r)
                            const paso = pasoDe(r.paso)
                            const faltan = faltantesParaMostrar(r.paso, r.faltantes)
                            const alEntrar = sinDatosDelNegocio(r.paso, r.faltantes)
                            return (
                                <li
                                    key={r.id}
                                    className="flex flex-col gap-3 rounded-2xl border border-[#E3E5EE] bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:gap-4 sm:p-4"
                                >
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="truncate text-base font-semibold text-[#1F2344]">
                                                {r.nombre || 'Negocio sin nombre'}
                                            </p>
                                            <span className="text-xs text-[#5B6078]">
                                                {haceCuanto(aFecha(r.actualizadoEn))}
                                            </span>
                                        </div>
                                        <p className="mt-0.5 truncate text-sm text-[#5B6078]">
                                            {[r.responsable, r.email].filter(Boolean).join(' · ') || '—'}
                                        </p>
                                        <div className="mt-2 flex items-center gap-2">
                                            <div
                                                className="h-2 w-32 overflow-hidden rounded-full bg-[#E3E5EE]"
                                                role="progressbar"
                                                aria-valuemin={1}
                                                aria-valuemax={TOTAL_PASOS}
                                                aria-valuenow={paso}
                                                aria-valuetext={`Paso ${paso} de ${TOTAL_PASOS}`}
                                                aria-label="Avance del registro"
                                            >
                                                <div
                                                    className="h-full rounded-full bg-[#FCC800]"
                                                    style={{ width: `${(paso / TOTAL_PASOS) * 100}%` }}
                                                />
                                            </div>
                                            <span className="text-xs font-medium text-[#1F2344]">
                                                Paso {paso} de {TOTAL_PASOS} · {PASOS_REGISTRO[paso - 1]}
                                            </span>
                                        </div>
                                        {alEntrar ? (
                                            <p className="mt-1 text-xs text-[#5B6078]">
                                                Último avance reportado: al empezar los datos del negocio. Puede que ya haya llenado algo.
                                            </p>
                                        ) : null}
                                        {faltan.length ? (
                                            <div className="mt-2 flex flex-wrap gap-1.5">
                                                <span className="text-xs text-[#5B6078]">Le falta:</span>
                                                {faltan.map((f, i) => (
                                                    <span
                                                        key={`${f}-${i}`}
                                                        className="rounded-full bg-[#FFF4E0] px-2.5 py-0.5 text-xs font-medium text-[#955800]"
                                                    >
                                                        {f}
                                                    </span>
                                                ))}
                                            </div>
                                        ) : null}
                                    </div>
                                    <div className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end">
                                        <span className="text-sm text-[#1F2344]">{numero || '—'}</span>
                                        {enlace ? (
                                            <a
                                                href={enlace}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="inline-flex items-center gap-1.5 rounded-full bg-[#128C4B] px-4 py-2 text-sm font-semibold text-white hover:brightness-95"
                                            >
                                                <FaWhatsapp className="h-4 w-4" />
                                                Escribir
                                            </a>
                                        ) : null}
                                    </div>
                                </li>
                            )
                        })}
                    </ul>
                ) : (
                <div className="overflow-x-auto sv-card rounded-3xl border border-gray-200 bg-white shadow-sm">
                    <table className="min-w-full text-sm">
                        <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-600">
                            <tr>
                                <th className="px-4 py-3">Responsable</th>
                                <th className="px-4 py-3">Negocio</th>
                                <th className="px-4 py-3">Avance</th>
                                <th className="px-4 py-3">Qué le falta</th>
                                <th className="px-4 py-3">Última actividad</th>
                                <th className="px-4 py-3">Contacto</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {ordenados.map((r) => {
                                const numero = String(
                                    r.whatsapp || r.phone || '',
                                )
                                const enlace = enlaceWhatsApp(r)
                                return (
                                    <tr key={r.id} className="align-top">
                                        <td className="px-4 py-3">
                                            <div className="font-semibold text-gray-900">
                                                {r.responsable || '—'}
                                            </div>
                                            <div className="text-xs text-gray-500">
                                                {r.email || ''}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 text-gray-800">
                                            {r.nombre || '—'}
                                        </td>
                                        <td className="whitespace-nowrap px-4 py-3 text-gray-800">
                                            Paso {pasoDe(r.paso)} de {TOTAL_PASOS} · {PASOS_REGISTRO[pasoDe(r.paso) - 1]}
                                        </td>
                                        <td className="px-4 py-3 text-gray-700">
                                            {faltantesParaMostrar(r.paso, r.faltantes).join(', ') || '—'}
                                        </td>
                                        <td className="whitespace-nowrap px-4 py-3 text-gray-700">
                                            {haceCuanto(
                                                aFecha(r.actualizadoEn),
                                            )}
                                        </td>
                                        <td className="whitespace-nowrap px-4 py-3">
                                            <div className="mb-1 text-gray-800">
                                                {numero || '—'}
                                            </div>
                                            {enlace ? (
                                                <a
                                                    href={enlace}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#128C4B] px-3 py-1.5 text-xs font-semibold text-white hover:brightness-95"
                                                >
                                                    <FaWhatsapp className="h-4 w-4" />
                                                    Escribir
                                                </a>
                                            ) : null}
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
                )}
                </>
            )}
        </div>
    )
}

export default RegistrosIncompletos
