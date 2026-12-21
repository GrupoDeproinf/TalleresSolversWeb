// Rutas viejas del panel → su sección nueva (rediseño, fase 1). Se conservan
// los parámetros (?estado=…, ?q=…) y se agrega la pestaña. Así siguen
// funcionando los marcadores, los enlaces internos y los de los correos.
import { Navigate, useLocation } from 'react-router-dom'
import { PARAM_VISTA } from './SeccionConPestanas'

/** Destino con los parámetros de la ruta vieja más la pestaña. Función pura. */
export const destinoRedireccion = (ruta: string, vista: string | undefined, busquedaVieja: string) => {
    const p = new URLSearchParams(busquedaVieja)
    if (vista) p.set(PARAM_VISTA, vista)
    const q = p.toString()
    return `${ruta}${q ? `?${q}` : ''}`
}

const Redirigir = ({ a, vista }: { a: string; vista?: string }) => {
    const { search, hash } = useLocation()
    return <Navigate replace to={destinoRedireccion(a, vista, search) + (hash || '')} />
}

export default Redirigir
