// Sección del panel con pestañas (rediseño, fase 1). Cada pestaña muestra una
// pantalla que ya existía, sin cambiarla. La pestaña elegida va en la URL
// (?vista=…), así un enlace o «Atrás» vuelve al mismo lugar. Solo se ven las
// pestañas que el rol puede abrir; si queda una sola, no se dibuja la barra.
import { Suspense, type ComponentType, type LazyExoticComponent } from 'react'
import { useSearchParams } from 'react-router-dom'
import Tabs from '@/components/ui/Tabs'
import Loading from '@/components/shared/Loading'
import { useAppSelector } from '@/store'
import { ADMIN } from '@/constants/roles.constant'
import usePendientesAdmin, { type PendientesAdmin } from '@/utils/hooks/usePendientesAdmin'

export const PARAM_VISTA = 'vista'

export type Pestana = {
    clave: string
    titulo: string
    authority: string[]
    // Pantallas con props opcionales (p. ej. Pagos con tallerUid) también sirven.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Componente: LazyExoticComponent<ComponentType<any>>
    /** Contador de pendientes junto al título (solo para el administrador). */
    contador?: 'enEspera' | 'pagosPorValidar' | 'registrosIncompletos' | 'vencenHoy'
}

/** Pestañas que el rol puede ver. Función pura. */
export const pestanasVisibles = (pestanas: Pestana[], roles: string[]) =>
    pestanas.filter((p) => p.authority.some((r) => roles.includes(r)))

/** Pestaña activa: la de la URL si se puede ver; si no, la primera. Función pura. */
export const pestanaActiva = (visibles: Pestana[], deUrl: string | null) =>
    visibles.find((p) => p.clave === deUrl) || visibles[0]

const { TabNav, TabList } = Tabs

const SeccionConPestanas = ({
    pestanas,
    conservar = [],
}: {
    pestanas: Pestana[]
    /** Parámetros de la URL que siguen al cambiar de pestaña (p. ej. el negocio en Actividad). */
    conservar?: string[]
}) => {
    const roles = useAppSelector((s) => s.auth.user.authority) || []
    const [params, setParams] = useSearchParams()
    const visibles = pestanasVisibles(pestanas, roles)
    const activa = pestanaActiva(visibles, params.get(PARAM_VISTA))
    const conContador = roles.includes(ADMIN) && visibles.some((p) => p.contador)
    const pendientes: PendientesAdmin = usePendientesAdmin(conContador)

    if (!activa) return null

    // Al cambiar de pestaña se dejan los filtros de la anterior (cada pantalla
    // recuerda los suyos), salvo los compartidos de la sección.
    const cambiar = (clave: string) => {
        if (clave === activa.clave) return
        const next = new URLSearchParams({ [PARAM_VISTA]: clave })
        for (const p of conservar) {
            const v = params.get(p)
            if (v) next.set(p, v)
        }
        setParams(next)
    }

    const { Componente } = activa
    return (
        <div className="flex flex-col h-full min-h-0">
            {visibles.length > 1 && (
                <Tabs
                    className="mb-4"
                    value={activa.clave}
                    variant="pill"
                    onChange={(v) => cambiar(String(v))}
                >
                    <TabList>
                        {visibles.map((p) => {
                            const n = p.contador && conContador ? pendientes[p.contador] : 0
                            return (
                                <TabNav key={p.clave} value={p.clave}>
                                    {p.titulo}
                                    {typeof n === 'number' && n > 0 ? (
                                        <span className="ml-2 rounded-full bg-[#FCC800] px-2 text-xs font-semibold text-[#151D61]">
                                            {n}
                                        </span>
                                    ) : null}
                                </TabNav>
                            )
                        })}
                    </TabList>
                </Tabs>
            )}
            <div className="flex-1 min-h-0">
                <Suspense fallback={<Loading loading />}>
                    <Componente key={activa.clave} />
                </Suspense>
            </div>
        </div>
    )
}

export default SeccionConPestanas
