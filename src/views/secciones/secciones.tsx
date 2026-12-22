// Las seis secciones del panel para el personal (rediseño, fase 1). Cada una
// reúne pantallas que antes eran entradas separadas del menú.
import { lazy } from 'react'
import { ADMIN, CERTIFIER, SUPPORT } from '@/constants/roles.constant'
import SeccionConPestanas, { type Pestana } from './SeccionConPestanas'
import { RUTA_SECCION, PARAMS_COMPARTIDOS_ACTIVIDAD } from './rutas'

export { RUTA_SECCION }

const PESTANAS: Record<keyof typeof RUTA_SECCION, Pestana[]> = {
    inicio: [
        { clave: 'pendientes', titulo: 'Pendientes', authority: [ADMIN], Componente: lazy(() => import('@/views/pages/Hoy')) },
        { clave: 'estadisticas', titulo: 'Estadísticas', authority: [ADMIN], Componente: lazy(() => import('@/views/sales/SalesDashboard')) },
    ],
    negocios: [
        { clave: 'lista', titulo: 'Lista', authority: [ADMIN, CERTIFIER, SUPPORT], Componente: lazy(() => import('@/views/pages/Garages')), contador: 'enEspera' },
        { clave: 'mapa', titulo: 'Mapa', authority: [ADMIN], Componente: lazy(() => import('@/views/pages/Garages_Ubication')) },
        { clave: 'incompletos', titulo: 'Registros incompletos', authority: [ADMIN, SUPPORT], Componente: lazy(() => import('@/views/pages/RegistrosIncompletos')), contador: 'registrosIncompletos' },
    ],
    pagos: [
        { clave: 'pagos', titulo: 'Pagos', authority: [ADMIN], Componente: lazy(() => import('@/views/pages/Subscriptions')) },
    ],
    // Fase 4: conductores y personal por separado (antes, una sola lista).
    usuarios: [
        {
            clave: 'conductores',
            titulo: 'Conductores',
            authority: [ADMIN, SUPPORT],
            Componente: lazy(() =>
                import('@/views/pages/Users/Users').then((m) => ({ default: () => <m.default grupo="conductores" /> })),
            ),
        },
        {
            clave: 'personal',
            titulo: 'Personal',
            authority: [ADMIN, SUPPORT],
            Componente: lazy(() =>
                import('@/views/pages/Users/Users').then((m) => ({ default: () => <m.default grupo="personal" /> })),
            ),
        },
    ],
    actividad: [
        { clave: 'solicitudes', titulo: 'Solicitudes', authority: [ADMIN], Componente: lazy(() => import('@/views/pages/RequestList/RequestAndServices')) },
        { clave: 'contactos', titulo: 'Contactos a talleres', authority: [ADMIN], Componente: lazy(() => import('@/views/pages/ServiceContact')) },
        { clave: 'resenas', titulo: 'Reseñas', authority: [ADMIN], Componente: lazy(() => import('@/views/pages/Puntuacion')) },
    ],
    configuracion: [
        { clave: 'planes', titulo: 'Planes', authority: [ADMIN], Componente: lazy(() => import('@/views/pages/Plans')) },
        { clave: 'categorias', titulo: 'Categorías', authority: [ADMIN], Componente: lazy(() => import('@/views/pages/Category')) },
        { clave: 'servicios', titulo: 'Servicios publicados', authority: [ADMIN], Componente: lazy(() => import('@/views/pages/ServicesList/servicesList')) },
        { clave: 'mantenimiento', titulo: 'Mantenimiento', authority: [ADMIN], Componente: lazy(() => import('@/views/pages/Mantenimiento')) },
    ],
}

export const Inicio = () => <SeccionConPestanas pestanas={PESTANAS.inicio} />
export const Negocios = () => <SeccionConPestanas pestanas={PESTANAS.negocios} />
export const Pagos = () => <SeccionConPestanas pestanas={PESTANAS.pagos} />
export const Usuarios = () => <SeccionConPestanas pestanas={PESTANAS.usuarios} />
export const Actividad = () => (
    <SeccionConPestanas pestanas={PESTANAS.actividad} conservar={PARAMS_COMPARTIDOS_ACTIVIDAD} />
)
export const Configuracion = () => <SeccionConPestanas pestanas={PESTANAS.configuracion} />
