import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import React from 'react'
import { crearCuentaDeAcceso } from '@/utils/crearCuentaDeAcceso'
import Pagination from '@/components/ui/Pagination'
import Table from '@/components/ui/Table'
import {
    flexRender,
    getCoreRowModel,
    getSortedRowModel,
    getFilteredRowModel,
    useReactTable,
} from '@tanstack/react-table'
import type {
    ColumnDef,
    ColumnSort,
    ColumnFiltersState,
} from '@tanstack/react-table'
import {
    FaEdit,
    FaTrash,
    FaEye,
    FaEyeSlash,
    FaUserCircle,
    FaUserShield,
    FaCar,
} from 'react-icons/fa'
import {
    collection,
    collectionGroup,
    getDocs,
    query,
    doc,
    deleteDoc,
    updateDoc,
    setDoc,
    where,
    deleteField,
    Timestamp,
} from 'firebase/firestore'
import { db } from '@/configs/firebaseAssets.config'
import Button from '@/components/ui/Button'
import Dialog from '@/components/ui/Dialog'
import toast from '@/components/ui/toast'
import Notification from '@/components/ui/Notification'
import type { MouseEvent, ChangeEvent } from 'react'
import { Avatar, Drawer, Select } from '@/components/ui'
import Checkbox from '@/components/ui/Checkbox'
import type { CheckboxProps } from '@/components/ui/Checkbox'
import * as Yup from 'yup'
import Password from '@/views/account/Settings/components/Password'
import {
    HiOutlineSearch,
    HiOutlinePlus,
    HiOutlineMinus,
    HiOutlineX,
} from 'react-icons/hi'
import dayjs from 'dayjs'
import DatePicker from '@/components/ui/DatePicker'
import type { DatePickerRangeValue } from '@/components/ui/DatePicker/DatePickerRange'
import { ErrorMessage, Field, Form, Formik, useFormikContext } from 'formik'
import * as XLSX from 'xlsx-js-style'
import JSZip from 'jszip'
import { components as selectComponents } from 'react-select'
import { useAppSelector } from '@/store'
import { SUPPORT } from '@/constants/roles.constant'
import { deleteAuthUsers } from '@/utils/deleteAuthUsers'
import {
    findUsersWithHistorico,
    type EntityHistoricoHit,
} from '@/utils/entityDeleteHistoryCheck'
import { DeleteHistoricoWarning } from '@/components/shared/DeleteHistoricoWarning'
import {
    formatPrefixedDocumentId,
    getPrefixedDocumentNumber,
    getPrefixedDocumentPrefix,
} from '@/utils/prefixedDocumentId'
import useEstadoRecordado from '@/utils/hooks/useEstadoRecordado'
import SelectorVista, { type Vista } from '@/components/shared/SelectorVista'
import EncabezadoApp from '@/components/shared/EncabezadoApp'
import { esDePrueba } from '@/utils/datosPrueba'

type Person = {
    nombre?: string
    email: string
    instagram?: string
    cedula?: string
    phone?: string
    password: string
    confirmPassword?: string
    uid: string
    typeUser?: string
    id: string
    estado?: string | string[]
    createdAt?: number | Timestamp | { seconds: number; nanoseconds?: number } | string
    /** Milisegundos desde epoch; 0 = sin dato */
    createdAtMs?: number
    vehiculosCount?: number
}

type ExcelColumnConfig = {
    header: string
    key: string
    isLink?: boolean
    linkPrefix?: string
}

function createStyledWorksheet(
    rows: Record<string, string>[],
    columns: ExcelColumnConfig[],
): XLSX.WorkSheet {
    const worksheet = XLSX.utils.json_to_sheet(rows, {
        header: columns.map((col) => col.key),
    })

    const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1')
    const headerStyle = {
        font: { bold: true, color: { rgb: 'FFFFFF' } },
        fill: { fgColor: { rgb: '1E3A8A' } },
        alignment: { vertical: 'center', horizontal: 'center', wrapText: true },
    }

    // Encabezado con fondo azul, texto blanco y negrita.
    columns.forEach((column, colIndex) => {
        const headerCellAddress = XLSX.utils.encode_cell({ r: 0, c: colIndex })
        const headerCell = worksheet[headerCellAddress]
        if (headerCell) {
            headerCell.v = column.header
            headerCell.s = headerStyle
        }
    })

    // Datos de contacto como links clickeables (mailto / instagram).
    columns.forEach((column, colIndex) => {
        if (!column.isLink) return
        for (let rowIndex = 1; rowIndex <= range.e.r; rowIndex += 1) {
            const cellAddress = XLSX.utils.encode_cell({ r: rowIndex, c: colIndex })
            const cell = worksheet[cellAddress]
            const value = String(cell?.v ?? '').trim()
            if (!cell || !value) continue

            const target = column.linkPrefix ? `${column.linkPrefix}${value}` : value
            cell.l = { Target: target, Tooltip: value }
            cell.s = {
                font: { color: { rgb: '0563C1' }, underline: true },
            }
        }
    })

    worksheet['!autofilter'] = { ref: worksheet['!ref'] || 'A1' }
    worksheet['!freeze'] = {
        xSplit: '0',
        ySplit: '1',
        topLeftCell: 'A2',
        activePane: 'bottomLeft',
        state: 'frozen',
    }

    worksheet['!cols'] = columns.map((column) => {
        const maxDataLength = rows.reduce((max, row) => {
            const valueLength = String(row[column.key] ?? '').length
            return Math.max(max, valueLength)
        }, column.header.length)
        return { wch: Math.min(Math.max(maxDataLength + 2, 12), 60) }
    })

    return worksheet
}

function enforceFrozenHeaderInSheetXml(sheetXml: string): string {
    const sheetViewsBlock =
        '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>'

    if (sheetXml.includes('<sheetViews>')) {
        return sheetXml.replace(/<sheetViews>[\s\S]*?<\/sheetViews>/, sheetViewsBlock)
    }

    if (sheetXml.includes('/>') && sheetXml.includes('<dimension')) {
        return sheetXml.replace(/(<dimension[^>]*\/>)/, `$1${sheetViewsBlock}`)
    }

    return sheetXml
}

async function downloadWorkbookWithFrozenHeader(
    workbook: XLSX.WorkBook,
    fileName: string,
): Promise<void> {
    const workbookArray = XLSX.write(workbook, {
        bookType: 'xlsx',
        type: 'array',
    })
    const zip = await JSZip.loadAsync(workbookArray)
    const firstSheetPath = 'xl/worksheets/sheet1.xml'
    const firstSheetFile = zip.file(firstSheetPath)

    if (!firstSheetFile) {
        XLSX.writeFile(workbook, fileName)
        return
    }

    const sheetXml = await firstSheetFile.async('text')
    const patchedXml = enforceFrozenHeaderInSheetXml(sheetXml)
    zip.file(firstSheetPath, patchedXml)

    const blob = await zip.generateAsync({ type: 'blob' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.URL.revokeObjectURL(url)
}

const TODOS_ESTADOS_LABEL = 'Todos los estados'
const TODOS_ESTADOS_VALUE = '__TODOS_ESTADOS__'

const estadoOptions = [
    { value: 'Amazonas', label: 'Amazonas' },
    { value: 'Anzoátegui', label: 'Anzoátegui' },
    { value: 'Apure', label: 'Apure' },
    { value: 'Aragua', label: 'Aragua' },
    { value: 'Barinas', label: 'Barinas' },
    { value: 'Bolívar', label: 'Bolívar' },
    { value: 'Carabobo', label: 'Carabobo' },
    { value: 'Cojedes', label: 'Cojedes' },
    { value: 'Delta Amacuro', label: 'Delta Amacuro' },
    { value: 'Distrito Capital', label: 'Distrito Capital' },
    { value: 'Falcón', label: 'Falcón' },
    { value: 'Guárico', label: 'Guárico' },
    { value: 'Lara', label: 'Lara' },
    { value: 'La Guaira', label: 'La Guaira' },
    { value: 'Mérida', label: 'Mérida' },
    { value: 'Miranda', label: 'Miranda' },
    { value: 'Monagas', label: 'Monagas' },
    { value: 'Nueva Esparta', label: 'Nueva Esparta' },
    { value: 'Portuguesa', label: 'Portuguesa' },
    { value: 'Sucre', label: 'Sucre' },
    { value: 'Táchira', label: 'Táchira' },
    { value: 'Trujillo', label: 'Trujillo' },
    { value: 'Yaracuy', label: 'Yaracuy' },
    { value: 'Zulia', label: 'Zulia' },
]

const TODOS_ESTADOS_OPTION = {
    value: TODOS_ESTADOS_VALUE,
    label: TODOS_ESTADOS_LABEL,
}

const certificadorEstadoSelectOptions = [TODOS_ESTADOS_OPTION, ...estadoOptions]

function getAllEstadoValues(): string[] {
    return estadoOptions.map((o) => o.value)
}

/** Normaliza lo que venga de Firestore (array, string con comas, espacios). */
function toEstadoValuesList(estado: string | string[] | undefined): string[] {
    if (estado === undefined || estado === null) return []
    if (Array.isArray(estado)) {
        return estado.map((e) => String(e).trim()).filter(Boolean)
    }
    if (typeof estado === 'string') {
        const s = estado.trim()
        if (!s) return []
        if (s.includes(',')) {
            return s.split(',').map((x) => x.trim()).filter(Boolean)
        }
        return [s]
    }
    return []
}

/** True si el usuario tiene al menos un valor por cada estado canónico (p. ej. duplicados en BD no impiden reconocerlo). */
function isTodosLosEstados(estado: string | string[] | undefined): boolean {
    const all = getAllEstadoValues()
    if (all.length === 0) return false
    const values = toEstadoValuesList(estado)
    if (values.length === 0) return false
    const set = new Set(values)
    return all.every((v) => set.has(v))
}

function formatEstadoForTableExport(
    estado: string | string[] | undefined,
): string {
    if (isTodosLosEstados(estado)) return TODOS_ESTADOS_LABEL
    if (Array.isArray(estado)) return estado.join(', ')
    return estado ?? ''
}

function normalizeUserCreatedAtMs(createdAt: unknown): number {
    if (createdAt == null) return 0
    if (typeof createdAt === 'number' && Number.isFinite(createdAt)) {
        return createdAt
    }
    if (createdAt instanceof Timestamp) return createdAt.toMillis()
    if (
        typeof createdAt === 'object' &&
        createdAt !== null &&
        'seconds' in createdAt &&
        typeof (createdAt as { seconds: unknown }).seconds === 'number'
    ) {
        return (createdAt as { seconds: number }).seconds * 1000
    }
    if (typeof createdAt === 'string') {
        const t = Date.parse(createdAt)
        return Number.isNaN(t) ? 0 : t
    }
    return 0
}

function formatUserCreatedAtDisplay(ms: number): string {
    if (!ms) return '—'
    try {
        return new Date(ms).toLocaleString('es-VE', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
        })
    } catch {
        return '—'
    }
}

function personMatchesCiudadFilter(p: Person, ciudad: string): boolean {
    if (!ciudad) return true
    if (isTodosLosEstados(p.estado)) return true
    if (Array.isArray(p.estado)) return p.estado.includes(ciudad)
    return String(p.estado ?? '') === ciudad
}

// Rediseño del panel (fase 4): Usuarios se divide en dos pestañas.
export type GrupoUsuarios = 'conductores' | 'personal'
const TIPOS_PERSONAL = ['Certificador', 'Soporte']

function personEnGrupo(p: Person, grupo?: GrupoUsuarios): boolean {
    if (grupo === 'conductores') return p.typeUser === 'Cliente'
    if (grupo === 'personal') return TIPOS_PERSONAL.includes(String(p.typeUser || ''))
    return true
}

function personMatchesTipoFilter(p: Person, tipo: string): boolean {
    if (!tipo) return true
    return p.typeUser === tipo
}

function creationRangeToYmd(range: DatePickerRangeValue): {
    from: string
    to: string
} {
    const [start, end] = range
    return {
        from: start ? dayjs(start).format('YYYY-MM-DD') : '',
        to: end ? dayjs(end).format('YYYY-MM-DD') : '',
    }
}

/** Misma lógica que el filtro por fecha de registro en Negocios (`createdAt`). */
function personMatchesFechaRegistroYmd(
    p: Person,
    fromYmd: string,
    toYmd: string,
): boolean {
    if (!fromYmd && !toYmd) return true
    const timestampNumber = p.createdAtMs ?? 0
    if (!timestampNumber) return false

    const fromDate = fromYmd ? new Date(fromYmd + 'T00:00:00') : null
    const toDate = toYmd ? new Date(toYmd + 'T23:59:59.999') : null

    if (fromDate && !toDate) {
        return timestampNumber >= fromDate.getTime()
    }

    if (!fromDate && toDate) {
        return timestampNumber <= toDate.getTime()
    }

    if (fromDate && toDate) {
        const fromTimestamp = fromDate.getTime()
        const toTimestamp = toDate.getTime()
        return (
            timestampNumber >= fromTimestamp &&
            timestampNumber <= toTimestamp
        )
    }

    return true
}

function getCertificadorMultiSelectValue(
    estado: string | string[] | undefined,
): { value: string; label: string }[] {
    const list = toEstadoValuesList(estado)
    if (list.length === 0) return []
    if (isTodosLosEstados(estado)) return [TODOS_ESTADOS_OPTION]
    return estadoOptions.filter((o) => list.includes(o.value))
}

function resolveCertificadorEstadoMultiOnChange(
    prevEstado: string | string[] | undefined,
    selectedOptions: readonly { value: string; label: string }[] | null,
): string[] {
    const all = getAllEstadoValues()
    const opts = selectedOptions ?? []
    const hasTodos = opts.some((o) => o.value === TODOS_ESTADOS_VALUE)
    const indivVals = opts
        .filter((o) => o.value !== TODOS_ESTADOS_VALUE)
        .map((o) => o.value)
    const wasTodos = isTodosLosEstados(
        Array.isArray(prevEstado) ? prevEstado : undefined,
    )

    if (hasTodos && indivVals.length === 0) {
        return [...all]
    }
    if (!hasTodos) {
        return indivVals
    }
    if (wasTodos) {
        return all.filter((v) => !indivVals.includes(v))
    }
    return [...all]
}

function CertificadorEstadosMultiValue(
    estado: string | string[] | undefined,
    props: any,
) {
    if (isTodosLosEstados(estado) && props.index > 0) return null
    if (isTodosLosEstados(estado) && props.index === 0) {
        return (
            <selectComponents.MultiValue {...props} data={TODOS_ESTADOS_OPTION}>
                {TODOS_ESTADOS_LABEL}
            </selectComponents.MultiValue>
        )
    }
    return <selectComponents.MultiValue {...props} />
}

/** Ejecuta `fn` sobre la lista de `tamano` en `tamano`, en orden. */
async function enLotes<T, R>(
    lista: T[],
    tamano: number,
    fn: (item: T) => Promise<R>,
): Promise<R[]> {
    const salida: R[] = []
    for (let i = 0; i < lista.length; i += tamano) {
        salida.push(...(await Promise.all(lista.slice(i, i + tamano).map(fn))))
    }
    return salida
}

/** Documento de la subcolección Vehiculos (Usuarios/{uid}/Vehiculos). */
type VehicleData = {
    id: string
    KM?: number
    KM_correa_tiempo?: number
    KM_ultima_rotacion_cauchos?: number
    contratacion_RCV?: boolean
    grua?: boolean
    proximo_cambio_aceite?: Timestamp
    tipo_vehiculo?: string
    uid_tipo_vehiculo?: string
    ultimo_cambio_bujias_filtro?: Timestamp
    ultimo_cambio_pila_gasolina?: Timestamp
    ultimo_lavado?: Timestamp
    vehiculo_anio?: number
    vehiculo_color?: string
    vehiculo_marca?: string
    vehiculo_modelo?: string
    vehiculo_placa?: string
    path?: string
    ultima_vez_gasolina?: Timestamp | { seconds: number; nanoseconds?: number }
    ultima_vez_alineacion?: Timestamp | { seconds: number; nanoseconds?: number }
    activo?: boolean
    por_defecto?: boolean
}

function formatVehicleTimestamp(
    ts: Timestamp | { seconds: number; nanoseconds?: number } | undefined
): string {
    if (!ts) return '—'
    const date =
        ts && typeof (ts as Timestamp).toDate === 'function'
            ? (ts as Timestamp).toDate()
            : new Date((ts as { seconds: number }).seconds * 1000)
    return date.toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })
}

function personSearchableText(p: Person): string {
    const parts: string[] = []
    const push = (...vals: (string | undefined | null)[]) => {
        for (const v of vals) {
            if (v === undefined || v === null) continue
            parts.push(String(v))
        }
    }
    push(p.nombre, p.email, p.cedula, p.phone, p.typeUser, p.uid, p.id)
    const cam = p.createdAtMs ?? normalizeUserCreatedAtMs(p.createdAt)
    if (cam) {
        push(formatUserCreatedAtDisplay(cam))
        push(new Date(cam).toISOString().slice(0, 10))
    }
    if (p.vehiculosCount !== undefined && p.vehiculosCount !== null) {
        parts.push(String(p.vehiculosCount))
    }
    if (Array.isArray(p.estado)) {
        if (isTodosLosEstados(p.estado)) {
            push(TODOS_ESTADOS_LABEL)
        } else {
            for (const e of p.estado) {
                if (e) parts.push(String(e))
            }
        }
    } else if (isTodosLosEstados(p.estado)) {
        push(TODOS_ESTADOS_LABEL)
    } else {
        push(p.estado)
    }
    return parts.join(' ').toLowerCase()
}

type CheckBoxChangeEvent = ChangeEvent<HTMLInputElement>

interface IndeterminateCheckboxProps extends Omit<CheckboxProps, 'onChange'> {
    onChange: (event: CheckBoxChangeEvent) => void
    indeterminate: boolean
}

function IndeterminateCheckbox({
    indeterminate,
    onChange,
    ...rest
}: IndeterminateCheckboxProps) {
    const ref = useRef<HTMLInputElement>(null)

    useEffect(() => {
        if (typeof indeterminate === 'boolean' && ref.current) {
            ref.current.indeterminate = !rest.checked && indeterminate
        }
    }, [indeterminate, rest.checked])

    return <Checkbox ref={ref} onChange={(_, e) => onChange(e)} {...rest} />
}

async function deleteUserRecord(person: Person): Promise<void> {
    const userDoc = doc(db, 'Usuarios', person.id)
    await deleteDoc(userDoc)
}

const Users = ({ grupo }: { grupo?: GrupoUsuarios } = {}) => {
    const currentUserAuthority = useAppSelector(
        (state) => state.auth.user.authority,
    )
    const isSupportRole = currentUserAuthority.includes(SUPPORT)
    const [dataUsers, setDataUsers] = useState<Person[]>([])
    const [usersLoading, setUsersLoading] = useState(true)
    const [filterCiudad, setFilterCiudad] = useState('')
    const [filterTypeUser, setFilterTypeUser] = useState('')
    const [creationDateRange, setCreationDateRange] =
        useState<DatePickerRangeValue>([null, null])
    const [sorting, setSorting] = useState<ColumnSort[]>([
        { id: 'createdAtMs', desc: true },
    ])
    const [filtering, setFiltering] = useState<ColumnFiltersState>([])
    const [dialogIsOpen, setIsOpen] = useState(false)
    // Fase 5: ?q= (desde la búsqueda rápida) rellena el buscador.
    const [searchTerm, setSearchTerm] = useState(
        () => new URLSearchParams(window.location.search).get('q') || '',
    )
    // Si ya estás en Usuarios y la búsqueda rápida elige otra persona, la
    // pantalla sigue montada: se actualiza el buscador con el nuevo ?q=.
    const qUrl = useLocation().search
    useEffect(() => {
        const q = new URLSearchParams(qUrl).get('q')
        if (q !== null) setSearchTerm(q)
    }, [qUrl])
    const [selectedPerson, setSelectedPerson] = useState<Person | null>(null)
    const [drawerIsOpen, setDrawerIsOpen] = useState(false)
    const [vehicleDialogOpen, setVehicleDialogOpen] = useState(false)
    const [selectedPersonForVehicle, setSelectedPersonForVehicle] = useState<Person | null>(null)
    const [selectedVehicleIndex, setSelectedVehicleIndex] = useState(0)
    const [userVehicles, setUserVehicles] = useState<VehicleData[]>([])
    const [vehiclesLoading, setVehiclesLoading] = useState(false)
    const [imagePopupOpen, setImagePopupOpen] = useState(false)
    const [imagePopupUrl, setImagePopupUrl] = useState<string | null>(null)
    const [imageZoom, setImageZoom] = useState(1)
    const [rowSelection, setRowSelection] = useState<Record<string, boolean>>({})
    const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false)
    const [isBulkDeleting, setIsBulkDeleting] = useState(false)
    const [singleDeleteHistorico, setSingleDeleteHistorico] = useState<{
        loading: boolean
        items: EntityHistoricoHit[]
    }>({ loading: false, items: [] })
    const [bulkDeleteHistorico, setBulkDeleteHistorico] = useState<{
        loading: boolean
        items: EntityHistoricoHit[]
    }>({ loading: false, items: [] })

    const getData = async () => {
        setUsersLoading(true)
        try {
            const q = query(collection(db, 'Usuarios'))
            const querySnapshot = await getDocs(q)
            const base: Person[] = []

            querySnapshot.forEach((docSnap) => {
                const userData = docSnap.data() as Person
                if (esDePrueba(userData)) return
                if (
                    userData.typeUser === 'Cliente' ||
                    userData.typeUser === 'Certificador' ||
                    userData.typeUser === 'Soporte'
                ) {
                    base.push({
                        ...userData,
                        id: docSnap.id,
                    })
                }
            })

            // La lista se muestra de inmediato; los vehículos se cuentan
            // después con UNA sola consulta a todas las subcolecciones
            // Vehiculos (antes: una consulta por usuario, lenta y con fallos).
            setDataUsers(
                base.map((u) => ({
                    ...u,
                    createdAtMs: normalizeUserCreatedAtMs(u.createdAt),
                    vehiculosCount: 0,
                })),
            )
            setUsersLoading(false)
            try {
                const vehiculosSnap = await getDocs(
                    collectionGroup(db, 'Vehiculos'),
                )
                const porUsuario = new Map<string, number>()
                vehiculosSnap.forEach((d) => {
                    const uid = d.ref.parent.parent?.id
                    if (uid) porUsuario.set(uid, (porUsuario.get(uid) || 0) + 1)
                })
                setDataUsers((prev) =>
                    prev.map((u) => ({
                        ...u,
                        vehiculosCount: porUsuario.get(u.id) || 0,
                    })),
                )
            } catch (err) {
                console.error('Error contando Vehiculos', err)
            }
        } finally {
            setUsersLoading(false)
        }
    }

    useEffect(() => {
        getData()
    }, [])
    const handleRefresh = async () => {
        await getData()
        toast.push(
            <Notification title="Datos actualizados">
                La tabla ha sido actualizada con éxito.
            </Notification>,
        )
    }
    const [drawerCreateIsOpen, setDrawerCreateIsOpen] = useState(false)
    const [newUser, setNewUser] = useState<Person | null>({
        nombre: '',
        email: '',
        cedula: '',
        phone: '',
        typeUser: 'Cliente',
        password: '',
        uid: '', // Asignar valor vacío si no quieres que sea undefined
        id: '', // También puedes asignar un valor vacío si no quieres undefined
        estado: '',
    })

    const openDialog = (person: Person) => {
        setSelectedPerson(person)
        setIsOpen(true)
    }
    const openDrawer = (person: Person) => {
        setSelectedPerson(person)
        setDrawerIsOpen(true) // Abre el Drawer
    }

    const openVehicleDialog = async (person: Person) => {
        setSelectedPersonForVehicle(person)
        setSelectedVehicleIndex(0)
        setVehicleDialogOpen(true)
        setVehiclesLoading(true)
        setUserVehicles([])
        try {
            const vehiculosRef = collection(db, 'Usuarios', person.id, 'Vehiculos')
            const snapshot = await getDocs(vehiculosRef)
            const vehiculos: VehicleData[] = snapshot.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<VehicleData, 'id'>),
            }))
            setUserVehicles(vehiculos)
        } catch (err) {
            console.error('Error al cargar vehículos:', err)
            toast.push(
                <Notification title="Error" type="danger">
                    No se pudieron cargar los vehículos del usuario.
                </Notification>,
            )
        } finally {
            setVehiclesLoading(false)
        }
    }

    const closeVehicleDialog = () => {
        setVehicleDialogOpen(false)
        setSelectedPersonForVehicle(null)
        setSelectedVehicleIndex(0)
        setUserVehicles([])
    }

    const openImagePopup = (url: string) => {
        setImagePopupUrl(url)
        setImageZoom(1)
        setImagePopupOpen(true)
    }
    const closeImagePopup = () => {
        setImagePopupOpen(false)
        setImagePopupUrl(null)
        setImageZoom(1)
    }
    const ZOOM_MIN = 0.5
    const ZOOM_MAX = 3
    const ZOOM_STEP = 0.25
    const handleZoomIn = () => setImageZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP))
    const handleZoomOut = () => setImageZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP))

    const validationSchema = Yup.object().shape({
        nombre: Yup.string()
            .min(3, 'El nombre debe tener al menos 3 caracteres')
            .required('El nombre es obligatorio'),
        email: Yup.string()
            .email('Debe ser un email válido')
            .required('El correo electrónico es obligatorio')
            .test(
                'termina-en-com',
                'El email debe terminar en ".com"',
                (value) => value?.endsWith('.com') ?? false,
            ),
        cedula: Yup.string()
            .matches(
                /^[VECGJP]-\d{7,10}$/,
                'La cédula/RIF debe tener entre 7 y 10 dígitos',
            )
            .required('La cédula es obligatoria'),
        phone: Yup.string()
            .matches(/^[1-9]\d{9}$/, 'El teléfono debe tener 10 dígitos y no puede comenzar con 0')
            .required('El teléfono es obligatorio'),
        typeUser: Yup.string()
            .oneOf(['Cliente', 'Certificador', 'Soporte'], 'Tipo de usuario inválido')
            .required('El tipo de usuario es obligatorio'),
        estado: Yup.mixed().when('typeUser', {
            is: (typeUser: string) =>
                typeUser === 'Certificador' || typeUser === 'Soporte',
            then: () => Yup.array().min(1, 'Debe seleccionar al menos un estado').required('El estado es obligatorio'),
            otherwise: () => Yup.string().required('El estado es obligatorio'),
        }),
        password: Yup.string()
            .required('Por favor ingrese una contraseña')
            .min(6, 'La contraseña debe tener al menos 6 caracteres'),
        confirmPassword: Yup.string()
            .oneOf([Yup.ref('password')], 'Las contraseñas no coinciden')
            .required('Por favor confirme su contraseña'),
    })

    const handleCreateUser = async (values: any) => {
        try {
            await validationSchema.validate(values, { abortEarly: false })

            const usersRef = collection(db, 'Usuarios')
            const emailLower = values.email.toLowerCase();

            const cedulaNormalized = formatPrefixedDocumentId(
                getPrefixedDocumentPrefix(values.cedula, 'V'),
                getPrefixedDocumentNumber(values.cedula, 'V'),
            )

            const cedulaQuery = query(
                usersRef,
                where('cedula', '==', cedulaNormalized),
            )
            const cedulaSnapshot = await getDocs(cedulaQuery)

            const phoneQuery = query(
                usersRef,
                where('phone', '==', values.phone),
            )
            const phoneSnapshot = await getDocs(phoneQuery)

            const emailQuery = query(
                usersRef,
                where('email', '==', emailLower),
            )
            const emailSnapshot = await getDocs(emailQuery)

            if (!emailSnapshot.empty) {
                toast.push(
                    <Notification title="Error">
                        ¡El correo electrónico ya está registrado!
                    </Notification>,
                )
                return
            }

            if (!cedulaSnapshot.empty) {
                toast.push(
                    <Notification title="Error">
                        ¡La cédula ya está registrada!
                    </Notification>,
                )
                return
            }

            if (!phoneSnapshot.empty) {
                toast.push(
                    <Notification title="Error">
                        ¡El número de teléfono ya está registrado!
                    </Notification>,
                )
                return
            }

            // La sesión de quien crea no cambia (ver crearCuentaDeAcceso).
            const user = await crearCuentaDeAcceso(emailLower, values.password)

            // La ficha usa el uid de la cuenta de acceso como id (así lo
            // espera la API y las reglas de Firestore). La contraseña solo
            // vive en Firebase Auth: nunca se guarda en la ficha.
            await setDoc(doc(db, 'Usuarios', user.uid), {
                nombre: values.nombre,
                email: emailLower,
                cedula: cedulaNormalized,
                phone: values.phone,
                typeUser: values.typeUser || 'Cliente',
                uid: user.uid,
                estado:
                    values.typeUser === 'Certificador' ||
                    values.typeUser === 'Soporte'
                        ? Array.isArray(values.estado)
                            ? values.estado
                            : [values.estado]
                        : values.estado,
                createdAt: Date.now(),
            })

            toast.push(
                <Notification title="Éxito">
                    Usuario creado exitosamente.
                </Notification>,
            )

            setDrawerCreateIsOpen(false)

            getData()
        } catch (error) {
            if (error instanceof Yup.ValidationError) {
                error.inner.forEach((validationError) => {
                    toast.push(
                        <Notification title="Error">
                            {validationError.message}
                        </Notification>,
                    )
                })
            } else {
                console.error('Error creando Usuario:', error)
                toast.push(
                    <Notification title="Error">
                        Hubo un error al crear el Usuario.
                    </Notification>,
                )
            }
        }
    }

    const handleSearchChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        setSearchTerm(event.target.value)
    }

    const handleExportExcel = async () => {
        const tableRows = table.getRowModel().rows
        if (tableRows.length === 0) {
            toast.push(
                <Notification title="Sin datos">
                    No hay usuarios para exportar.
                </Notification>,
            )
            return
        }

        const columns: ExcelColumnConfig[] = [
            { header: 'Nombre', key: 'Nombre' },
            { header: 'Cedula', key: 'Cedula' },
            { header: 'Email', key: 'Email', isLink: true, linkPrefix: 'mailto:' },
            { header: 'Numero Telefonico', key: 'Telefono' },
            { header: 'Estado', key: 'Estado' },
            { header: 'Tipo de Usuario', key: 'TipoUsuario' },
            { header: 'Fecha de registro', key: 'FechaRegistro' },
            { header: 'Cantidad de Vehículos', key: 'Vehiculos' },
            { header: 'Marca vehículo', key: 'VehMarca' },
            { header: 'Modelo vehículo', key: 'VehModelo' },
            { header: 'Año vehículo', key: 'VehAnio' },
            { header: 'Placa', key: 'VehPlaca' },
            { header: 'Color vehículo', key: 'VehColor' },
            { header: 'Kilometraje', key: 'VehKm' },
        ]

        const emptyVeh = {
            VehMarca: '',
            VehModelo: '',
            VehAnio: '',
            VehPlaca: '',
            VehColor: '',
            VehKm: '',
        }

        // De 10 en 10, igual que el conteo de vehículos (ver enLotes).
        const rowsNested = await enLotes(
            tableRows,
            25,
            async (row) => {
                const p = row.original
                const base = {
                    Nombre: p.nombre ?? '',
                    Cedula: p.cedula ?? '',
                    Email: p.email ?? '',
                    Telefono: p.phone ?? '',
                    Estado: formatEstadoForTableExport(p.estado),
                    TipoUsuario: p.typeUser ?? '',
                    FechaRegistro: formatUserCreatedAtDisplay(p.createdAtMs ?? 0),
                    Vehiculos: String(p.vehiculosCount ?? 0),
                }
                try {
                    const snap = await getDocs(
                        collection(db, 'Usuarios', p.id, 'Vehiculos'),
                    )
                    const vehs = snap.docs.map((d) => d.data() as VehicleData)
                    if (vehs.length === 0) {
                        return [{ ...base, ...emptyVeh }]
                    }
                    return vehs.map((v) => ({
                        ...base,
                        VehMarca: String(v.vehiculo_marca ?? ''),
                        VehModelo: String(v.vehiculo_modelo ?? ''),
                        VehAnio:
                            v.vehiculo_anio != null ? String(v.vehiculo_anio) : '',
                        VehPlaca: String(v.vehiculo_placa ?? ''),
                        VehColor: String(v.vehiculo_color ?? ''),
                        VehKm:
                            v.KM != null && Number.isFinite(Number(v.KM))
                                ? String(v.KM)
                                : '',
                    }))
                } catch (err) {
                    console.error('Error leyendo Vehiculos para export', p.id, err)
                    return [{ ...base, ...emptyVeh }]
                }
            },
        )
        const rows = rowsNested.flat()

        const worksheet = createStyledWorksheet(rows, columns)
        const workbook = XLSX.utils.book_new()
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Usuarios')
        try {
            await downloadWorkbookWithFrozenHeader(workbook, 'Usuarios.xlsx')
        } catch (error) {
            console.error('No se pudo aplicar el congelado de encabezado:', error)
            XLSX.writeFile(workbook, 'Usuarios.xlsx')
        }
        toast.push(
            <Notification title="Exportación exitosa">
                El archivo Excel se ha descargado correctamente.
            </Notification>,
        )
    }

    const handleSaveChanges = async () => {
        if (selectedPerson) {
            try {
                const usersRef = collection(db, 'Usuarios')
                const emailLower = selectedPerson.email.toLowerCase();

                const cedulaNormalized = formatPrefixedDocumentId(
                    getPrefixedDocumentPrefix(selectedPerson.cedula, 'V'),
                    getPrefixedDocumentNumber(selectedPerson.cedula, 'V'),
                )
                const cedulaQuery = query(
                    usersRef,
                    where('cedula', '==', cedulaNormalized),
                )
                const cedulaSnapshot = await getDocs(cedulaQuery)

                const phoneQuery = query(
                    usersRef,
                    where('phone', '==', selectedPerson.phone),
                )
                const phoneSnapshot = await getDocs(phoneQuery)

                // Validar cédula: debe ser única o la misma que ya tenía el usuario
                if (!cedulaSnapshot.empty) {
                    const existingUser = cedulaSnapshot.docs[0].data()
                    // Si la cédula existe y pertenece a otro usuario (diferente UID), es un error
                    if (existingUser.uid !== selectedPerson.uid) {
                        toast.push(
                            <Notification title="Error">
                                ¡La cédula ya está registrada por otro usuario!
                            </Notification>,
                        )
                        return
                    }
                }

                // Validar teléfono: debe ser único o el mismo que ya tenía el usuario
                if (!phoneSnapshot.empty) {
                    const existingUser = phoneSnapshot.docs[0].data()
                    // Si el teléfono existe y pertenece a otro usuario (diferente UID), es un error
                    if (existingUser.uid !== selectedPerson.uid) {
                        toast.push(
                            <Notification title="Error">
                                ¡El número de teléfono ya está registrado por otro usuario!
                            </Notification>,
                        )
                        return
                    }
                }

                const userDoc = doc(db, 'Usuarios', selectedPerson.uid)
                const updateData: any = {
                    nombre: selectedPerson.nombre,
                    email: emailLower,
                    cedula: cedulaNormalized,
                    phone: selectedPerson.phone,
                    typeUser: selectedPerson.typeUser,
                    estado:
                        selectedPerson.typeUser === 'Certificador' ||
                        selectedPerson.typeUser === 'Soporte'
                            ? Array.isArray(selectedPerson.estado)
                                ? selectedPerson.estado
                                : [selectedPerson.estado]
                            : selectedPerson.estado,
                }

                await updateDoc(userDoc, updateData)

                toast.push(
                    <Notification title="Éxito">
                        Usuario actualizado con éxito.
                    </Notification>,
                )
                setDrawerIsOpen(false)
                getData()
            } catch (error) {
                console.error('Error actualizando el usuario:', error)
                // Mensaje de error
                toast.push(
                    <Notification title="Error">
                        Hubo un error al actualizar el usuario.
                    </Notification>,
                )
            }
        }
    }

    // Obtener iniciales de los nombres
    const getInitials = (nombre: string | undefined): string => {
        if (!nombre) return ''
        const words = nombre.split(' ').filter(Boolean)
        return words
            .map((word) => {
                if (typeof word === 'string' && word.length > 0) {
                    return word[0].toUpperCase()
                }
                return ''
            })
            .join('')
    }
    const columns: ColumnDef<Person>[] = [
        ...(!isSupportRole
            ? [
                  {
                      id: 'select',
                      header: ({ table }) => (
                          <IndeterminateCheckbox
                              checked={table.getIsAllPageRowsSelected()}
                              indeterminate={table.getIsSomePageRowsSelected()}
                              onChange={table.getToggleAllPageRowsSelectedHandler()}
                          />
                      ),
                      cell: ({ row }) => (
                          <div className="px-1">
                              <IndeterminateCheckbox
                                  checked={row.getIsSelected()}
                                  disabled={!row.getCanSelect()}
                                  indeterminate={row.getIsSomeSelected()}
                                  onChange={row.getToggleSelectedHandler()}
                              />
                          </div>
                      ),
                      enableSorting: false,
                  } as ColumnDef<Person>,
              ]
            : []),
        {
            header: 'Nombre',
            accessorKey: 'nombre',
            cell: ({ getValue }) => getValue(),
            filterFn: 'includesString',
            sortingFn: 'alphanumeric',
        },
        {
            header: 'Cedula',
            accessorKey: 'cedula',
            filterFn: 'includesString',
            sortingFn: 'alphanumeric',
        },
        {
            header: 'Email',
            accessorKey: 'email',
            filterFn: 'includesString',
            sortingFn: 'alphanumeric',
        },

        {
            header: 'Numero Telefonico',
            accessorKey: 'phone',
            filterFn: 'includesString',
            sortingFn: 'alphanumeric',
            cell: ({ row }) => {
                const nombre = row.original.nombre
                return (
                    <div className="flex items-center">
                        <Avatar
                            style={{ backgroundColor: '#887677' }}
                            className="mr-2 w-6 h-6 flex items-center justify-center rounded-full"
                        >
                            <span className="text-white font-bold">
                                {getInitials(nombre)}
                            </span>
                        </Avatar>
                        {row.original.phone}{' '}
                    </div>
                )
            },
        },
        {
            header: 'Estado',
            accessorFn: (row) => formatEstadoForTableExport(row.estado),
            id: 'estado',
            filterFn: 'includesString',
            sortingFn: 'alphanumeric',
            cell: ({ row }) => {
                const estado = row.original.estado
                if (isTodosLosEstados(estado)) {
                    return (
                        <span className="px-2 py-1 text-xs bg-blue-100 text-blue-800 rounded-full">
                            {TODOS_ESTADOS_LABEL}
                        </span>
                    )
                }
                if (Array.isArray(estado)) {
                    return (
                        <div className="flex flex-wrap gap-1">
                            {estado.map((est, index) => (
                                <span
                                    key={index}
                                    className="px-2 py-1 text-xs bg-blue-100 text-blue-800 rounded-full"
                                >
                                    {est}
                                </span>
                            ))}
                        </div>
                    )
                }
                return <span>{estado}</span>
            },
        },
        {
            header: 'Tipo de Usuario',
            accessorKey: 'typeUser',
            sortingFn: 'alphanumeric',
            cell: ({ row }) => {
                const typeUser = row.getValue('typeUser') as string // Aserción de tipo
                let icon
                let color

                switch (typeUser) {
                    case 'Cliente':
                        icon = <FaUserCircle className="text-green-500 mr-1" />
                        color = 'text-green-500'
                        break
                    case 'Certificador':
                        icon = <FaUserShield className="text-yellow-500 mr-1" />
                        color = 'text-yellow-500'
                        break
                    case 'Soporte':
                        icon = <FaUserShield className="text-blue-500 mr-1" />
                        color = 'text-blue-500'
                        break
                    default:
                        icon = null
                        color = 'text-gray-500'
                }

                return (
                    <div className={`flex items-center ${color}`}>
                        {icon}
                        <span>{typeUser}</span>
                    </div>
                )
            },
        },
        {
            header: 'Fecha de registro',
            accessorKey: 'createdAtMs',
            sortingFn: (rowA, rowB) => {
                const a = rowA.original.createdAtMs ?? 0
                const b = rowB.original.createdAtMs ?? 0
                const av = a > 0 ? a : -1
                const bv = b > 0 ? b : -1
                return av - bv
            },
            cell: ({ row }) =>
                formatUserCreatedAtDisplay(row.original.createdAtMs ?? 0),
        },
        {
            header: 'Cantidad de Vehículos',
            accessorKey: 'vehiculosCount',
            sortingFn: (rowA, rowB) => {
                const a = rowA.original.vehiculosCount ?? 0
                const b = rowB.original.vehiculosCount ?? 0
                return a - b
            },
            cell: ({ row }) => (
                <span className="tabular-nums font-medium text-gray-800">
                    {row.original.vehiculosCount ?? 0}
                </span>
            ),
        },
        {
            id: 'acciones',
            header: 'Acciones',
            enableSorting: false,
            cell: ({ row }) => {
                const person = row.original
                return (
                    <div className="flex gap-2 items-center">
                        <button
                            onClick={() => openVehicleDialog(person)}
                            className="text-amber-600 hover:text-amber-700"
                            title="Ver vehículo"
                        >
                            <FaCar />
                        </button>
                        {/* Las fichas del personal solo las edita el administrador (reglas de Firestore). */}
                        {!(
                            isSupportRole &&
                            (person.typeUser === 'Certificador' ||
                                person.typeUser === 'Soporte')
                        ) ? (
                            <button
                                onClick={() => openDrawer(person)}
                                className="text-blue-900"
                                title="Editar"
                            >
                                <FaEdit />
                            </button>
                        ) : null}
                        {!isSupportRole ? (
                            <button
                                onClick={() => openDialog(person)}
                                className="text-red-700"
                                title="Eliminar"
                            >
                                <FaTrash />
                            </button>
                        ) : null}
                    </div>
                )
            },
        },
    ]

    const { Tr, Th, Td, THead, TBody, Sorter } = Table

    const onDialogClose = (e: MouseEvent) => {
        console.log('onDialogClose', e)
        setIsOpen(false)
        setSelectedPerson(null)
    }

    const onBulkDeleteDialogClose = () => {
        setBulkDeleteDialogOpen(false)
    }

    const openBulkDeleteDialog = () => {
        const selectedCount = Object.keys(rowSelection).filter(
            (key) => rowSelection[key],
        ).length
        if (selectedCount === 0) {
            toast.push(
                <Notification title="Sin selección" type="warning">
                    Selecciona al menos un usuario para eliminar.
                </Notification>,
            )
            return
        }
        setBulkDeleteDialogOpen(true)
    }

    const handleDrawerClose = (e: MouseEvent) => {
        setDrawerCreateIsOpen(false)
        setNewUser({
            nombre: '',
            email: '',
            cedula: '',
            phone: '',
            typeUser: 'Cliente',
            password: '',
            confirmPassword: '',
            id: '',
            uid: '',
            estado: '',
        })

        setSelectedPerson(null)
    }

    const filteredUsers = useMemo(() => {
        const { from: fechaFromYmd, to: fechaToYmd } =
            creationRangeToYmd(creationDateRange)
        return dataUsers.filter(
            (p) =>
                personEnGrupo(p, grupo) &&
                personMatchesCiudadFilter(p, filterCiudad) &&
                personMatchesTipoFilter(p, filterTypeUser) &&
                personMatchesFechaRegistroYmd(p, fechaFromYmd, fechaToYmd),
        )
    }, [dataUsers, filterCiudad, filterTypeUser, creationDateRange, grupo])

    const clearListFilters = () => {
        setSearchTerm('')
        setFilterCiudad('')
        setFilterTypeUser('')
        setCreationDateRange([null, null])
    }

    const hayFiltrosActivos =
        Boolean(searchTerm.trim()) ||
        Boolean(filterCiudad) ||
        Boolean(filterTypeUser) ||
        Boolean(creationDateRange[0]) ||
        Boolean(creationDateRange[1])

    const handleDelete = async () => {
        if (isSupportRole) {
            toast.push(
                <Notification title="Acción no permitida" type="warning">
                    El rol Soporte no tiene permisos para eliminar usuarios.
                </Notification>,
            )
            setIsOpen(false)
            setSelectedPerson(null)
            return
        }
        if (selectedPerson) {
            console.log('Eliminando a:', selectedPerson)

            try {
                await deleteUserRecord(selectedPerson)

                try {
                    await deleteAuthUsers([selectedPerson.id])
                } catch (authError) {
                    console.error(
                        'Error eliminando cuenta de Auth:',
                        authError,
                    )
                    toast.push(
                        <Notification title="Advertencia" type="warning">
                            El usuario fue eliminado de la base de datos, pero
                            no se pudo eliminar la cuenta de autenticación.
                        </Notification>,
                    )
                }

                const toastNotification = (
                    <Notification title="Éxito">
                        Usuario {selectedPerson.nombre} eliminado con éxito.
                    </Notification>
                )
                toast.push(toastNotification)

                getData()
            } catch (error) {
                console.error('Error eliminando el usuario:', error)

                const errorNotification = (
                    <Notification title="Error">
                        Hubo un error eliminando el usuario.
                    </Notification>
                )
                toast.push(errorNotification)
            } finally {
                setIsOpen(false)
                setSelectedPerson(null)
            }
        }
    }

    // Los conductores no registran cédula ni estado en la app: esas columnas
    // salían vacías en todas las filas.
    // Se recalcula en cada render, igual que `columns` (sin memo, sin columnas viejas).
    const columnasVisibles =
        grupo === 'conductores'
            ? columns.filter((c) => {
                  const k = c as { accessorKey?: string; id?: string }
                  return k.accessorKey !== 'cedula' && k.id !== 'estado'
              })
            : columns

    const table = useReactTable({
        data: filteredUsers,
        columns: columnasVisibles,
        state: {
            sorting,
            columnFilters: filtering,
            globalFilter: searchTerm,
            rowSelection,
        },
        enableRowSelection: true,
        onRowSelectionChange: setRowSelection,
        getRowId: (row) => row.id,
        onSortingChange: setSorting,
        onColumnFiltersChange: setFiltering,
        onGlobalFilterChange: (updater) => {
            const next = typeof updater === 'function' ? updater(searchTerm) : updater
            setSearchTerm(next ?? '')
        },
        globalFilterFn: (row, _columnId, filterValue) => {
            const term = (filterValue ?? '').toString().toLowerCase().trim()
            if (!term) return true
            return personSearchableText(row.original).includes(term)
        },
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
    })

    const selectedUsersCount = Object.keys(rowSelection).filter(
        (key) => rowSelection[key],
    ).length

    const handleBulkDelete = async () => {
        if (isSupportRole) {
            toast.push(
                <Notification title="Acción no permitida" type="warning">
                    El rol Soporte no tiene permisos para eliminar usuarios.
                </Notification>,
            )
            onBulkDeleteDialogClose()
            return
        }

        const selectedUsers = filteredUsers.filter(
            (person) => rowSelection[person.id],
        )
        if (selectedUsers.length === 0) {
            toast.push(
                <Notification title="Sin selección" type="warning">
                    No hay usuarios seleccionados para eliminar.
                </Notification>,
            )
            onBulkDeleteDialogClose()
            return
        }

        setIsBulkDeleting(true)
        try {
            for (const person of selectedUsers) {
                await deleteUserRecord(person)
            }

            let authDeleted = 0
            let authFailed = 0
            try {
                const authResult = await deleteAuthUsers(
                    selectedUsers.map((person) => person.id),
                )
                authDeleted = authResult.deletedCount
                authFailed = authResult.failedCount
            } catch (authError) {
                console.error('Error eliminando cuentas de Auth:', authError)
                authFailed = selectedUsers.length
            }

            setRowSelection({})
            await getData()
            onBulkDeleteDialogClose()

            if (authFailed > 0) {
                toast.push(
                    <Notification title="Eliminación parcial" type="warning">
                        Se eliminaron {selectedUsers.length} usuario(s) de la
                        base de datos. Cuentas Auth eliminadas: {authDeleted};
                        fallidas: {authFailed}.
                    </Notification>,
                )
            } else {
                toast.push(
                    <Notification title="Éxito" type="success">
                        Se eliminaron {selectedUsers.length} usuario(s) con
                        éxito.
                    </Notification>,
                )
            }
        } catch (error) {
            console.error('Error eliminando usuarios en lote:', error)
            toast.push(
                <Notification title="Error">
                    Hubo un error eliminando los usuarios seleccionados.
                </Notification>,
            )
        } finally {
            setIsBulkDeleting(false)
        }
    }

    const [currentPage, setCurrentPage] = useEstadoRecordado('Users/Users:pagina', 1)
    const [rowsPerPage, setRowsPerPage] = useEstadoRecordado('Users/Users:filas', 10)
    // Vista tipo app (tarjetas) por defecto; la tabla sigue disponible.
    const [vista, setVista] = useEstadoRecordado<Vista>('Users/Users:vista', 'tarjetas')

    const [showPassword, setShowPassword] = useState(false)
    const [showConfirmPassword, setShowConfirmPassword] = useState(false)
    const data = table.getRowModel().rows
    const totalRows = data.length

    const onPaginationChange = (page: number) => {
        setCurrentPage(page)
    }

    const onRowsPerPageChange = (newRowsPerPage: number) => {
        setRowsPerPage(newRowsPerPage)
        setCurrentPage(1)
    }

    // Al abrir la lista no se vuelve a la página 1 (se conserva la recordada);
    // solo cuando el usuario cambia un filtro.
    const filtrosIniciales = useRef(true)
    useEffect(() => {
        if (filtrosIniciales.current) {
            filtrosIniciales.current = false
            return
        }
        setCurrentPage(1)
    }, [filterCiudad, filterTypeUser, creationDateRange])

    useEffect(() => {
        if (!dialogIsOpen || !selectedPerson) {
            setSingleDeleteHistorico({ loading: false, items: [] })
            return
        }

        let cancelled = false
        setSingleDeleteHistorico({ loading: true, items: [] })

        findUsersWithHistorico([
            {
                id: selectedPerson.id,
                nombre: selectedPerson.nombre,
                email: selectedPerson.email,
                vehiculosCount: selectedPerson.vehiculosCount,
            },
        ])
            .then((items) => {
                if (!cancelled) {
                    setSingleDeleteHistorico({ loading: false, items })
                }
            })
            .catch((error) => {
                console.error('Error verificando histórico del usuario:', error)
                if (!cancelled) {
                    setSingleDeleteHistorico({ loading: false, items: [] })
                }
            })

        return () => {
            cancelled = true
        }
    }, [dialogIsOpen, selectedPerson])

    useEffect(() => {
        if (!bulkDeleteDialogOpen) {
            setBulkDeleteHistorico({ loading: false, items: [] })
            return
        }

        const selectedUsers = filteredUsers.filter(
            (person) => rowSelection[person.id],
        )
        if (selectedUsers.length === 0) {
            setBulkDeleteHistorico({ loading: false, items: [] })
            return
        }

        let cancelled = false
        setBulkDeleteHistorico({ loading: true, items: [] })

        findUsersWithHistorico(
            selectedUsers.map((person) => ({
                id: person.id,
                nombre: person.nombre,
                email: person.email,
                vehiculosCount: person.vehiculosCount,
            })),
        )
            .then((items) => {
                if (!cancelled) {
                    setBulkDeleteHistorico({ loading: false, items })
                }
            })
            .catch((error) => {
                console.error(
                    'Error verificando histórico de usuarios:',
                    error,
                )
                if (!cancelled) {
                    setBulkDeleteHistorico({ loading: false, items: [] })
                }
            })

        return () => {
            cancelled = true
        }
    }, [bulkDeleteDialogOpen, rowSelection, filteredUsers])

    const startIndex = (currentPage - 1) * rowsPerPage
    const endIndex = startIndex + rowsPerPage

    const handleDrawerCloseEdit = (e: MouseEvent) => {
        console.log('Drawer cerrado', e)
        setDrawerIsOpen(false)
    }

    return (
        <>
            <EncabezadoApp titulo="Usuarios" subtitulo="Cuentas del equipo, conductores y talleres" onActualizar={handleRefresh} />
            <div className="mb-6 flex flex-col gap-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex shrink-0 items-center gap-2">
                    </div>

                    <div className="flex flex-wrap items-center justify-start gap-2 sm:justify-end">
                        {!isSupportRole && (
                            <Button
                                className="h-10 shrink-0 whitespace-nowrap px-3 text-sm text-white hover:opacity-80 sm:px-4"
                                style={{ backgroundColor: '#B91C1C' }}
                                disabled={
                                    selectedUsersCount === 0 || isBulkDeleting
                                }
                                loading={isBulkDeleting}
                                onClick={openBulkDeleteDialog}
                            >
                                Eliminar Usuarios
                                {selectedUsersCount > 0
                                    ? ` (${selectedUsersCount})`
                                    : ''}
                            </Button>
                        )}
                        <Button
                            className="h-10 shrink-0 whitespace-nowrap px-3 text-sm text-white hover:opacity-80 sm:px-4"
                            style={{ backgroundColor: '#151D61' }}
                            onClick={() => setDrawerCreateIsOpen(true)}
                        >
                            Crear Usuario
                        </Button>
                        <button
                            type="button"
                            style={{ backgroundColor: '#10B981' }}
                            className="h-10 shrink-0 whitespace-nowrap rounded-md px-3 text-sm font-medium text-white shadow-md transition duration-200 hover:opacity-90 sm:px-4"
                            onClick={handleExportExcel}
                        >
                            Exportar Excel
                        </button>
                    </div>
                </div>

                <div className="flex flex-wrap items-end gap-2">
                    <div className="w-52 shrink-0 sm:w-56">
                        <span className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-gray-500 sm:text-xs sm:normal-case sm:tracking-normal">
                            Buscar
                        </span>
                        <div className="relative">
                            <input
                                type="text"
                                placeholder="Nombre, cédula, email…"
                                className="h-10 w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-2 text-sm shadow-sm focus:border-[#151D61] focus:outline-none focus:ring-2 focus:ring-[#151D61]/20"
                                value={searchTerm}
                                onChange={handleSearchChange}
                            />
                            <HiOutlineSearch className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
                        </div>
                    </div>
                    <div className="w-[8.75rem] shrink-0 sm:w-36">
                        <span className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-gray-500 sm:text-xs sm:normal-case sm:tracking-normal">
                            Ciudad
                        </span>
                        <select
                            value={filterCiudad}
                            onChange={(e) => setFilterCiudad(e.target.value)}
                            className="h-10 w-full rounded-lg border border-gray-300 bg-white px-2 text-sm shadow-sm focus:border-[#151D61] focus:outline-none focus:ring-2 focus:ring-[#151D61]/20"
                        >
                            <option value="">Todas</option>
                            {estadoOptions.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                </option>
                            ))}
                        </select>
                    </div>
                    {grupo === 'conductores' ? null : (
                    <div className="w-[7.5rem] shrink-0 sm:w-32">
                        <span className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-gray-500 sm:text-xs sm:normal-case sm:tracking-normal">
                            Tipo
                        </span>
                        <select
                            value={filterTypeUser}
                            onChange={(e) => setFilterTypeUser(e.target.value)}
                            className="h-10 w-full rounded-lg border border-gray-300 bg-white px-2 text-sm shadow-sm focus:border-[#151D61] focus:outline-none focus:ring-2 focus:ring-[#151D61]/20"
                        >
                            <option value="">Todos</option>
                            {grupo === 'personal' ? null : <option value="Cliente">Cliente</option>}
                            <option value="Certificador">Certificador</option>
                            <option value="Soporte">Soporte</option>
                        </select>
                    </div>
                    )}
                    <div className="w-[13.5rem] shrink-0 sm:w-[15rem]">
                        <span className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-gray-500 sm:text-xs sm:normal-case sm:tracking-normal">
                            Creación
                        </span>
                        <DatePicker.DatePickerRange
                            clearable
                            className="w-full"
                            inputFormat="DD/MM/YYYY"
                            placeholder="Desde — hasta"
                            separator=" — "
                            size="sm"
                            value={creationDateRange}
                            onChange={setCreationDateRange}
                        />
                    </div>
                    <SelectorVista vista={vista} onCambio={setVista} className="ml-auto" />
                    <button
                        type="button"
                        title="Limpiar filtros"
                        aria-label="Limpiar filtros"
                        onClick={clearListFilters}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-600 shadow-sm transition hover:border-[#151D61]/40 hover:bg-[#151D61]/5 hover:text-[#151D61] disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={!hayFiltrosActivos}
                    >
                        <HiOutlineX className="h-5 w-5" />
                    </button>
                </div>
            </div>
            {usersLoading ? (
                <p className="mb-2 text-sm text-gray-500">
                    Cargando usuarios y conteo de vehículos…
                </p>
            ) : null}
            <div className="rounded-3xl border border-[#E3E5EE] bg-white p-3 shadow-sm sm:p-4">
                {vista === 'tarjetas' ? (
                    data.length ? (
                        <>
                        {(() => {
                            // La misma casilla «marcar todos» de la cabecera de la tabla.
                            const h = table
                                .getHeaderGroups()[0]
                                ?.headers.find((x) => x.column.id === 'select')
                            return h ? (
                                <label className="mb-3 inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[#1F2344]">
                                    {flexRender(h.column.columnDef.header, h.getContext())}
                                    Marcar todos
                                </label>
                            ) : null
                        })()}
                        <ul className="flex flex-col gap-3">
                            {data.slice(startIndex, endIndex).map((row) => {
                                const celda = (id: string) => {
                                    const c = row.getVisibleCells().find((x) => x.column.id === id)
                                    return c ? flexRender(c.column.columnDef.cell, c.getContext()) : null
                                }
                                const u = row.original
                                const vehiculos = u.vehiculosCount ?? 0
                                return (
                                    <li
                                        key={row.id}
                                        className="flex flex-col gap-3 rounded-2xl border border-[#E3E5EE] bg-white p-3 shadow-sm transition hover:border-[#151D61]/30 hover:shadow-md sm:flex-row sm:items-center sm:gap-4 sm:p-4"
                                    >
                                        <div className="flex min-w-0 flex-1 items-start gap-3">
                                            {celda('select')}
                                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#151D61] text-base font-bold text-[#FCC800]">
                                                {getInitials(u.nombre)}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <p className="truncate text-base font-semibold text-[#1F2344]">
                                                        {u.nombre || 'Sin nombre'}
                                                    </p>
                                                    <span className="rounded-full bg-[#F5F6FA] px-2.5 py-0.5 text-xs font-semibold">
                                                        {celda('typeUser')}
                                                    </span>
                                                </div>
                                                <p className="mt-0.5 truncate text-sm text-[#5B6078]">
                                                    {[u.cedula, u.email, u.phone].filter(Boolean).join(' · ') || '—'}
                                                </p>
                                                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5B6078]">
                                                    <span>Registro: {formatUserCreatedAtDisplay(u.createdAtMs ?? 0)}</span>
                                                    <span>
                                                        {vehiculos} {vehiculos === 1 ? 'vehículo' : 'vehículos'}
                                                    </span>
                                                    <span>{celda('estado')}</span>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="shrink-0 self-end text-lg sm:self-center">{celda('acciones')}</div>
                                    </li>
                                )
                            })}
                        </ul>
                        </>
                    ) : !usersLoading ? (
                        <div className="px-4 py-16 text-center">
                            <p className="text-base font-semibold text-[#1F2344]">No hay usuarios aquí</p>
                            <p className="mt-1 text-sm text-[#5B6078]">Prueba con otros filtros o limpia la búsqueda.</p>
                        </div>
                    ) : null
                ) : (
                    <div className="overflow-x-auto">
                <Table className="w-full rounded-lg ">
                    <THead>
                        {table.getHeaderGroups().map((headerGroup) => (
                            <Tr key={headerGroup.id}>
                                {headerGroup.headers.map((header) => {
                                    return (
                                        <Th
                                            key={header.id}
                                            colSpan={header.colSpan}
                                        >
                                            {header.isPlaceholder ? null : (
                                                <div
                                                    className={
                                                        header.column.getCanSort()
                                                            ? 'inline-flex cursor-pointer select-none items-center gap-1.5'
                                                            : ''
                                                    }
                                                    onClick={header.column.getToggleSortingHandler()}
                                                    role={
                                                        header.column.getCanSort()
                                                            ? 'button'
                                                            : undefined
                                                    }
                                                >
                                                    {flexRender(
                                                        header.column.columnDef
                                                            .header,
                                                        header.getContext(),
                                                    )}
                                                    {header.column.getCanSort() ? (
                                                        <Sorter
                                                            sort={
                                                                header.column.getIsSorted() ||
                                                                false
                                                            }
                                                        />
                                                    ) : null}
                                                </div>
                                            )}
                                        </Th>
                                    )
                                })}
                            </Tr>
                        ))}
                    </THead>
                    <TBody>
                        {data.slice(startIndex, endIndex).map((row) => {
                            return (
                                <Tr key={row.id}>
                                    {row.getVisibleCells().map((cell) => {
                                        return (
                                            <Td key={cell.id}>
                                                {flexRender(
                                                    cell.column.columnDef.cell,
                                                    cell.getContext(),
                                                )}
                                            </Td>
                                        )
                                    })}
                                </Tr>
                            )
                        })}
                    </TBody>
                </Table>
                    </div>
                )}
                <Pagination
                    onChange={onPaginationChange}
                    currentPage={currentPage}
                    totalRows={totalRows}
                    rowsPerPage={rowsPerPage}
                    onRowsPerPageChange={onRowsPerPageChange}
                />
            </div>
            <Dialog
                isOpen={dialogIsOpen}
                onClose={onDialogClose}
                onRequestClose={onDialogClose}
            >
                <h5 className="mb-4">Confirmar Eliminación</h5>
                <DeleteHistoricoWarning
                    loading={singleDeleteHistorico.loading}
                    items={singleDeleteHistorico.items}
                    entitySingular="usuario"
                    entityPlural="usuarios"
                />
                <p>
                    ¿Estás seguro de que deseas eliminar a{' '}
                    {selectedPerson?.nombre}? También se eliminará su cuenta de
                    autenticación.
                </p>
                <div className="text-right mt-6">
                    <Button
                        className="ltr:mr-2 rtl:ml-2"
                        variant="plain"
                        onClick={onDialogClose}
                    >
                        Cancelar
                    </Button>
                    <Button
                        style={{ backgroundColor: '#B91C1C' }}
                        className="text-white hover:opacity-80"
                        onClick={handleDelete}
                    >
                        Eliminar
                    </Button>
                </div>
            </Dialog>

            <Dialog
                isOpen={bulkDeleteDialogOpen}
                onClose={onBulkDeleteDialogClose}
                onRequestClose={onBulkDeleteDialogClose}
            >
                <h5 className="mb-4">Confirmar eliminación múltiple</h5>
                <DeleteHistoricoWarning
                    loading={bulkDeleteHistorico.loading}
                    items={bulkDeleteHistorico.items}
                    entitySingular="usuario"
                    entityPlural="usuarios"
                />
                <p className="mb-3 text-gray-700">
                    ¿Estás seguro de que deseas eliminar{' '}
                    <strong>{selectedUsersCount}</strong> usuario(s)
                    seleccionado(s)? Se eliminarán de la base de datos y de
                    autenticación.
                </p>
                <div className="text-right mt-6">
                    <Button
                        className="ltr:mr-2 rtl:ml-2"
                        variant="plain"
                        onClick={onBulkDeleteDialogClose}
                        disabled={isBulkDeleting}
                    >
                        Cancelar
                    </Button>
                    <Button
                        style={{ backgroundColor: '#B91C1C' }}
                        className="text-white hover:opacity-80"
                        onClick={handleBulkDelete}
                        loading={isBulkDeleting}
                    >
                        Eliminar Usuarios
                    </Button>
                </div>
            </Dialog>

            {/* Popup información del vehículo. Datos desde subcolección Usuarios/{uid}/Vehiculos. */}
            <Dialog
                isOpen={vehicleDialogOpen}
                onClose={closeVehicleDialog}
                onRequestClose={closeVehicleDialog}
            >
                <div className="flex items-center gap-2 mb-2">
                    <FaCar className="text-amber-600 w-5 h-5" />
                    <h5 className="mb-0">Información del vehículo</h5>
                </div>
                <p className="text-gray-600 text-sm mb-4">
                    Usuario: <span className="font-semibold text-gray-800">{selectedPersonForVehicle?.nombre ?? '—'}</span>
                </p>

                {vehiclesLoading ? (
                    <p className="text-gray-500 text-sm py-4">Cargando vehículos...</p>
                ) : userVehicles.length === 0 ? (
                    <p className="text-gray-500 text-sm py-4">Este usuario no tiene vehículos registrados.</p>
                ) : (
                    <>
                        {/* Selector de vehículo (tabs): marca, modelo, año */}
                        {userVehicles.length > 1 && (
                            <div className="mb-4">
                                <label className="block text-sm font-medium text-gray-700 mb-2">Vehículo</label>
                                <div className="flex gap-2 flex-wrap">
                                    {userVehicles.map((v, idx) => {
                                        const tabLabel = [v.vehiculo_marca, v.vehiculo_modelo, v.vehiculo_anio]
                                            .filter(Boolean)
                                            .join(' ') || `Vehículo ${idx + 1}`
                                        return (
                                            <button
                                                key={v.id}
                                                type="button"
                                                onClick={() => setSelectedVehicleIndex(idx)}
                                                className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                                                    selectedVehicleIndex === idx
                                                        ? 'bg-[#151D61] text-white'
                                                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                                }`}
                                            >
                                                {tabLabel}
                                            </button>
                                        )
                                    })}
                                </div>
                            </div>
                        )}

                        {userVehicles[selectedVehicleIndex] && (() => {
                            const v = userVehicles[selectedVehicleIndex]
                            const marcaModeloAnio = [v.vehiculo_marca, v.vehiculo_modelo, v.vehiculo_anio]
                                .filter(Boolean)
                                .join(' ') || '—'
                            return (
                                <div className="space-y-3 border border-gray-200 rounded-lg p-4 bg-gray-50">
                                    <div className="flex justify-between items-start gap-3 border-b border-gray-200 pb-2 mb-2">
                                        <div className="flex-1 min-w-0">
                                            <span className="text-gray-600 block">Vehículo</span>
                                            <span className="font-medium">{marcaModeloAnio}{v.vehiculo_color ? ` — ${v.vehiculo_color}` : ''}</span>
                                        </div>
                                        {v.path && (
                                            <button
                                                type="button"
                                                onClick={() => openImagePopup(v.path!)}
                                                className="shrink-0 rounded overflow-hidden border border-gray-200 bg-white cursor-pointer hover:opacity-90 transition-opacity"
                                                title="Ver imagen del vehículo"
                                            >
                                                <img
                                                    src={v.path}
                                                    alt="Vehículo"
                                                    className="w-20 h-14 object-cover block"
                                                />
                                            </button>
                                        )}
                                    </div>
                                    {(v.vehiculo_placa != null && v.vehiculo_placa !== '') && (
                                        <div className="flex justify-between">
                                            <span className="text-gray-600">Placa:</span>
                                            <span className="font-medium">{v.vehiculo_placa}</span>
                                        </div>
                                    )}
                                    {v.tipo_vehiculo != null && (
                                        <div className="flex justify-between">
                                            <span className="text-gray-600">Tipo de vehículo:</span>
                                            <span className="font-medium">{v.tipo_vehiculo}</span>
                                        </div>
                                    )}
                                    <div className="flex justify-between">
                                        <span className="text-gray-600">KM del vehículo:</span>
                                        <span className="font-medium">{v.KM != null ? `${v.KM.toLocaleString('es-ES')} km` : '—'}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-gray-600">Próximo cambio de aceite:</span>
                                        <span className="font-medium">{formatVehicleTimestamp(v.proximo_cambio_aceite)}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-gray-600">KM de correa de tiempo:</span>
                                        <span className="font-medium">{v.KM_correa_tiempo != null ? `${v.KM_correa_tiempo.toLocaleString('es-ES')} km` : '—'}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-gray-600">Último cambio de bujías y filtros:</span>
                                        <span className="font-medium">{formatVehicleTimestamp(v.ultimo_cambio_bujias_filtro)}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-gray-600">Último cambio de pila de gasolina:</span>
                                        <span className="font-medium">{formatVehicleTimestamp(v.ultimo_cambio_pila_gasolina)}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-gray-600">KM de la última rotación de cauchos:</span>
                                        <span className="font-medium">{v.KM_ultima_rotacion_cauchos != null ? `${v.KM_ultima_rotacion_cauchos.toLocaleString('es-ES')} km` : '—'}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-gray-600">Último lavado completo (chasis, motor, ducha marina):</span>
                                        <span className="font-medium">{formatVehicleTimestamp(v.ultimo_lavado)}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-gray-600">Contratación de RCV (versión Plus):</span>
                                        <span className="font-medium">{v.contratacion_RCV == null ? '—' : v.contratacion_RCV ? 'Sí' : 'No'}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-gray-600">Contratación de servicio de grúa (versión Plus):</span>
                                        <span className="font-medium">{v.grua == null ? '—' : v.grua ? 'Sí' : 'No'}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-gray-600">Última vez gasolina:</span>
                                        <span className="font-medium">{formatVehicleTimestamp(v.ultima_vez_gasolina)}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-gray-600">Última vez alineación:</span>
                                        <span className="font-medium">{formatVehicleTimestamp(v.ultima_vez_alineacion)}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-gray-600">Activo:</span>
                                        <span className="font-medium">{v.activo == null ? '—' : v.activo ? 'Sí' : 'No'}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-gray-600">Por defecto:</span>
                                        <span className="font-medium">{v.por_defecto == null ? '—' : v.por_defecto ? 'Sí' : 'No'}</span>
                                    </div>
                                </div>
                            )
                        })()}
                    </>
                )}

                <div className="text-right mt-6">
                    <Button
                        style={{ backgroundColor: '#151D61' }}
                        className="text-white hover:opacity-80"
                        onClick={closeVehicleDialog}
                    >
                        Cerrar
                    </Button>
                </div>
            </Dialog>

            {/* Popup imagen del vehículo con zoom */}
            <Dialog
                isOpen={imagePopupOpen}
                onClose={closeImagePopup}
                onRequestClose={closeImagePopup}
                width={640}
                className="overflow-hidden"
            >
                <div className="flex flex-col h-full max-h-[85vh] pr-8">
                    <div className="flex items-center gap-4 mb-3">
                        <h5 className="mb-0">Imagen del vehículo</h5>
                        <div className="flex items-center gap-2">
                            <Button
                                size="sm"
                                variant="solid"
                                onClick={handleZoomOut}
                                disabled={imageZoom <= ZOOM_MIN}
                                icon={<HiOutlineMinus className="text-lg" />}
                                title="Alejar"
                            />
                            <span className="text-sm text-gray-600 min-w-[3rem] text-center">
                                {Math.round(imageZoom * 100)}%
                            </span>
                            <Button
                                size="sm"
                                variant="solid"
                                onClick={handleZoomIn}
                                disabled={imageZoom >= ZOOM_MAX}
                                icon={<HiOutlinePlus className="text-lg" />}
                                title="Acercar"
                            />
                        </div>
                    </div>
                    <div className="flex-1 overflow-auto bg-gray-100 rounded-lg flex items-center justify-center p-2 min-h-[300px]">
                        {imagePopupUrl && (
                            <img
                                src={imagePopupUrl}
                                alt="Vehículo"
                                className="max-w-full max-h-[70vh] object-contain transition-transform duration-150 select-none"
                                style={{ transform: `scale(${imageZoom})` }}
                                draggable={false}
                            />
                        )}
                    </div>
                    <div className="text-right mt-3">
                        <Button
                            style={{ backgroundColor: '#151D61' }}
                            className="text-white hover:opacity-80"
                            onClick={closeImagePopup}
                        >
                            Cerrar
                        </Button>
                    </div>
                </div>
            </Dialog>

            <Drawer
                isOpen={drawerIsOpen}
                onClose={handleDrawerCloseEdit}
                className="rounded-md shadow"
            >
                <h2 className="mb-4 text-xl font-bold">Editar Usuario</h2>
                <div className="flex flex-col space-y-6">
                    {/* Campo para Nombre */}
                    <label className="flex flex-col">
                        <span className="font-semibold text-gray-700">
                            Nombre:
                        </span>
                        <input
                            type="text"
                            value={selectedPerson?.nombre || ''}
                            onChange={(e) =>
                                setSelectedPerson((prev: any) => ({
                                    ...prev,
                                    nombre: e.target.value,
                                }))
                            }
                            className="mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-200"
                        />
                    </label>

                    {/* Campo para Email */}
                    <label className="flex flex-col">
                        <span className="font-semibold text-gray-700">
                            Email:
                        </span>
                        <input
                            type="email"
                            value={selectedPerson?.email || ''}
                            readOnly
                            onChange={(e) =>
                                setSelectedPerson((prev: any) => ({
                                    ...prev,
                                    email: e.target.value,
                                }))
                            }
                            className="mt-1 p-3 border border-gray-300 rounded-lg bg-gray-100 transition duration-200 cursor-not-allowed"
                        />
                    </label>

                    {/* Campo para Cédula */}
                    <label className="flex flex-col">
                        <span className="font-semibold text-gray-700">
                            Cédula:
                        </span>
                        <div className="flex items-center mt-1">
                            <select
                                value={getPrefixedDocumentPrefix(
                                    selectedPerson?.cedula,
                                    'V',
                                )}
                                onChange={(e) =>
                                    setSelectedPerson((prev: any) => ({
                                        ...prev,
                                        cedula: formatPrefixedDocumentId(
                                            e.target.value,
                                            getPrefixedDocumentNumber(
                                                prev?.cedula,
                                                'V',
                                            ),
                                        ),
                                    }))
                                }
                                className="mx-2 p-3 border border-gray-300 rounded-l-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-200"
                            >
                                <option value="V">V-</option>
                                <option value="E">E-</option>
                                <option value="C">C-</option>
                                <option value="G">G-</option>
                                <option value="J">J-</option>
                                <option value="P">P-</option>
                            </select>
                            <input
                                type="text"
                                inputMode="numeric"
                                maxLength={10}
                                value={getPrefixedDocumentNumber(
                                    selectedPerson?.cedula,
                                    'V',
                                )}
                                onChange={(e) =>
                                    setSelectedPerson((prev: any) => ({
                                        ...prev,
                                        cedula: formatPrefixedDocumentId(
                                            getPrefixedDocumentPrefix(
                                                prev?.cedula,
                                                'V',
                                            ),
                                            e.target.value,
                                        ),
                                    }))
                                }
                                className="p-3 border border-gray-300 rounded-r-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-200 mx-2 w-full"
                            />
                        </div>
                    </label>

                    {/* Campo para Teléfono */}
                    <label className="flex flex-col">
                        <span className="font-semibold text-gray-700">
                            Teléfono:
                        </span>
                        <input
                            type="text"
                            value={selectedPerson?.phone || ''}
                            placeholder="Ejem (4142611966)"
                            onChange={(e) => {
                                // Remover 0 al principio si se pega texto
                                const value = e.target.value.replace(/^0+/, '')
                                setSelectedPerson((prev: any) => ({
                                    ...prev,
                                    phone: value,
                                }))
                            }}
                            onKeyDown={(e) => {
                                // Prevenir escribir 0 al principio
                                if (e.currentTarget.value === '' && e.key === '0') {
                                    e.preventDefault()
                                }
                            }}
                            className="mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-200"
                        />
                    </label>

                    {/* Campo para Tipo de Usuario */}
                    <label className="flex flex-col">
                        <span className="font-semibold text-gray-700">
                            Tipo de Usuario:
                        </span>
                        <select
                            value={selectedPerson?.typeUser || 'Cliente'}
                            disabled={isSupportRole}
                            onChange={(e) => {
                                const newTypeUser = e.target.value
                                setSelectedPerson((prev: any) => {
                                    if (!prev) return prev
                                    if (prev.typeUser === newTypeUser) return prev
                                    return {
                                        ...prev,
                                        typeUser: newTypeUser,
                                        estado:
                                            newTypeUser === 'Certificador' ||
                                            newTypeUser === 'Soporte'
                                                ? []
                                                : '',
                                    }
                                })
                            }}
                            className={`mt-1 p-3 border border-gray-300 rounded-lg transition duration-200 ${
                                isSupportRole
                                    ? 'bg-gray-100 cursor-not-allowed'
                                    : 'focus:outline-none focus:ring-2 focus:ring-blue-500'
                            }`}
                        >
                            <option value="Cliente">Cliente</option>
                            <option value="Certificador">Certificador</option>
                            <option value="Soporte">Soporte</option>
                        </select>
                    </label>

                    {/* Campo para Estados */}
                        <label className="flex flex-col">
                            <span className="font-semibold text-gray-700">
                                Estado:
                            </span>
                            {selectedPerson?.typeUser === 'Certificador' ||
                            selectedPerson?.typeUser === 'Soporte' ? (
                                <Select
                                    isMulti
                                    options={certificadorEstadoSelectOptions}
                                    value={getCertificadorMultiSelectValue(
                                        selectedPerson?.estado,
                                    )}
                                    onChange={(selectedOptions) => {
                                        setSelectedPerson((prev: any) => ({
                                            ...prev,
                                            estado:
                                                resolveCertificadorEstadoMultiOnChange(
                                                    prev?.estado,
                                                    selectedOptions as any,
                                                ),
                                        }))
                                    }}
                                    components={{
                                        MultiValue: (props: any) =>
                                            CertificadorEstadosMultiValue(
                                                selectedPerson?.estado,
                                                props,
                                            ),
                                    }}
                                    placeholder="Seleccione los estados..."
                                    className="mt-1"
                                />
                            ) : (
                                <Select
                                    options={estadoOptions}
                                    value={estadoOptions.find((option) => 
                                        !Array.isArray(selectedPerson?.estado) && option.value === selectedPerson?.estado
                                    ) || null}
                                    onChange={(selectedOption) => {
                                        setSelectedPerson((prev: any) => ({
                                            ...prev,
                                            estado: selectedOption ? selectedOption.value : '',
                                        }));
                                    }}
                                    placeholder="Seleccione un estado..."
                                    className="mt-1"
                                />
                            )}
                        </label>
                </div>

                <div className="text-right mt-6">
                    <Button
                        className="mr-2"
                        variant="default"
                        onClick={handleDrawerCloseEdit}
                    >
                        Cancelar
                    </Button>
                    <Button
                        onClick={handleSaveChanges}
                        style={{ backgroundColor: '#151D61' }}
                        className="text-white hover:opacity-80"
                    >
                        Guardar Cambios
                    </Button>
                </div>
            </Drawer>

            <Drawer
                isOpen={drawerCreateIsOpen}
                onClose={() => setDrawerCreateIsOpen(false)}
                className="rounded-md shadow"
            >
                <h2 className="mb-4 text-xl font-bold">Crear Usuario</h2>
                <Formik
                    initialValues={{
                        nombre: '',
                        email: '',
                        cedula: '',
                        phone: '',
                        typeUser: 'Cliente',
                        password: '',
                        confirmPassword: '',
                        estado: '',
                    }}
                    validationSchema={validationSchema}
                    onSubmit={(values, { setSubmitting }) => {
                        handleCreateUser(values)
                        setSubmitting(false)
                    }}
                >
                    {({ isSubmitting, setFieldValue, values }) => {
                        // Efecto para limpiar el estado cuando cambie el tipo de usuario
                        React.useEffect(() => {
                            if (
                                values.typeUser === 'Certificador' ||
                                values.typeUser === 'Soporte'
                            ) {
                                setFieldValue('estado', [])
                            } else {
                                setFieldValue('estado', '')
                            }
                        }, [values.typeUser, setFieldValue])

                        return (
                        <Form className="flex flex-col space-y-6">
                            {/* Nombre */}
                            <div className="flex flex-col">
                                <label className="font-semibold text-gray-700">
                                    Nombre:
                                </label>
                                <Field
                                    type="text"
                                    name="nombre"
                                    className="mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                                <ErrorMessage
                                    name="nombre"
                                    component="div"
                                    className="text-red-600 text-sm mt-1"
                                />
                            </div>

                            {/* Email */}
                            <div className="flex flex-col">
                                <label className="font-semibold text-gray-700">
                                    Email:
                                </label>
                                <Field
                                    type="email"
                                    name="email"
                                    className="mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                                <ErrorMessage
                                    name="email"
                                    component="div"
                                    className="text-red-600 text-sm mt-1"
                                />
                            </div>

                            {/* Cédula */}
                            <div className="flex flex-col">
                                <label className="font-semibold text-gray-700">
                                    Cédula:
                                </label>
                                <div className="flex items-center mt-1">
                                    <select
                                        name="cedulaPrefix"
                                        value={getPrefixedDocumentPrefix(
                                            values.cedula,
                                            'V',
                                        )}
                                        onChange={(e) => {
                                            setFieldValue(
                                                'cedula',
                                                formatPrefixedDocumentId(
                                                    e.target.value,
                                                    getPrefixedDocumentNumber(
                                                        values.cedula,
                                                        'V',
                                                    ),
                                                ),
                                            )
                                        }}
                                        className="mx-2 p-3 border border-gray-300 rounded-l-lg"
                                    >
                                        <option value="V">V-</option>
                                        <option value="E">E-</option>
                                        <option value="C">C-</option>
                                        <option value="G">G-</option>
                                        <option value="J">J-</option>
                                        <option value="P">P-</option>
                                    </select>
                                    <Field
                                        type="text"
                                        name="cedula"
                                        inputMode="numeric"
                                        maxLength={10}
                                        value={getPrefixedDocumentNumber(
                                            values.cedula,
                                            'V',
                                        )}
                                        onChange={(e: any) => {
                                            setFieldValue(
                                                'cedula',
                                                formatPrefixedDocumentId(
                                                    getPrefixedDocumentPrefix(
                                                        values.cedula,
                                                        'V',
                                                    ),
                                                    e.target.value,
                                                ),
                                            )
                                        }}
                                        className="p-3 border border-gray-300 rounded-r-lg mx-2 w-full"
                                    />
                                    <ErrorMessage
                                        name="cedula"
                                        component="div"
                                        className="text-red-600 text-sm mt-1"
                                    />
                                </div>
                            </div>

                            {/* Teléfono */}
                            <div className="flex flex-col">
                                <label className="font-semibold text-gray-700">
                                    Teléfono:
                                </label>
                                <Field
                                    type="text"
                                    name="phone"
                                    placeholder="Ejem (4142611966)"
                                    className="mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                                        // Prevenir escribir 0 al principio
                                        if (e.currentTarget.value === '' && e.key === '0') {
                                            e.preventDefault()
                                        }
                                    }}
                                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                                        // Remover 0 al principio si se pega texto
                                        const value = e.target.value.replace(/^0+/, '')
                                        // Actualizar el valor del campo usando Formik
                                        setFieldValue('phone', value)
                                    }}
                                />
                                <ErrorMessage
                                    name="phone"
                                    component="div"
                                    className="text-red-600 text-sm mt-1"
                                />
                            </div>

                            {/* Tipo de Usuario */}
                            <div className="flex flex-col">
                                <label className="font-semibold text-gray-700">
                                    Tipo de Usuario:
                                </label>
                                <Field
                                    as="select"
                                    name="typeUser"
                                    className="mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                >
                                    <option value="Cliente">Cliente</option>
                                    {/* Crear personal es del administrador (reglas de Firestore). */}
                                    {!isSupportRole ? (
                                        <>
                                            <option value="Certificador">
                                                Certificador
                                            </option>
                                            <option value="Soporte">Soporte</option>
                                        </>
                                    ) : null}
                                </Field>
                                <ErrorMessage
                                    name="typeUser"
                                    component="div"
                                    className="text-red-600 text-sm mt-1"
                                />
                            </div>

                            {/* Campo para Estados */}
<div className="flex flex-col">
    <label className="font-semibold text-gray-700">Estado:</label>
    {values.typeUser === 'Certificador' || values.typeUser === 'Soporte' ? (
        <Field name="estado">
            {({ field, form }: any) => (
                <Select
                    isMulti
                    field={field}
                    form={form}
                    options={certificadorEstadoSelectOptions}
                    value={getCertificadorMultiSelectValue(values.estado)}
                    onChange={(selectedOptions) => {
                        form.setFieldValue(
                            field.name,
                            resolveCertificadorEstadoMultiOnChange(
                                values.estado,
                                selectedOptions as any,
                            ),
                        )
                    }}
                    components={{
                        MultiValue: (props: any) =>
                            CertificadorEstadosMultiValue(
                                values.estado,
                                props,
                            ),
                    }}
                    placeholder="Seleccione los estados..."
                    className="mt-1"
                />
            )}
        </Field>
    ) : (
        <Field name="estado">
            {({ field, form }: any) => (
                <Select
                    field={field}
                    form={form}
                    options={estadoOptions}
                    value={estadoOptions.find((option) => option.value === values.estado) || null}
                    onChange={(selectedOption) => {
                        form.setFieldValue(field.name, selectedOption ? selectedOption.value : '');
                    }}
                    placeholder="Seleccione un estado..."
                    className="mt-1"
                />
            )}
        </Field>
    )}
    <ErrorMessage
        name="estado"
        component="div"
        className="text-red-600 text-sm mt-1"
    />
</div>

                            {/* Contraseña */}
                            <div className="flex flex-col relative">
                                <label className="font-semibold text-gray-700">
                                    Contraseña:
                                </label>
                                <Field
                                    type={showPassword ? 'text' : 'password'}
                                    name="password"
                                    className="mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                                <button
                                    type="button"
                                    onClick={() =>
                                        setShowPassword((prev) => !prev)
                                    }
                                    className="absolute right-3 top-10 text-gray-600"
                                >
                                    {showPassword ? <FaEyeSlash /> : <FaEye />}
                                </button>
                                <ErrorMessage
                                    name="password"
                                    component="div"
                                    className="text-red-600 text-sm mt-1"
                                />
                            </div>

                            {/* Confirmar Contraseña */}
                            <div className="flex flex-col relative mt-4">
                                <label className="font-semibold text-gray-700">
                                    Confirmar Contraseña:
                                </label>
                                <Field
                                    type={
                                        showConfirmPassword
                                            ? 'text'
                                            : 'password'
                                    }
                                    name="confirmPassword"
                                    className="mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                                <button
                                    type="button"
                                    onClick={() =>
                                        setShowConfirmPassword((prev) => !prev)
                                    }
                                    className="absolute right-3 top-10 text-gray-600"
                                >
                                    {showConfirmPassword ? (
                                        <FaEyeSlash />
                                    ) : (
                                        <FaEye />
                                    )}
                                </button>
                                <ErrorMessage
                                    name="confirmPassword"
                                    component="div"
                                    className="text-red-600 text-sm mt-1"
                                />
                            </div>

                            {/* Botones */}
                            <div className="text-right mt-6">
                                <Button
                                    variant="default"
                                    onClick={() => {
                                        setDrawerCreateIsOpen(false) // Cierra el drawer
                                    }}
                                    className="mr-2"
                                >
                                    Cancelar
                                </Button>
                                <Button
                                    type="submit"
                                    style={{ backgroundColor: '#151D61' }}
                                    className="text-white hover:opacity-80"
                                    disabled={isSubmitting}
                                >
                                    {isSubmitting ? 'Guardando...' : 'Crear'}
                                </Button>
                            </div>
                        </Form>
                    );
                    }}
                </Formik>
            </Drawer>
        </>
    )
}

export default Users
