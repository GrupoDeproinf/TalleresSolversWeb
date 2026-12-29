import { esDePrueba } from '@/utils/datosPrueba'
// Embudo de talleres (idea revisada en 21st.dev, hecha con el estilo del
// panel): cuántos negocios llegan a cada paso y cuántos se quedan en el
// camino. Cada barra es tan ancha como su cantidad frente a la primera.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
    collection,
    getCountFromServer,
    getDocs,
    query,
    where,
} from 'firebase/firestore'
import { db } from '@/configs/firebaseAssets.config'
import { APP_PREFIX_PATH } from '@/constants/route.constant'
import {
    calcularEmbudo,
    estaEliminado,
    porcentaje,
    type EtapaEmbudo,
    type TallerParaEmbudo,
} from '@/utils/embudoTalleres'

type Datos = {
    etapas: EtapaEmbudo[]
    enRevision: number
    sinTerminar: number | null
}

const enEspera = (status: unknown) =>
    String(status ?? '').toLowerCase().includes('esper')

const EmbudoTalleres = () => {
    const [datos, setDatos] = useState<Datos | null>(null)
    const [error, setError] = useState('')

    useEffect(() => {
        let vivo = true
        const cargar = async () => {
            try {
                const [talleresSnap, serviciosSnap] = await Promise.all([
                    getDocs(query(collection(db, 'Usuarios'), where('typeUser', '==', 'Taller'))),
                    getDocs(query(collection(db, 'Servicios'), where('estatus', '==', true))),
                ])
                // Los borradores se borran a los 30 días: es un dato aparte,
                // no la primera etapa. Si no se puede contar, no se muestra.
                let sinTerminar: number | null = null
                try {
                    const c = await getCountFromServer(collection(db, 'RegistrosIncompletos'))
                    sinTerminar = c.data().count
                } catch (e) {
                    console.warn('Embudo: no se pudieron contar los registros sin terminar', e)
                }
                // Los negocios marcados como de prueba (Mantenimiento) no cuentan.
                const talleres: TallerParaEmbudo[] = talleresSnap.docs
                    .filter((d) => !esDePrueba(d.data()))
                    .map((d) => ({
                    uid: d.id,
                    ...(d.data() as Omit<TallerParaEmbudo, 'uid'>),
                }))
                const uidsConServicio = new Set<string>()
                serviciosSnap.forEach((d) => {
                    if (esDePrueba(d.data())) return
                    const uid = String((d.data() as { uid_taller?: unknown }).uid_taller ?? '').trim()
                    if (uid) uidsConServicio.add(uid)
                })
                if (!vivo) return
                setDatos({
                    etapas: calcularEmbudo(talleres, uidsConServicio, new Date()),
                    enRevision: talleres.filter((t) => !estaEliminado(t.status) && enEspera(t.status)).length,
                    sinTerminar,
                })
            } catch (e) {
                console.error('Embudo de talleres:', e)
                if (vivo) setError('No se pudo calcular el embudo. Recarga la página para intentarlo de nuevo.')
            }
        }
        cargar()
        return () => {
            vivo = false
        }
    }, [])

    const primero = datos?.etapas[0]?.cantidad ?? 0

    return (
        <div className="sv-card rounded-3xl bg-white overflow-hidden flex flex-col">
            <div className="sv-head px-4 py-2">
                <h3 className="text-sm font-semibold text-gray-800">Embudo de talleres</h3>
                <p className="text-xs text-gray-500">
                    Estado actual de los talleres, sin filtro por fecha de registro
                </p>
            </div>
            <div className="p-4">
                {error ? (
                    <p className="text-sm text-red-600" role="alert">{error}</p>
                ) : !datos ? (
                    <div className="space-y-3" aria-busy="true" aria-label="Cargando el embudo">
                        {[100, 80, 60, 40, 20].map((w) => (
                            <div key={w} className="h-9 rounded-full bg-[#E8EAF2] animate-pulse" style={{ width: `${w}%` }} />
                        ))}
                    </div>
                ) : (
                    <>
                        <ol className="space-y-1">
                            {datos.etapas.map((etapa, i) => {
                                // Una etapa en cero queda sin barra; el mínimo solo hace visibles las pequeñas.
                                const ancho = primero > 0 && etapa.cantidad > 0 ? Math.max((etapa.cantidad / primero) * 100, 1.5) : 0
                                const anterior = i > 0 ? datos.etapas[i - 1].cantidad : null
                                const pasa = anterior != null ? porcentaje(etapa.cantidad, anterior) : null
                                return (
                                    <li key={etapa.clave}>
                                        {i > 0 ? (
                                            <p className="text-xs text-gray-500 pl-1 py-0.5">
                                                {pasa == null ? '—' : `↓ ${pasa} % de la etapa anterior`}
                                                {anterior != null && anterior > etapa.cantidad
                                                    ? ` · ${anterior - etapa.cantidad} no llegan a esta etapa`
                                                    : ''}
                                            </p>
                                        ) : null}
                                        <div className="flex items-center gap-3">
                                            <div className="flex-1 min-w-0">
                                                <div
                                                    aria-hidden
                                                    className={`h-9 rounded-full ${i === datos.etapas.length - 1 ? 'bg-[#FCC800]' : 'bg-[#151D61]'}`}
                                                    style={{ width: `${ancho}%` }}
                                                />
                                            </div>
                                            <div className="w-56 shrink-0">
                                                <p className="text-sm font-semibold text-gray-800">
                                                    {etapa.cantidad.toLocaleString('es-VE')} · {etapa.nombre}
                                                </p>
                                                <p className="text-xs text-gray-500">{etapa.detalle}</p>
                                            </div>
                                        </div>
                                    </li>
                                )
                            })}
                        </ol>
                        <div className="mt-4 pt-3 border-t border-gray-100 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                            <Link
                                className="text-[#151D61] underline"
                                to={`${APP_PREFIX_PATH}/garages?estado=${encodeURIComponent('En espera por aprobación')}`}
                            >
                                {datos.enRevision.toLocaleString('es-VE')} en revisión ahora
                            </Link>
                            {datos.sinTerminar != null ? (
                                <Link className="text-[#151D61] underline" to={`${APP_PREFIX_PATH}/registros-incompletos`}>
                                    {datos.sinTerminar.toLocaleString('es-VE')} registros sin terminar (se guardan hasta 30 días)
                                </Link>
                            ) : null}
                        </div>
                    </>
                )}
            </div>
        </div>
    )
}

export default EmbudoTalleres
