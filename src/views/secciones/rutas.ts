// Rutas de las seis secciones del panel (rediseño, fase 1). Aparte de los
// componentes para que el menú y las rutas no carguen las pantallas.
import { APP_PREFIX_PATH } from '@/constants/route.constant'

export const RUTA_SECCION = {
    inicio: `${APP_PREFIX_PATH}/inicio`,
    negocios: `${APP_PREFIX_PATH}/negocios`,
    pagos: `${APP_PREFIX_PATH}/pagos`,
    usuarios: `${APP_PREFIX_PATH}/usuarios`,
    actividad: `${APP_PREFIX_PATH}/actividad`,
    configuracion: `${APP_PREFIX_PATH}/configuracion`,
} as const

/** Negocio elegido en Actividad (?taller=<uid>); sigue al cambiar de pestaña. */
export const PARAM_FILTRO_NEGOCIO = 'taller'
export const PARAMS_COMPARTIDOS_ACTIVIDAD = [PARAM_FILTRO_NEGOCIO]
