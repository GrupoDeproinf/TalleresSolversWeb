// Configuración › Mantenimiento (solo administrador). Reúne las tareas
// puntuales que antes eran botones sueltos en Negocios y en Servicios
// publicados. Ninguna hace falta en el día a día: las Cloud Functions
// mantienen el índice y las calificaciones al día solas.
import { useEffect, useState, type ReactNode } from 'react'
import Button from '@/components/ui/Button'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import EncabezadoApp from '@/components/shared/EncabezadoApp'
import toast from '@/components/ui/toast'
import Notification from '@/components/ui/Notification'
import { backfillTalleresIndex } from '@/utils/talleresIndex'
import { backfillServiceRatings } from '@/utils/serviceRatings'
import { clearViewCache } from '@/utils/viewDataCache'
import DatosPrueba from './DatosPrueba'

type Tarea = {
    clave: 'indice' | 'calificaciones'
    titulo: string
    descripcion: ReactNode
    cuando: string
    boton: string
    enCurso: string
    /** Ejecuta la tarea y devuelve cuántos registros se actualizaron y cuántos fallaron. */
    ejecutar: () => Promise<{ updated: number; failed: number }>
    /** Texto del resultado, p. ej. «Se indexaron 120 negocios». */
    resumen: (updated: number) => string
    errorTitulo: string
    errorTexto: string
}

const TAREAS: Tarea[] = [
    {
        clave: 'indice',
        titulo: 'Reconstruir el índice de negocios',
        descripcion:
            'La lista de Negocios se lee de una copia reducida de cada ficha. Esto la vuelve a generar completa desde las fichas.',
        cuando: 'Úsalo si un negocio falta en la lista o sale con datos viejos.',
        boton: 'Reconstruir índice',
        enCurso: 'Reconstruyendo…',
        ejecutar: async () => {
            const r = await backfillTalleresIndex()
            clearViewCache('garages')
            return r
        },
        resumen: (n) => `Se indexaron ${n} negocios`,
        errorTitulo: 'No se pudo reconstruir',
        errorTexto: 'Ocurrió un error al reconstruir el índice de negocios.',
    },
    {
        clave: 'calificaciones',
        titulo: 'Recalcular calificaciones',
        descripcion:
            'Vuelve a calcular el promedio de estrellas y el número de reseñas de todos los servicios publicados.',
        cuando: 'Úsalo si las estrellas de un servicio no coinciden con sus reseñas.',
        boton: 'Recalcular calificaciones',
        enCurso: 'Recalculando…',
        ejecutar: async () => {
            const r = await backfillServiceRatings()
            clearViewCache('servicesList')
            clearViewCache('reviews')
            return r
        },
        resumen: (n) => `Se actualizaron ${n} servicios`,
        errorTitulo: 'No se pudo recalcular',
        errorTexto: 'Ocurrió un error al recalcular las calificaciones.',
    },
]

// La tarea en curso vive fuera del componente: si se cambia de pestaña y se
// vuelve mientras corre, el botón sigue bloqueado y no se lanza dos veces.
let tareaEnCurso: Tarea['clave'] | null = null
const avisar = new Set<(c: Tarea['clave'] | null) => void>()
const fijarEnCurso = (c: Tarea['clave'] | null) => {
    tareaEnCurso = c
    avisar.forEach((f) => f(c))
}

const ACTUALIZAR = 'Si tienes la lista abierta, pulsa «Actualizar».'

const Mantenimiento = () => {
    const [enCurso, setEnCurso] = useState<Tarea['clave'] | null>(tareaEnCurso)
    const [porConfirmar, setPorConfirmar] = useState<Tarea | null>(null)

    useEffect(() => {
        avisar.add(setEnCurso)
        setEnCurso(tareaEnCurso)
        return () => {
            avisar.delete(setEnCurso)
        }
    }, [])

    const ejecutar = async (tarea: Tarea) => {
        setPorConfirmar(null)
        if (tareaEnCurso) return
        fijarEnCurso(tarea.clave)
        try {
            const { updated, failed } = await tarea.ejecutar()
            if (failed > 0 && updated === 0) {
                toast.push(
                    <Notification title={tarea.errorTitulo} type="danger">
                        {`Fallaron los ${failed} registros. No se cambió nada.`}
                    </Notification>,
                )
            } else if (failed > 0) {
                toast.push(
                    <Notification title="Terminó con errores" type="warning">
                        {`${tarea.resumen(updated)}, pero ${failed} fallaron. Puedes volver a intentarlo. ${ACTUALIZAR}`}
                    </Notification>,
                )
            } else {
                toast.push(
                    <Notification title="Listo" type="success">
                        {`${tarea.resumen(updated)}. ${ACTUALIZAR}`}
                    </Notification>,
                )
            }
        } catch (error) {
            console.error(`Mantenimiento (${tarea.clave}):`, error)
            toast.push(
                <Notification title={tarea.errorTitulo} type="danger">
                    {tarea.errorTexto}
                </Notification>,
            )
        } finally {
            fijarEnCurso(null)
        }
    }

    return (
        <>
            <EncabezadoApp
                titulo="Mantenimiento"
                subtitulo="Tareas puntuales para corregir datos. No hacen falta en el día a día."
            />
            <div className="grid gap-4 md:grid-cols-2">
                {TAREAS.map((t) => (
                    <div
                        key={t.clave}
                        className="flex flex-col rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-600 dark:bg-gray-800"
                    >
                        <h4 className="text-base font-semibold text-[#151D61] dark:text-gray-100">{t.titulo}</h4>
                        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{t.descripcion}</p>
                        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{t.cuando}</p>
                        <div className="mt-4">
                            <Button
                                size="sm"
                                loading={enCurso === t.clave}
                                disabled={enCurso !== null && enCurso !== t.clave}
                                onClick={() => setPorConfirmar(t)}
                            >
                                {enCurso === t.clave ? t.enCurso : t.boton}
                            </Button>
                        </div>
                    </div>
                ))}
            </div>
            <DatosPrueba />
            <ConfirmDialog
                isOpen={porConfirmar !== null}
                type="warning"
                title={porConfirmar?.titulo}
                confirmText={porConfirmar?.boton}
                onClose={() => setPorConfirmar(null)}
                onRequestClose={() => setPorConfirmar(null)}
                onCancel={() => setPorConfirmar(null)}
                onConfirm={() => porConfirmar && ejecutar(porConfirmar)}
            >
                <p>
                    Recorre todos los registros y puede tardar unos minutos. ¿Continuar?
                </p>
            </ConfirmDialog>
        </>
    )
}

export default Mantenimiento
