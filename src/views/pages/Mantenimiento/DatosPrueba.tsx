// Mantenimiento › Datos de prueba. Busca registros que parecen de prueba y
// los muestra en una lista que se puede descargar. El administrador decide
// cuáles lo son y los marca (`es_prueba: true`): el panel los oculta en
// Inicio, Negocios, Usuarios, Actividad y Estadísticas. No se borra nada y
// la marca se puede quitar aquí mismo.
import { useMemo, useState } from 'react'
import {
    collection,
    deleteField,
    doc,
    getDocs,
    serverTimestamp,
    writeBatch,
} from 'firebase/firestore'
import { auth, db } from '@/configs/firebaseAssets.config'
import Button from '@/components/ui/Button'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import toast from '@/components/ui/toast'
import Notification from '@/components/ui/Notification'
import { exportStyledExcel } from '@/utils/excelExport'
import { getSubscriptionTallerUid } from '@/utils/activeTallerSubscriptionGuards'
import { isPendingPaymentValidationSubscription } from '@/utils/pendingPaymentValidation'
import {
    CAMPO_PRUEBA,
    detectarDatosPrueba,
    type Candidato,
    type Documento,
} from '@/utils/datosPrueba'

const COLECCIONES: { id: string; nombre: string }[] = [
    { id: 'Usuarios', nombre: 'Cuentas' },
    { id: 'Servicios', nombre: 'Servicios' },
    { id: 'Solicitudes', nombre: 'Solicitudes' },
    { id: 'Propuestas', nombre: 'Propuestas' },
    { id: 'servicesContact', nombre: 'Contactos' },
    { id: 'Subscripciones', nombre: 'Suscripciones' },
    { id: 'RegistrosIncompletos', nombre: 'Registros incompletos' },
    { id: 'Categorias', nombre: 'Categorías' },
]
const nombreDe = (id: string) => COLECCIONES.find((c) => c.id === id)?.nombre ?? id
const claveDe = (c: Candidato) => `${c.coleccion}/${c.id}`

/** Pone o quita la marca de prueba, en lotes (Firestore admite 500 por lote). */
async function guardarMarca(items: Candidato[], marcar: boolean) {
    const uid = auth.currentUser?.uid
    if (marcar && !uid) throw new Error('Sin sesión: no se sabe quién marca')
    const valores = marcar
        ? { [CAMPO_PRUEBA]: true, es_prueba_en: serverTimestamp(), es_prueba_por: uid }
        : { [CAMPO_PRUEBA]: deleteField(), es_prueba_en: deleteField(), es_prueba_por: deleteField() }
    for (let i = 0; i < items.length; i += 400) {
        const lote = writeBatch(db)
        items.slice(i, i + 400).forEach((c) => lote.update(doc(db, c.coleccion, c.id), valores))
        await lote.commit()
    }
}

const normal = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase()

type PorConfirmar = { items: Candidato[]; titulo: string; texto: string; boton: string; quien: string }

const DatosPrueba = () => {
    const [buscando, setBuscando] = useState(false)
    const [resultado, setResultado] = useState<Candidato[] | null>(null)
    const [datos, setDatos] = useState<Map<string, Record<string, unknown>>>(new Map())
    const [fallidas, setFallidas] = useState<string[]>([])
    const [filtro, setFiltro] = useState<string>('todas')
    const [estado, setEstado] = useState<'todos' | 'marcados' | 'sinMarcar'>('todos')
    const [incluirRelacionados, setIncluirRelacionados] = useState(false)
    const [guardando, setGuardando] = useState<string | null>(null)
    const [porConfirmar, setPorConfirmar] = useState<PorConfirmar | null>(null)

    // Un negocio arrastra todo lo suyo (servicios, pagos, contactos, reseñas):
    // por eso se marca uno a uno y con aviso, nunca en el marcado masivo.
    const esNegocio = (c: Candidato) =>
        c.coleccion === 'Usuarios' && normal(datos.get(claveDe(c))?.typeUser) === 'taller'

    const pagosPorValidar = (uidTaller: string) => {
        let n = 0
        datos.forEach((data, clave) => {
            if (!clave.startsWith('Subscripciones/')) return
            if (getSubscriptionTallerUid(data) === uidTaller && isPendingPaymentValidationSubscription(data)) n += 1
        })
        return n
    }

    const buscar = async (desdeBoton = true) => {
        if (buscando) return
        setBuscando(true)
        try {
            const docs: Documento[] = []
            const fallos: string[] = []
            await Promise.all(
                COLECCIONES.map(async (c) => {
                    try {
                        const snap = await getDocs(collection(db, c.id))
                        snap.forEach((d) => docs.push({ coleccion: c.id, id: d.id, data: d.data() }))
                    } catch (e) {
                        console.error(`Datos de prueba: no se pudo leer ${c.id}`, e)
                        fallos.push(nombreDe(c.id))
                    }
                }),
            )
            setDatos(new Map(docs.map((d) => [`${d.coleccion}/${d.id}`, d.data])))
            setResultado(detectarDatosPrueba(docs))
            setFallidas(fallos)
            if (desdeBoton) {
                setFiltro('todas')
                setEstado('todos')
            }
        } finally {
            setBuscando(false)
        }
    }

    const marcar = async (items: Candidato[], valor: boolean, quien: string) => {
        if (!items.length || guardando) return
        setGuardando(quien)
        try {
            await guardarMarca(items, valor)
            toast.push(
                <Notification title={valor ? 'Marcado como prueba' : 'Marca quitada'} type="success">
                    {valor
                        ? items.length === 1
                            ? 'Ya no se muestra en el panel.'
                            : `${items.length} registros ya no se muestran en el panel.`
                        : 'Vuelve a mostrarse en el panel, salvo que su negocio siga marcado.'}
                </Notification>,
            )
        } catch (e) {
            console.error('Datos de prueba: no se pudo guardar la marca', e)
            toast.push(
                <Notification title="No se pudo guardar" type="danger">
                    Puede que una parte sí se haya guardado. La lista se actualizó con lo que quedó.
                </Notification>,
            )
        } finally {
            setGuardando(null)
            // Se vuelve a leer todo: así la lista muestra lo que de verdad
            // quedó guardado y los relacionados se recalculan.
            await buscar(false)
        }
    }

    const pedirMarcarNegocio = (c: Candidato) => {
        const pagos = pagosPorValidar(c.id)
        setPorConfirmar({
            items: [c],
            quien: claveDe(c),
            titulo: '¿Marcar este negocio como prueba?',
            boton: 'Marcar el negocio',
            texto:
                `«${c.etiqueta}» dejará de verse en el panel, y con él sus servicios, pagos, contactos y reseñas, ` +
                'aunque no estén marcados uno a uno.' +
                (pagos
                    ? ` Tiene ${pagos === 1 ? '1 pago' : `${pagos} pagos`} por validar: tampoco se ${pagos === 1 ? 'verá' : 'verán'} en Validación de pagos.`
                    : '') +
                ' La app sigue mostrándolo. No se borra nada y la marca se puede quitar aquí.',
        })
    }

    const conteo = useMemo(() => {
        const m = new Map<string, number>()
        resultado?.forEach((c) => m.set(c.coleccion, (m.get(c.coleccion) ?? 0) + 1))
        return m
    }, [resultado])

    const visibles = useMemo(
        () =>
            (resultado ?? []).filter(
                (c) =>
                    (filtro === 'todas' || c.coleccion === filtro) &&
                    (estado === 'todos' || (estado === 'marcados' ? c.marcado : !c.marcado)),
            ),
        [resultado, filtro, estado],
    )
    const marcados = useMemo(() => (resultado ?? []).filter((c) => c.marcado).length, [resultado])
    // Marcado masivo: sin negocios (van uno a uno) y sin relacionados, salvo
    // que se pidan: apuntar a una cuenta de prueba no prueba que todo lo sea.
    const paraMarcarJuntos = useMemo(
        () =>
            visibles.filter(
                (c) => !c.marcado && !esNegocio(c) && (incluirRelacionados || c.tipo === 'directa'),
            ),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [visibles, incluirRelacionados, datos],
    )
    const negociosSinMarcar = useMemo(
        () => visibles.filter((c) => !c.marcado && esNegocio(c)).length,
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [visibles, datos],
    )

    const pedirMarcarJuntos = () => {
        const n = paraMarcarJuntos.length
        const relacionados = paraMarcarJuntos.filter((c) => c.tipo === 'relacionada').length
        setPorConfirmar({
            items: paraMarcarJuntos,
            quien: 'todas',
            titulo: '¿Marcar como prueba?',
            boton: n === 1 ? 'Marcar 1' : `Marcar ${n}`,
            texto:
                `Vas a marcar ${n === 1 ? '1 registro' : `${n} registros`}` +
                (relacionados ? ` (${n - relacionados} directos y ${relacionados} relacionados)` : '') +
                '. Dejarán de verse en el panel. Revisa antes que ninguno sea real. ' +
                'La app sigue mostrándolos. No se borra nada y la marca se puede quitar aquí.',
        })
    }

    const descargar = async () => {
        if (!resultado?.length) return
        try {
            await exportStyledExcel({
                sheetName: 'Datos de prueba',
                fileName: `datos-de-prueba-${new Date().toISOString().slice(0, 10)}${
                    fallidas.length ? '-INCOMPLETA' : ''
                }.xlsx`,
                columns: [
                    { header: 'Dónde', key: 'donde' },
                    { header: 'Registro', key: 'registro' },
                    { header: 'Tipo', key: 'tipo' },
                    { header: 'Motivo', key: 'motivo' },
                    { header: 'Texto encontrado', key: 'texto' },
                    { header: 'Colección', key: 'coleccion' },
                    { header: 'ID', key: 'id' },
                    { header: 'Marcado como prueba', key: 'decision' },
                ],
                rows: resultado.map((c) => ({
                    donde: nombreDe(c.coleccion),
                    registro: c.etiqueta,
                    tipo: c.tipo === 'directa' ? 'Directa' : 'Relacionada',
                    motivo: c.motivos.join('; '),
                    texto: c.coincidencias.map((x) => `${x.campo}: ${x.valor}`).join(' | '),
                    coleccion: c.coleccion,
                    id: c.id,
                    decision: c.marcado ? 'sí' : 'no',
                })),
            })
        } catch (e) {
            console.error('Datos de prueba: no se pudo descargar', e)
            toast.push(
                <Notification title="No se pudo descargar" type="danger">
                    Intenta de nuevo.
                </Notification>,
            )
        }
    }

    return (
        <div className="mt-6 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-600 dark:bg-gray-800">
            <h4 className="text-base font-semibold text-[#151D61] dark:text-gray-100">Buscar datos de prueba</h4>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                Busca cuentas, servicios, solicitudes y otros registros con textos como «test», «prueba» o
                «probando» («Directa»), y los que están ligados a una de esas cuentas («Relacionada»). La búsqueda
                no cambia nada.
            </p>
            <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                Es una lista de candidatos: revisa cada uno, porque un servicio real puede decir «prueba de
                frenos». Lo que marques como prueba deja de verse en Inicio, Negocios, Usuarios, Actividad y
                Estadísticas. No se borra, y puedes quitar la marca aquí. La app sigue mostrándolo.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" loading={buscando} disabled={guardando !== null} onClick={() => buscar()}>
                    {buscando ? 'Buscando…' : resultado ? 'Buscar de nuevo' : 'Buscar datos de prueba'}
                </Button>
                {resultado && resultado.length > 0 && (
                    <Button size="sm" variant="twoTone" onClick={descargar}>
                        Descargar lista (Excel)
                    </Button>
                )}
                {paraMarcarJuntos.length > 0 && (
                    <Button
                        size="sm"
                        variant="twoTone"
                        disabled={guardando !== null || buscando}
                        loading={guardando === 'todas'}
                        onClick={pedirMarcarJuntos}
                    >
                        Marcar como prueba{' '}
                        {paraMarcarJuntos.length === 1 ? 'el que se ve' : `los ${paraMarcarJuntos.length} que se ven`}
                    </Button>
                )}
            </div>
            {resultado && resultado.length > 0 && (
                <div className="mt-3 space-y-1 text-sm text-gray-600 dark:text-gray-300">
                    <label className="flex items-center gap-2">
                        <input
                            type="checkbox"
                            checked={incluirRelacionados}
                            onChange={(e) => setIncluirRelacionados(e.target.checked)}
                        />
                        Incluir los relacionados al marcar varios a la vez
                    </label>
                    {negociosSinMarcar > 0 && (
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                            Los negocios no se marcan en grupo: márcalos uno a uno, porque con ellos se ocultan sus
                            servicios, pagos, contactos y reseñas.
                        </p>
                    )}
                </div>
            )}
            {resultado && marcados > 0 && (
                <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                    {marcados === 1 ? '1 registro marcado' : `${marcados} registros marcados`} como prueba.
                </p>
            )}

            {resultado && resultado.length > 0 && (
                <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                    La lista incluye nombres y correos: guárdala solo para revisarla y no la compartas.
                </p>
            )}
            {fallidas.length > 0 && (
                <p className="mt-3 text-sm text-amber-600">
                    No se pudo leer: {fallidas.join(', ')}. La lista está incompleta.
                </p>
            )}

            {resultado && (
                <div className="mt-4">
                    {resultado.length === 0 ? (
                        <p className="text-sm text-gray-600 dark:text-gray-300">No se encontraron datos de prueba.</p>
                    ) : (
                        <>
                            <div className="mb-2 flex flex-wrap gap-2 text-sm">
                                {(
                                    [
                                        ['todos', 'Todos'],
                                        ['sinMarcar', 'Sin marcar'],
                                        ['marcados', 'Marcados'],
                                    ] as const
                                ).map(([id, texto]) => (
                                    <button
                                        key={id}
                                        type="button"
                                        onClick={() => setEstado(id)}
                                        className={`rounded-full border px-3 py-1 ${
                                            estado === id
                                                ? 'border-amber-600 bg-amber-600 text-white'
                                                : 'border-gray-300 text-gray-700 dark:text-gray-200'
                                        }`}
                                    >
                                        {texto}
                                    </button>
                                ))}
                            </div>
                            <div className="mb-3 flex flex-wrap gap-2 text-sm">
                                {[['todas', `Todas (${resultado.length})`] as const, ...Array.from(conteo.entries()).map(
                                    ([id, n]) => [id, `${nombreDe(id)} (${n})`] as const,
                                )].map(([id, texto]) => (
                                    <button
                                        key={id}
                                        type="button"
                                        onClick={() => setFiltro(id)}
                                        className={`rounded-full border px-3 py-1 ${
                                            filtro === id
                                                ? 'border-[#151D61] bg-[#151D61] text-white'
                                                : 'border-gray-300 text-gray-700 dark:text-gray-200'
                                        }`}
                                    >
                                        {texto}
                                    </button>
                                ))}
                            </div>
                            <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-600">
                                <table className="min-w-full text-sm">
                                    <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                                        <tr>
                                            <th className="px-4 py-3">Dónde</th>
                                            <th className="px-4 py-3">Registro</th>
                                            <th className="px-4 py-3">Tipo</th>
                                            <th className="px-4 py-3">Motivo</th>
                                            <th className="px-4 py-3">Texto encontrado</th>
                                            <th className="px-4 py-3">¿Es de prueba?</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                                        {visibles.map((c) => (
                                            <tr key={`${c.coleccion}/${c.id}`}>
                                                <td className="whitespace-nowrap px-4 py-2">{nombreDe(c.coleccion)}</td>
                                                <td className="px-4 py-2 font-medium">{c.etiqueta}</td>
                                                <td className="whitespace-nowrap px-4 py-2">
                                                    {c.tipo === 'directa' ? 'Directa' : 'Relacionada'}
                                                </td>
                                                <td className="px-4 py-2">{c.motivos.join('; ')}</td>
                                                <td className="px-4 py-2 text-gray-500 dark:text-gray-400">
                                                    {c.coincidencias.map((x) => `${x.campo}: ${x.valor}`).join(' | ')}
                                                </td>
                                                <td className="whitespace-nowrap px-4 py-2">
                                                    {c.marcado && (
                                                        <span className="mr-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                                                            Marcado
                                                        </span>
                                                    )}
                                                    <Button
                                                        size="xs"
                                                        variant={c.marcado ? 'plain' : 'twoTone'}
                                                        disabled={guardando !== null || buscando}
                                                        loading={guardando === claveDe(c)}
                                                        onClick={() =>
                                                            !c.marcado && esNegocio(c)
                                                                ? pedirMarcarNegocio(c)
                                                                : marcar([c], !c.marcado, claveDe(c))
                                                        }
                                                    >
                                                        {c.marcado ? 'Quitar marca' : 'Marcar'}
                                                    </Button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}
                </div>
            )}

            <ConfirmDialog
                isOpen={porConfirmar !== null}
                type="warning"
                title={porConfirmar?.titulo}
                confirmText={porConfirmar?.boton}
                onClose={() => setPorConfirmar(null)}
                onRequestClose={() => setPorConfirmar(null)}
                onCancel={() => setPorConfirmar(null)}
                onConfirm={() => {
                    const p = porConfirmar
                    setPorConfirmar(null)
                    if (p) void marcar(p.items, true, p.quien)
                }}
            >
                <p>{porConfirmar?.texto}</p>
            </ConfirmDialog>
        </div>
    )
}

export default DatosPrueba
