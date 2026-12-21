import { lazy } from 'react'
import {
    APP_PREFIX_PATH,
    CERTIFIER_DASHBOARD_PATH,
    TALLER_DASHBOARD_PATH,
} from '@/constants/route.constant'
import { ADMIN, CERTIFIER, SUPPORT, USER } from '@/constants/roles.constant'
import type { Routes } from '@/@types/routes'
import { RUTA_SECCION } from '@/views/secciones/rutas'

// Rediseño del panel (fase 1): seis secciones para el personal. Las rutas
// viejas redirigen a su sección y pestaña conservando los parámetros, así
// siguen funcionando marcadores y enlaces. La sección de destino decide quién
// puede verla (las redirecciones están abiertas a todos los roles).
const TODOS = [ADMIN, CERTIFIER, SUPPORT, USER]
type Seccion = 'Inicio' | 'Negocios' | 'Pagos' | 'Usuarios' | 'Actividad' | 'Configuracion'
const seccion = (nombre: Seccion) =>
    lazy(() => import('@/views/secciones/secciones').then((m) => ({ default: m[nombre] })))
const vieja = (key: string, path: string, ruta: string, vista?: string) => ({
    key,
    path,
    component: lazy(() =>
        import('@/views/secciones/Redirigir').then((m) => ({
            default: () => <m.default a={ruta} vista={vista} />,
        })),
    ),
    authority: TODOS,
})

const appsRoute: Routes = [
    { key: 'seccion.inicio', path: RUTA_SECCION.inicio, component: seccion('Inicio'), authority: [ADMIN] },
    { key: 'seccion.negocios', path: RUTA_SECCION.negocios, component: seccion('Negocios'), authority: [ADMIN, CERTIFIER, SUPPORT] },
    { key: 'seccion.pagos', path: RUTA_SECCION.pagos, component: seccion('Pagos'), authority: [ADMIN] },
    { key: 'seccion.usuarios', path: RUTA_SECCION.usuarios, component: seccion('Usuarios'), authority: [ADMIN, SUPPORT] },
    { key: 'seccion.actividad', path: RUTA_SECCION.actividad, component: seccion('Actividad'), authority: [ADMIN] },
    { key: 'seccion.configuracion', path: RUTA_SECCION.configuracion, component: seccion('Configuracion'), authority: [ADMIN] },
    {
        key: 'appsTaller.dashboard',
        path: TALLER_DASHBOARD_PATH,
        component: lazy(() => import('@/views/pages/TallerDashboard')),
        authority: [USER],
    },
    {
        key: 'appsCertifier.dashboard',
        path: CERTIFIER_DASHBOARD_PATH,
        component: lazy(() => import('@/views/pages/CertificadorDashboard')),
        authority: [CERTIFIER],
    },
    // El taller usa esta página en «Mi negocio»; el personal la ve en
    // Configuración › Servicios publicados.
    {
        key: 'appsServicesList.servicesList',
        path: `${APP_PREFIX_PATH}/services-list`,
        component: lazy(() => import('@/views/pages/ServicesList/servicesList')),
        authority: [ADMIN, USER],
    },
    {
        key: 'appsProfileGarage.profilegarage',
        path: `/profilegarage/:id`,
        component: lazy(
            () => import('@/views/pages/ProfileGarage/ProfileGarage'),
        ),
        authority: [ADMIN, USER, CERTIFIER, SUPPORT],
        meta: {
            header: '',
            headerContainer: true,
        },
    },
    // Rutas anteriores al rediseño.
    vieja('vieja.hoy', `${APP_PREFIX_PATH}/hoy`, RUTA_SECCION.inicio),
    vieja('vieja.estadisticas', `${APP_PREFIX_PATH}/sales/dashboard`, RUTA_SECCION.inicio, 'estadisticas'),
    vieja('vieja.negocios', `${APP_PREFIX_PATH}/garages`, RUTA_SECCION.negocios, 'lista'),
    vieja('vieja.mapa', `${APP_PREFIX_PATH}/garages_ubication`, RUTA_SECCION.negocios, 'mapa'),
    vieja('vieja.incompletos', `${APP_PREFIX_PATH}/registros-incompletos`, RUTA_SECCION.negocios, 'incompletos'),
    vieja('vieja.pagos', `${APP_PREFIX_PATH}/subscriptions`, RUTA_SECCION.pagos),
    vieja('vieja.validacion', `${APP_PREFIX_PATH}/paymentValidation`, RUTA_SECCION.pagos),
    vieja('vieja.usuarios', `${APP_PREFIX_PATH}/users`, RUTA_SECCION.usuarios),
    vieja('vieja.solicitudes', `${APP_PREFIX_PATH}/requestList`, RUTA_SECCION.actividad, 'solicitudes'),
    vieja('vieja.contactos', `${APP_PREFIX_PATH}/ServiceContact`, RUTA_SECCION.actividad, 'contactos'),
    vieja('vieja.puntuacion', `${APP_PREFIX_PATH}/Puntuacion`, RUTA_SECCION.actividad, 'resenas'),
    vieja('vieja.planes', `${APP_PREFIX_PATH}/plans`, RUTA_SECCION.configuracion, 'planes'),
    vieja('vieja.categorias', `${APP_PREFIX_PATH}/category`, RUTA_SECCION.configuracion, 'categorias'),
]

export default appsRoute
