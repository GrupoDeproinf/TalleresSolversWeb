// Inicio del administrador como bandeja de pendientes (rediseño del panel,
// fase 3). Cada pendiente se resuelve aquí mismo: un negocio por revisar o un
// pago por validar abren la ficha en el panel lateral (en la pestaña que toca),
// y a los registros sin terminar y a los planes que vencen se les escribe por
// WhatsApp. Las gráficas están en Inicio › Estadísticas.
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import {
    HiOutlineCalendar,
    HiOutlineCreditCard,
    HiOutlineDocumentSearch,
    HiOutlineOfficeBuilding,
} from 'react-icons/hi'
import { FaWhatsapp } from 'react-icons/fa'
import SolversHero from '@/views/sales/SalesDashboard/components/SolversHero'
import '@/views/sales/SalesDashboard/solversDashboard.css'
import usePendientesAdmin from '@/utils/hooks/usePendientesAdmin'
import { useAppSelector } from '@/store'
import { APP_PREFIX_PATH } from '@/constants/route.constant'
import { whatsappUrl } from '@/utils/whatsapp'
import PanelNegocio, { PARAM_NEGOCIO } from '@/views/pages/Garages/PanelNegocio'

export const RUTAS_PENDIENTES = {
    enEspera: `${APP_PREFIX_PATH}/negocios?vista=lista&estado=${encodeURIComponent('En espera por aprobación')}`,
    pagos: `${APP_PREFIX_PATH}/pagos?estado=pendiente`,
    vencen: `${APP_PREFIX_PATH}/negocios?vista=lista&estado=Vencidos`,
    registros: `${APP_PREFIX_PATH}/negocios?vista=incompletos`,
}

/** Filas que se muestran por grupo; el resto, en «Ver los N». */
export const FILAS_POR_GRUPO = 5

const inicioDelDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** «hoy», «ayer», «hace 3 días». Función pura. */
export const haceDias = (fecha: Date | null, ahora = new Date()) => {
    if (!fecha) return ''
    const dias = Math.round((inicioDelDia(ahora) - inicioDelDia(fecha)) / 86400000)
    if (dias <= 0) return 'hoy'
    if (dias === 1) return 'ayer'
    return `hace ${dias} días`
}

const textoVencimiento = (fecha: Date) => {
    const dias = Math.round((inicioDelDia(fecha) - inicioDelDia(new Date())) / 86400000)
    if (dias <= 0) return 'Vence hoy'
    if (dias === 1) return 'Vence mañana'
    return `Vence el ${fecha.toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric' })}`
}

const BotonWhatsapp = ({ enlace, nombre }: { enlace: string; nombre: string }) =>
    enlace ? (
        <a
            href={enlace}
            target="_blank"
            rel="noreferrer"
            title="Escribir por WhatsApp"
            aria-label={`Escribir a ${nombre} por WhatsApp`}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#25D366]/10 text-[#128C7E] hover:bg-[#25D366]/20"
        >
            <FaWhatsapp className="h-5 w-5" />
        </a>
    ) : null

type GrupoProps = {
    titulo: string
    detalle: string
    Icono: typeof HiOutlineCalendar
    total: number
    vacio: string
    verTodos?: string
    listo: boolean
    children: ReactNode
}

const Grupo = ({ titulo, detalle, Icono, total, vacio, verTodos, listo, children }: GrupoProps) => (
    <section className="flex flex-col rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
        <div className="mb-1 flex items-center gap-2">
            <Icono className="h-5 w-5 text-[#151D61]" />
            <h2 className="sv-sin-raya text-lg font-bold text-[#151D61]">{titulo}</h2>
            {total > 0 ? (
                <span className="rounded-full bg-[#FCC800] px-2 text-xs font-semibold text-[#151D61]">
                    {total}
                </span>
            ) : null}
        </div>
        <p className="mb-3 text-sm text-gray-500">{detalle}</p>
        {listo && total === 0 ? (
            <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-500">{vacio}</p>
        ) : (
            <ul className="divide-y divide-gray-100">{children}</ul>
        )}
        {verTodos && total > FILAS_POR_GRUPO ? (
            <Link to={verTodos} className="mt-3 text-sm font-semibold text-[#151D61] hover:underline">
                Ver los {total}
            </Link>
        ) : null}
    </section>
)

const Hoy = () => {
    const navigate = useNavigate()
    const [params, setParams] = useSearchParams()
    const nombre = useAppSelector((state) => state.auth.user.userName)
    const p = usePendientesAdmin()

    // Abre la ficha del negocio en el panel lateral, en la pestaña indicada.
    const abrirFicha = (uid: string, pestana: 'documentos' | 'planes') => {
        if (!uid) return
        const next = new URLSearchParams(params)
        next.set(PARAM_NEGOCIO, uid)
        next.set('tab', pestana)
        setParams(next)
    }

    const fila = 'flex items-center gap-3 py-2.5'
    const botonFila = 'min-w-0 flex-1 text-left'
    const accion =
        'shrink-0 rounded-full bg-[#151D61] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#151D61]/90 disabled:opacity-40'

    return (
        <div className="sv-dash flex flex-col gap-4">
            <PanelNegocio />
            <SolversHero
                nombre={nombre}
                enEspera={p.enEspera}
                pagosPorValidar={p.pagosPorValidar}
                vencenHoy={p.vencenHoy}
                registrosIncompletos={p.registrosIncompletos}
                irA={(ruta) => navigate(ruta)}
                rutas={RUTAS_PENDIENTES}
            />
            {!p.listo && <p className="text-sm text-gray-500">Contando pendientes…</p>}
            {p.error && (
                <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
                    No pudimos leer todos los datos. Las cifras pueden no estar completas;
                    recarga la página en un momento.
                </p>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
                <Grupo
                    titulo="Negocios por revisar"
                    detalle="Revisa sus documentos y apruébalos o recházalos desde su ficha."
                    Icono={HiOutlineOfficeBuilding}
                    total={p.porRevisar.length}
                    vacio="No hay negocios esperando revisión."
                    verTodos={RUTAS_PENDIENTES.enEspera}
                    listo={p.listo}
                >
                    {p.porRevisar.slice(0, FILAS_POR_GRUPO).map((n) => (
                        <li key={n.uid} className={fila}>
                            <button type="button" className={botonFila} onClick={() => abrirFicha(n.uid, 'documentos')}>
                                <span className="block truncate font-semibold text-[#151D61] hover:underline">
                                    {n.nombre}
                                </span>
                                <span className="block truncate text-xs text-gray-500">
                                    {[
                                        n.faltanDocumentos ? 'Faltan documentos' : 'Listo para revisar',
                                        n.ciudad,
                                        n.desde ? `registrado ${haceDias(n.desde)}` : '',
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </span>
                            </button>
                            <button type="button" className={accion} onClick={() => abrirFicha(n.uid, 'documentos')}>
                                Revisar
                            </button>
                        </li>
                    ))}
                </Grupo>

                <Grupo
                    titulo="Pagos por validar"
                    detalle="Se abre la ficha del negocio en «Plan y pagos» para validarlo o rechazarlo."
                    Icono={HiOutlineCreditCard}
                    total={p.pagos.length}
                    vacio="No hay pagos por validar."
                    verTodos={RUTAS_PENDIENTES.pagos}
                    listo={p.listo}
                >
                    {p.pagos.slice(0, FILAS_POR_GRUPO).map((pg) => (
                        <li key={pg.uid} className={fila}>
                            <button type="button" className={botonFila} onClick={() => abrirFicha(pg.tallerUid, 'planes')}>
                                <span className="block truncate font-semibold text-[#151D61] hover:underline">
                                    {pg.negocio}
                                </span>
                                <span className="block truncate text-xs text-gray-500">
                                    {[pg.plan, pg.metodo, pg.fecha ? `reportado ${haceDias(pg.fecha)}` : '']
                                        .filter(Boolean)
                                        .join(' · ')}
                                </span>
                            </button>
                            <button
                                type="button"
                                className={accion}
                                disabled={!pg.tallerUid}
                                onClick={() => abrirFicha(pg.tallerUid, 'planes')}
                            >
                                Validar
                            </button>
                        </li>
                    ))}
                </Grupo>

                <Grupo
                    titulo="Registros sin terminar"
                    detalle="Empezaron a registrar su negocio y no terminaron. Escríbeles para ayudarlos."
                    Icono={HiOutlineDocumentSearch}
                    total={p.incompletos.length}
                    vacio="No hay registros sin terminar."
                    verTodos={RUTAS_PENDIENTES.registros}
                    listo={p.listo}
                >
                    {p.incompletos.slice(0, FILAS_POR_GRUPO).map((r) => (
                        <li key={r.id} className={fila}>
                            <div className="min-w-0 flex-1">
                                <span className="block truncate font-semibold text-[#151D61]">{r.nombre}</span>
                                <span className="block truncate text-xs text-gray-500">
                                    {[
                                        r.responsable,
                                        r.paso ? `Paso ${r.paso} de 3` : '',
                                        r.actualizado ? `última vez ${haceDias(r.actualizado)}` : '',
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </span>
                            </div>
                            <BotonWhatsapp
                                nombre={r.nombre}
                                enlace={whatsappUrl(
                                    r.telefono,
                                    `Hola${r.responsable ? ` ${r.responsable}` : ''}, te escribimos de Solvers. Vimos que empezaste a registrar ${r.nombre} y no terminaste. ¿Te ayudamos a completarlo?`,
                                )}
                            />
                        </li>
                    ))}
                </Grupo>

                <Grupo
                    titulo="Vencen esta semana"
                    detalle="Escríbeles antes de que se les apague el plan."
                    Icono={HiOutlineCalendar}
                    total={p.proximosVencimientos.length}
                    vacio="Ningún plan vence en los próximos 7 días."
                    verTodos={RUTAS_PENDIENTES.vencen}
                    listo={p.listo}
                >
                    {p.proximosVencimientos.slice(0, FILAS_POR_GRUPO).map((v) => (
                        <li key={v.uid} className={fila}>
                            <button type="button" className={botonFila} onClick={() => abrirFicha(v.uid, 'planes')}>
                                <span className="block truncate font-semibold text-[#151D61] hover:underline">
                                    {v.nombre}
                                </span>
                                <span className="block text-xs text-gray-500">{textoVencimiento(v.fechaFin)}</span>
                            </button>
                            <BotonWhatsapp
                                nombre={v.nombre}
                                enlace={whatsappUrl(
                                    v.telefono,
                                    `Hola, te escribimos de Solvers. Tu plan de ${v.nombre} ${textoVencimiento(v.fechaFin).toLowerCase()}. ¿Te ayudamos a renovarlo?`,
                                )}
                            />
                        </li>
                    ))}
                </Grupo>
            </div>
        </div>
    )
}

export default Hoy
