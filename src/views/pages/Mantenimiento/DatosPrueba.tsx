// Mantenimiento › Datos de prueba. Solo lee: busca registros que parecen de
// prueba y los muestra en una lista que se puede descargar. No borra, no
// marca y no oculta nada; eso se decide después con la lista en la mano.
import { useMemo, useState } from 'react'
import { collection, getDocs } from 'firebase/firestore'
import { db } from '@/configs/firebaseAssets.config'
import Button from '@/components/ui/Button'
import toast from '@/components/ui/toast'
import Notification from '@/components/ui/Notification'
import { exportStyledExcel } from '@/utils/excelExport'
import { detectarDatosPrueba, type Candidato, type Documento } from '@/utils/datosPrueba'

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

const DatosPrueba = () => {
    const [buscando, setBuscando] = useState(false)
    const [resultado, setResultado] = useState<Candidato[] | null>(null)
    const [fallidas, setFallidas] = useState<string[]>([])
    const [filtro, setFiltro] = useState<string>('todas')

    const buscar = async () => {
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
            setResultado(detectarDatosPrueba(docs))
            setFallidas(fallos)
            setFiltro('todas')
        } finally {
            setBuscando(false)
        }
    }

    const conteo = useMemo(() => {
        const m = new Map<string, number>()
        resultado?.forEach((c) => m.set(c.coleccion, (m.get(c.coleccion) ?? 0) + 1))
        return m
    }, [resultado])

    const visibles = useMemo(
        () => (resultado ?? []).filter((c) => filtro === 'todas' || c.coleccion === filtro),
        [resultado, filtro],
    )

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
                    { header: '¿Es de prueba? (sí/no)', key: 'decision' },
                ],
                rows: resultado.map((c) => ({
                    donde: nombreDe(c.coleccion),
                    registro: c.etiqueta,
                    tipo: c.tipo === 'directa' ? 'Directa' : 'Relacionada',
                    motivo: c.motivos.join('; '),
                    texto: c.coincidencias.map((x) => `${x.campo}: ${x.valor}`).join(' | '),
                    coleccion: c.coleccion,
                    id: c.id,
                    decision: '',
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
                «probando» («Directa»), y los que están ligados a una de esas cuentas («Relacionada»). Solo lee: no borra ni cambia nada.
            </p>
            <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                Es una lista de candidatos: revisa cada uno, porque un servicio real puede decir «prueba de
                frenos». Descárgala y marca cuáles son de prueba.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" loading={buscando} onClick={buscar}>
                    {buscando ? 'Buscando…' : resultado ? 'Buscar de nuevo' : 'Buscar datos de prueba'}
                </Button>
                {resultado && resultado.length > 0 && (
                    <Button size="sm" variant="twoTone" onClick={descargar}>
                        Descargar lista (Excel)
                    </Button>
                )}
            </div>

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
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}
                </div>
            )}
        </div>
    )
}

export default DatosPrueba
