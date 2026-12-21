// Nombre de un negocio que abre su ficha en el panel lateral (?negocio=<uid>)
// sin salir de la pantalla (rediseño del panel, fase 4). La pantalla que lo
// usa monta <PanelNegocio /> una vez.
import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PARAM_NEGOCIO } from './PanelNegocio'

type Props = { uid: string; children: ReactNode; className?: string; title?: string }

const EnlaceNegocio = ({ uid, children, className, title }: Props) => {
    const [params, setParams] = useSearchParams()
    return (
        <button
            type="button"
            className={`text-left ${className || ''}`}
            title={title || 'Abrir la ficha del negocio'}
            onClick={() => {
                const next = new URLSearchParams(params)
                next.set(PARAM_NEGOCIO, uid)
                next.delete('tab')
                setParams(next)
            }}
        >
            {children}
        </button>
    )
}

export default EnlaceNegocio
