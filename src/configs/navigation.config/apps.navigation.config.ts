import {
    APP_PREFIX_PATH,
    CERTIFIER_DASHBOARD_PATH,
    TALLER_DASHBOARD_PATH,
} from '@/constants/route.constant'
import { NAV_ITEM_TYPE_TITLE, NAV_ITEM_TYPE_ITEM } from '@/constants/navigation.constant'
import { ADMIN, CERTIFIER, SUPPORT, USER } from '@/constants/roles.constant'
import type { NavigationTree } from '@/@types/navigation'
import { RUTA_SECCION } from '@/views/secciones/rutas'

// Menú del personal: seis secciones (rediseño, fase 1). Inicio (pendientes y
// estadísticas), Negocios (lista, mapa y registros incompletos), Pagos,
// Usuarios, Actividad (solicitudes, contactos y reseñas) y Configuración
// (planes, categorías y servicios publicados). El certificador ve «Mis
// revisiones» y Negocios; soporte, Negocios y Usuarios.
// `key` debe coincidir con la `key` de la ruta para que se marque la activa.
const appsNavigationConfig: NavigationTree[] = [
    {
        key: 'grupo.miNegocio',
        path: '',
        title: 'Mi negocio',
        translateKey: 'Mi negocio',
        icon: '',
        type: NAV_ITEM_TYPE_TITLE,
        authority: [USER],
        subMenu: [
            {
                key: 'appsTaller.dashboard',
                path: TALLER_DASHBOARD_PATH,
                title: 'Dashboard',
                translateKey: 'Dashboard',
                icon: 'svDashboard',
                type: NAV_ITEM_TYPE_ITEM,
                authority: [USER],
                subMenu: [],
            },
            {
                key: 'appsProfileGarage.profilegarage',
                path: `/profilegarage/:id`,
                title: 'Mi Perfil',
                translateKey: 'Mi Perfil',
                icon: 'svPerfil',
                type: NAV_ITEM_TYPE_ITEM,
                authority: [USER],
                subMenu: [],
            },
            {
                key: 'appsServicesList.servicesList',
                path: `${APP_PREFIX_PATH}/services-list`,
                title: 'Lista de Servicios',
                translateKey: 'Lista de Servicios',
                icon: 'svServicios',
                type: NAV_ITEM_TYPE_ITEM,
                authority: [USER],
                subMenu: [],
            },
        ],
    },
    {
        key: 'grupo.panel',
        path: '',
        title: 'Panel',
        translateKey: 'Panel',
        icon: '',
        type: NAV_ITEM_TYPE_TITLE,
        authority: [ADMIN, CERTIFIER, SUPPORT],
        subMenu: [
            {
                key: 'seccion.inicio',
                path: RUTA_SECCION.inicio,
                title: 'Inicio',
                translateKey: 'Inicio',
                icon: 'svInicio',
                type: NAV_ITEM_TYPE_ITEM,
                authority: [ADMIN],
                subMenu: [],
            },
            {
                key: 'appsCertifier.dashboard',
                path: CERTIFIER_DASHBOARD_PATH,
                title: 'Mis revisiones',
                translateKey: 'Mis revisiones',
                icon: 'svCertificador',
                type: NAV_ITEM_TYPE_ITEM,
                authority: [CERTIFIER],
                subMenu: [],
            },
            {
                key: 'seccion.negocios',
                path: RUTA_SECCION.negocios,
                title: 'Negocios',
                translateKey: 'Negocios',
                icon: 'svNegocios',
                type: NAV_ITEM_TYPE_ITEM,
                authority: [ADMIN, CERTIFIER, SUPPORT],
                badge: 'enEspera',
                subMenu: [],
            },
            {
                key: 'seccion.pagos',
                path: RUTA_SECCION.pagos,
                title: 'Pagos',
                translateKey: 'Pagos',
                icon: 'svPagos',
                type: NAV_ITEM_TYPE_ITEM,
                authority: [ADMIN],
                badge: 'pagosPorValidar',
                subMenu: [],
            },
            {
                key: 'seccion.usuarios',
                path: RUTA_SECCION.usuarios,
                title: 'Usuarios',
                translateKey: 'Usuarios',
                icon: 'svUsuarios',
                type: NAV_ITEM_TYPE_ITEM,
                authority: [ADMIN, SUPPORT],
                subMenu: [],
            },
            {
                key: 'seccion.actividad',
                path: RUTA_SECCION.actividad,
                title: 'Actividad',
                translateKey: 'Actividad',
                icon: 'svActividad',
                type: NAV_ITEM_TYPE_ITEM,
                authority: [ADMIN],
                subMenu: [],
            },
            {
                key: 'seccion.configuracion',
                path: RUTA_SECCION.configuracion,
                title: 'Configuración',
                translateKey: 'Configuración',
                icon: 'svConfiguracion',
                type: NAV_ITEM_TYPE_ITEM,
                authority: [ADMIN],
                subMenu: [],
            },
        ],
    },
]

export default appsNavigationConfig
