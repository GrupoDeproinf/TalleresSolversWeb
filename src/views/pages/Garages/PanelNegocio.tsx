// Panel lateral del negocio (rediseño del panel, fase 2). Al tocar un
// negocio en la lista se abre su ficha al costado, sin salir de Negocios.
// El negocio abierto va en la URL (?negocio=<uid>): «Atrás» lo cierra y el
// enlace se puede compartir. La página /profilegarage/<uid> sigue existiendo
// para verla completa.
import { lazy, Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Drawer from '@/components/ui/Drawer'
import Loading from '@/components/shared/Loading'

export const PARAM_NEGOCIO = 'negocio'

const Ficha = lazy(() =>
    import('@/views/pages/ProfileGarage/ProfileGarage').then((m) => ({ default: m.ProfileGarage })),
)

/** Ancho del panel: casi toda la pantalla en teléfonos, hasta 1180 px. Función pura. */
export const anchoPanel = (anchoVentana: number) =>
    Math.max(320, Math.min(1180, Math.round(anchoVentana * 0.92)))

const PanelNegocio = () => {
    const [params, setParams] = useSearchParams()
    const uid = params.get(PARAM_NEGOCIO) || ''
    const [ancho, setAncho] = useState(() => anchoPanel(window.innerWidth))

    useEffect(() => {
        const alCambiar = () => setAncho(anchoPanel(window.innerWidth))
        window.addEventListener('resize', alCambiar)
        return () => window.removeEventListener('resize', alCambiar)
    }, [])

    const abrir = (id: string) => {
        const next = new URLSearchParams(params)
        next.set(PARAM_NEGOCIO, id)
        next.delete('tab')
        setParams(next)
    }
    const cerrar = () => {
        const next = new URLSearchParams(params)
        next.delete(PARAM_NEGOCIO)
        next.delete('tab')
        setParams(next)
    }

    return (
        <Drawer
            isOpen={Boolean(uid)}
            placement="right"
            width={ancho}
            bodyClass="p-0 overflow-y-auto bg-slate-50/50"
            closable
            onClose={cerrar}
            onRequestClose={cerrar}
        >
            {uid ? (
                <Suspense fallback={<Loading loading />}>
                    <Ficha key={uid} enPanel idNegocio={uid} onCerrar={cerrar} onIrANegocio={abrir} />
                </Suspense>
            ) : null}
        </Drawer>
    )
}

export default PanelNegocio
