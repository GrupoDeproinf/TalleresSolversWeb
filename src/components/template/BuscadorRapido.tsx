import { esDePrueba } from '@/utils/datosPrueba'
// Búsqueda rápida del panel (rediseño, fase 5). Reemplaza el buscador de la
// plantilla, que buscaba en datos de demostración. Con Ctrl+K (⌘K en Mac) o
// el botón de la cabecera se busca un negocio, conductor o persona del equipo
// por nombre, RIF/cédula, correo o teléfono. Un negocio abre su ficha en el
// panel lateral de Negocios; un usuario, su pestaña en Usuarios ya filtrada.
// Solo para administrador y soporte (el certificador ve solo su estado).
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { collection, getDocs } from 'firebase/firestore'
import { HiOutlineSearch } from 'react-icons/hi'
import Dialog from '@/components/ui/Dialog'
import { db } from '@/configs/firebaseAssets.config'
import { useAppSelector } from '@/store'
import { ADMIN, SUPPORT } from '@/constants/roles.constant'
import { RUTA_SECCION } from '@/views/secciones/rutas'
import { buscar, resultadoDeFicha, type Resultado } from '@/utils/buscarPersonas'

const ETIQUETA: Record<Resultado['tipo'], string> = {
    negocio: 'Negocio',
    conductor: 'Conductor',
    personal: 'Personal',
}

// Se descarga al abrir y se guarda en memoria 5 minutos, solo para la cuenta
// que la descargó: si se cierra sesión o entra otra persona, se descarta.
let cache: { uid: string; cuando: number; datos: Resultado[] } | null = null

const BuscadorRapido = () => {
    const roles = useAppSelector((s) => s.auth.user.authority) || []
    const uidSesion = useAppSelector((s) => s.auth.user.key) || ''
    const puede = roles.includes(ADMIN) || roles.includes(SUPPORT)
    const navigate = useNavigate()
    const [abierto, setAbierto] = useState(false)
    const [consulta, setConsulta] = useState('')
    const [datos, setDatos] = useState<Resultado[]>(
        cache && cache.uid === uidSesion ? cache.datos : [],
    )
    const [cargando, setCargando] = useState(false)
    const [error, setError] = useState('')
    const [marcado, setMarcado] = useState(0)
    const entrada = useRef<HTMLInputElement>(null)

    useEffect(() => {
        if (!puede) return undefined
        const alTeclear = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault()
                setAbierto(true)
            }
        }
        window.addEventListener('keydown', alTeclear)
        return () => window.removeEventListener('keydown', alTeclear)
    }, [puede])

    useEffect(() => {
        if (!abierto) return
        setConsulta('')
        setMarcado(0)
        setTimeout(() => entrada.current?.focus(), 50)
        if (cache && cache.uid !== uidSesion) {
            cache = null
            setDatos([])
        }
        if (cache && Date.now() - cache.cuando < 5 * 60 * 1000) return
        setCargando(true)
        setError('')
        getDocs(collection(db, 'Usuarios'))
            .then((snap) => {
                const lista: Resultado[] = []
                snap.forEach((d) => {
                    if (esDePrueba(d.data())) return
                    const r = resultadoDeFicha(d.id, d.data() as Record<string, unknown>)
                    if (r) lista.push(r)
                })
                cache = { uid: uidSesion, cuando: Date.now(), datos: lista }
                setDatos(lista)
            })
            .catch((e) => {
                console.error('Búsqueda rápida:', e)
                setError('No se pudo cargar la búsqueda. Inténtalo de nuevo.')
            })
            .finally(() => setCargando(false))
    }, [abierto, uidSesion])

    const resultados = useMemo(() => buscar(datos, consulta), [datos, consulta])

    const abrir = (r: Resultado) => {
        setAbierto(false)
        if (r.tipo === 'negocio') {
            navigate(`${RUTA_SECCION.negocios}?vista=lista&negocio=${encodeURIComponent(r.uid)}`)
        } else {
            const vista = r.tipo === 'conductor' ? 'conductores' : 'personal'
            navigate(`${RUTA_SECCION.usuarios}?vista=${vista}&q=${encodeURIComponent(r.nombre)}`)
        }
    }

    if (!puede) return null

    const mac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform)

    return (
        <>
            <button
                type="button"
                onClick={() => setAbierto(true)}
                className="ml-2 hidden items-center gap-2 rounded-full border border-gray-200 px-3 py-1.5 text-sm text-gray-500 hover:border-[#151D61]/40 hover:text-[#151D61] sm:flex"
                title="Buscar un negocio o usuario"
            >
                <HiOutlineSearch className="h-4 w-4" />
                <span>Buscar</span>
                <kbd className="rounded border border-gray-200 px-1.5 text-[10px] font-semibold">{mac ? '⌘K' : 'Ctrl K'}</kbd>
            </button>
            <button
                type="button"
                onClick={() => setAbierto(true)}
                className="ml-1 flex h-9 w-9 items-center justify-center rounded-full text-gray-500 sm:hidden"
                aria-label="Buscar un negocio o usuario"
            >
                <HiOutlineSearch className="h-5 w-5" />
            </button>
            <Dialog isOpen={abierto} onClose={() => setAbierto(false)} onRequestClose={() => setAbierto(false)} width={640}>
                <div className="flex items-center gap-2 border-b border-gray-100 pb-3 pr-8">
                    <HiOutlineSearch className="h-5 w-5 shrink-0 text-gray-400" />
                    <input
                        ref={entrada}
                        value={consulta}
                        onChange={(e) => {
                            setConsulta(e.target.value)
                            setMarcado(0)
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'ArrowDown') {
                                e.preventDefault()
                                setMarcado((m) => Math.min(m + 1, Math.max(resultados.length - 1, 0)))
                            } else if (e.key === 'ArrowUp') {
                                e.preventDefault()
                                setMarcado((m) => Math.max(m - 1, 0))
                            } else if (e.key === 'Enter' && resultados[marcado]) {
                                e.preventDefault()
                                abrir(resultados[marcado])
                            }
                        }}
                        placeholder="Nombre, RIF o cédula, correo o teléfono"
                        aria-label="Buscar un negocio o usuario"
                        className="w-full bg-transparent text-base outline-none"
                    />
                </div>
                <div className="max-h-[60vh] overflow-y-auto pt-2">
                    {error ? (
                        <p className="p-3 text-sm text-red-600">{error}</p>
                    ) : cargando && datos.length === 0 ? (
                        <p className="p-3 text-sm text-gray-500">Cargando…</p>
                    ) : consulta.trim().length < 2 ? (
                        <p className="p-3 text-sm text-gray-500">Escribe al menos 2 letras o números.</p>
                    ) : resultados.length === 0 ? (
                        <p className="p-3 text-sm text-gray-500">Sin resultados para «{consulta.trim()}».</p>
                    ) : (
                        <ul role="listbox" aria-label="Resultados">
                            {resultados.map((r, i) => (
                                <li key={`${r.tipo}-${r.uid}`} role="option" aria-selected={i === marcado}>
                                    <button
                                        type="button"
                                        onMouseEnter={() => setMarcado(i)}
                                        onClick={() => abrir(r)}
                                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left ${i === marcado ? 'bg-[#151D61]/[0.06]' : ''}`}
                                    >
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate font-semibold text-[#151D61]">{r.nombre}</span>
                                            <span className="block truncate text-xs text-gray-500">{r.detalle}</span>
                                        </span>
                                        <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                                            {ETIQUETA[r.tipo]}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </Dialog>
        </>
    )
}

export default BuscadorRapido
