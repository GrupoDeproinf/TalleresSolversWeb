import { useEffect, useMemo, useState } from 'react'
import Pagination from '@/components/ui/Pagination'
import Table from '@/components/ui/Table'
import Select from '@/components/ui/Select'
import DatePicker from '@/components/ui/DatePicker'
import type { DatePickerRangeValue } from '@/components/ui/DatePicker/DatePickerRange'
import {
    flexRender,
    getCoreRowModel,
    getFilteredRowModel,
    getSortedRowModel,
    useReactTable,
} from '@tanstack/react-table'
import type {
    ColumnDef,
    ColumnFiltersState,
    ColumnSort,
} from '@tanstack/react-table'
import {
    collection,
    documentId,
    getDocs,
    query,
    Timestamp,
    where,
} from 'firebase/firestore'
import { db } from '@/configs/firebaseAssets.config'
import toast from '@/components/ui/toast'
import Notification from '@/components/ui/Notification'
import { exportStyledExcel } from '@/utils/excelExport'
import { HiOutlineX } from 'react-icons/hi'
import { useSearchParams } from 'react-router-dom'
import PanelNegocio from '@/views/pages/Garages/PanelNegocio'
import EnlaceNegocio from '@/views/pages/Garages/EnlaceNegocio'

import useEstadoRecordado from '@/utils/hooks/useEstadoRecordado'
import SelectorVista, { type Vista } from '@/components/shared/SelectorVista'
import { cargarTalleresActivos, esDeTallerActivo } from '@/utils/talleresActivos'

/** Fecha guardada en el navegador, o null si no es válida. */
const fechaValida = (v: unknown): Date | null => {
    if (!v) return null
    const d = new Date(v as string)
    return Number.isNaN(d.getTime()) ? null : d
}

type ServicesContact = {
    nombre_servicio?: string
    uid_servicio: string
    taller?: string
    uid_taller?: string
    fecha_creacion?: Timestamp
    precio?: number
    usuario?: {
        email?: string
        id?: string
        nombre?: string
    }
    ciudad_taller?: string
    categoria_label?: string
    id?: string
}

type SimpleSelectOpt = { value: string; label: string }

function formatFechaCreacionContact(
    ts: Timestamp | Date | undefined,
): string {
    if (!ts) return ''
    try {
        if (typeof (ts as Timestamp).toDate === 'function') {
            return (ts as Timestamp).toDate().toLocaleString('es-ES')
        }
        if (ts instanceof Date) return ts.toLocaleString('es-ES')
    } catch {
        /* ignorar */
    }
    return ''
}

function serviceContactSearchableText(r: ServicesContact): string {
    const parts: string[] = []
    const push = (...vals: (string | number | undefined | null)[]) => {
        for (const v of vals) {
            if (v === undefined || v === null) continue
            parts.push(String(v))
        }
    }
    push(
        r.nombre_servicio,
        r.taller,
        r.uid_taller,
        r.uid_servicio,
        r.id,
    )
    if (r.precio !== undefined && r.precio !== null) {
        parts.push(String(r.precio))
    }
    parts.push(formatFechaCreacionContact(r.fecha_creacion))
    const u = r.usuario
    if (u) {
        push(u.nombre, u.email, u.id)
    }
    return parts.join(' ').toLowerCase()
}

type ServiceContactHistoryProps = {
    exportSignal?: number
    refreshSignal?: number
    searchTerm?: string
}

const Services = ({
    exportSignal = 0,
    refreshSignal = 0,
    searchTerm = '',
}: ServiceContactHistoryProps) => {
    const [sorting, setSorting] = useState<ColumnSort[]>([])
    const [filtering, setFiltering] = useState<ColumnFiltersState>([])
    const [dataServicesContact, setDataServicesContact] = useState<
        ServicesContact[]
    >([])
    const [filterCity, setFilterCity] = useEstadoRecordado(
        'ServiceContact/ServiceContactHistory:ciudad',
        '',
    )
    // Filtra por el servicio contactado (nombre_servicio).
    const [filterCategory, setFilterCategory] = useEstadoRecordado(
        'ServiceContact/ServiceContactHistory:servicio',
        '',
    )
    // Se guarda como texto ISO para poder recordarlo entre pantallas.
    const [rangoGuardado, setRangoGuardado] = useEstadoRecordado<
        [string | null, string | null]
    >('ServiceContact/ServiceContactHistory:fechas', [null, null])
    const creationDateRange = useMemo<DatePickerRangeValue>(
        () => [
            fechaValida(rangoGuardado[0]),
            fechaValida(rangoGuardado[1]),
        ],
        [rangoGuardado],
    )
    const setCreationDateRange = (v: DatePickerRangeValue) =>
        setRangoGuardado([
            v[0] ? new Date(v[0]).toISOString() : null,
            v[1] ? new Date(v[1]).toISOString() : null,
        ])

    // ?taller=<uid> (desde el perfil de un taller): solo los contactos de ese taller.
    const [searchParams, setSearchParams] = useSearchParams()
    const tallerUrl = (searchParams.get('taller') || '').trim()
    const quitarFiltroTaller = () => {
        const next = new URLSearchParams(searchParams)
        next.delete('taller')
        setSearchParams(next, { replace: true })
    }

    // Ciudad de cada taller: se pide UNA vez por taller y en grupos de 30
    // (antes: una consulta por cada contacto, miles a la vez; la conexión se
    // saturaba y, si fallaba una, la tabla quedaba vacía).
    const ciudadesDeTalleres = async (uids: string[]) => {
        const ciudades = new Map<string, string>()
        const nombres = new Map<string, string>()
        const grupos: string[][] = []
        for (let i = 0; i < uids.length; i += 30) grupos.push(uids.slice(i, i + 30))
        for (let i = 0; i < grupos.length; i += 5) {
            await Promise.all(
                grupos.slice(i, i + 5).map(async (grupo) => {
                    try {
                        const snap = await getDocs(
                            query(
                                collection(db, 'Usuarios'),
                                where(documentId(), 'in', grupo),
                            ),
                        )
                        snap.forEach((d) => {
                            const data = d.data()
                            // Fase 4: el nombre del negocio sale de su ficha si el
                            // contacto no lo guardó (antes salía «Sin nombre»).
                            const nombreFicha = String(data.nombre || data.nombre_taller || '').trim()
                            if (nombreFicha) nombres.set(d.id, nombreFicha)
                            ciudades.set(
                                d.id,
                                data.ciudad ||
                                    (Array.isArray(data.estado)
                                        ? data.estado[0]
                                        : data.estado) ||
                                    'Sin ciudad',
                            )
                        })
                    } catch (error) {
                        console.error('Error leyendo talleres:', error)
                    }
                }),
            )
        }
        return { ciudades, nombres }
    }

    const [cargando, setCargando] = useState(true)
    const [errorCarga, setErrorCarga] = useState('')

    const getAllData = async () => {
        setCargando(true)
        setErrorCarga('')
        try {
            const [servicesSnapshot, activos] = await Promise.all([
                getDocs(query(collection(db, 'servicesContact'))),
                cargarTalleresActivos(),
            ])
            const servicios = servicesSnapshot.docs
                .filter((d) => esDeTallerActivo(d.data(), activos))
                .map(
                (serviceDoc) =>
                    ({
                        ...serviceDoc.data(),
                        uid_servicio: serviceDoc.id,
                    }) as ServicesContact,
            )
            const uids = [
                ...new Set(
                    servicios
                        .map((s) => String(s.uid_taller || '').trim())
                        .filter(Boolean),
                ),
            ]
            const { ciudades, nombres } = await ciudadesDeTalleres(uids)
            const ms = (v: unknown) =>
                v instanceof Timestamp ? v.toMillis() : 0

            setDataServicesContact(
                servicios
                    // Fase 4: del más reciente al más antiguo.
                    .sort((a, b) => ms(b.fecha_creacion) - ms(a.fecha_creacion))
                    .map((service) => ({
                    ...service,
                    taller:
                        String(service.taller || '').trim() ||
                        nombres.get(String(service.uid_taller || '').trim()) ||
                        '',
                    ciudad_taller:
                        ciudades.get(String(service.uid_taller || '').trim()) ||
                        'Sin ciudad',
                    categoria_label: service.nombre_servicio || 'Sin servicio',
                })),
            )
        } catch (error) {
            console.error('Error obteniendo los datos:', error)
            setErrorCarga(
                'No pudimos cargar los contactos. Toca el botón de actualizar para reintentar.',
            )
        } finally {
            setCargando(false)
        }
    }

    useEffect(() => {
        getAllData()
    }, [])

    useEffect(() => {
        if (refreshSignal > 0) {
            void getAllData()
            toast.push(
                <Notification title="Datos actualizados">
                    La tabla ha sido actualizada con éxito.
                </Notification>,
            )
        }
    }, [refreshSignal])

    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => {
        if (exportSignal > 0) {
            void handleExportToExcel()
        }
    }, [exportSignal])

    const cityOptions = useMemo<SimpleSelectOpt[]>(() => {
        const values = new Set<string>()
        dataServicesContact.forEach((s) => {
            const city = s.ciudad_taller?.trim()
            if (city) values.add(city)
        })
        return [
            { value: '', label: 'Todas' },
            ...Array.from(values)
                .sort((a, b) => a.localeCompare(b, 'es'))
                .map((v) => ({ value: v, label: v })),
        ]
    }, [dataServicesContact])

    const categoryOptions = useMemo<SimpleSelectOpt[]>(() => {
        const values = new Set<string>()
        dataServicesContact.forEach((s) => {
            const category = s.categoria_label?.trim()
            if (category) values.add(category)
        })
        return [
            { value: '', label: 'Todas' },
            ...Array.from(values)
                .sort((a, b) => a.localeCompare(b, 'es'))
                .map((v) => ({ value: v, label: v })),
        ]
    }, [dataServicesContact])

    const filteredContacts = useMemo(() => {
        const [fromRaw, toRaw] = creationDateRange
        const from = fromRaw ? new Date(fromRaw) : null
        const to = toRaw ? new Date(toRaw) : null
        if (from) from.setHours(0, 0, 0, 0)
        if (to) to.setHours(23, 59, 59, 999)

        return dataServicesContact.filter((s) => {
            if (tallerUrl && String(s.uid_taller || '').trim() !== tallerUrl)
                return false
            if (filterCity && s.ciudad_taller !== filterCity) return false
            if (filterCategory && s.categoria_label !== filterCategory)
                return false
            if (from || to) {
                const created =
                    s.fecha_creacion instanceof Timestamp
                        ? s.fecha_creacion.toDate()
                        : null
                if (!created) return false
                if (from && created < from) return false
                if (to && created > to) return false
            }
            return true
        })
    }, [
        dataServicesContact,
        filterCity,
        filterCategory,
        creationDateRange,
        tallerUrl,
    ])

    const nombreTallerUrl = useMemo(() => {
        if (!tallerUrl) return ''
        const c = dataServicesContact.find(
            (s) => String(s.uid_taller || '').trim() === tallerUrl,
        )
        return c?.taller || ''
    }, [dataServicesContact, tallerUrl])

    const clearFilters = () => {
        setFilterCity('')
        setFilterCategory('')
        setRangoGuardado([null, null])
    }

    const hasActiveFilters =
        Boolean(filterCity) ||
        Boolean(filterCategory) ||
        Boolean(creationDateRange[0]) ||
        Boolean(creationDateRange[1])

    const columns: ColumnDef<ServicesContact>[] = [
        {
            header: 'Nombre del Servicio',
            accessorKey: 'nombre_servicio',
        },
        {
            header: 'Negocio',
            accessorKey: 'taller',
            cell: ({ row }) => {
                const nombre = row.original.taller || 'Sin nombre'
                const uid = String(row.original.uid_taller || '').trim()
                if (!uid) return nombre
                return (
                    <EnlaceNegocio uid={uid} className="font-medium text-[#151D61] hover:underline">
                        {nombre}
                    </EnlaceNegocio>
                )
            },
        },
        {
            header: 'Precio',
            accessorKey: 'precio',
        },
        {
            header: 'Fecha de Creación',
            cell: ({ row }) => {
                // Asegúrate de acceder correctamente al valor
                const fechaCreacion = row.original.fecha_creacion;
                if (fechaCreacion) {
                    // Si es un Timestamp, conviértelo a Date y formatea
                    if (fechaCreacion.toDate) {
                        return fechaCreacion.toDate().toLocaleString(); // Formato de fecha y hora
                    }
                    // Si ya es un Date, formatea directamente
                    if (fechaCreacion instanceof Date) {
                        return fechaCreacion.toLocaleString();
                    }
                }
                return 'Sin fecha'; // Para valores no válidos
            },
        },
        {
            header: 'Nombre del Usuario',
            accessorKey: 'usuario.nombre', // Acceso directo al campo anidado
        },
        {
            header: 'Correo del Usuario',
            accessorKey: 'usuario.email', // Acceso directo al campo anidado
        },
    ];

    const { Tr, Th, Td, THead, TBody } = Table

    const table = useReactTable({
        data: filteredContacts,
        columns,
        state: {
            sorting,
            columnFilters: filtering,
            globalFilter: searchTerm,
        },
        onSortingChange: setSorting,
        onColumnFiltersChange: setFiltering,
        globalFilterFn: (row, _columnId, filterValue) => {
            const term = (filterValue ?? '').toString().toLowerCase().trim()
            if (!term) return true
            return serviceContactSearchableText(row.original).includes(term)
        },
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
    })

    const [currentPage, setCurrentPage] = useEstadoRecordado('ServiceContact/ServiceContactHistory:pagina', 1)
    const [rowsPerPage, setRowsPerPage] = useEstadoRecordado('ServiceContact/ServiceContactHistory:filas', 10)
    // Vista tipo app (tarjetas) por defecto; la tabla sigue disponible.
    const [vista, setVista] = useEstadoRecordado<Vista>('ServiceContact/ServiceContactHistory:vista', 'tarjetas')

    // Suponiendo que tienes un array de datos
    const data = table.getRowModel().rows // O la fuente de datos que estés utilizando
    const filasPagina = data.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage)
    const totalRows = data.length

    // Si un filtro deja menos filas, no quedarse en una página vacía.
    useEffect(() => {
        const ultima = Math.max(1, Math.ceil(totalRows / rowsPerPage))
        if (!cargando && currentPage > ultima) setCurrentPage(1)
    }, [cargando, currentPage, rowsPerPage, setCurrentPage, totalRows])

    const onPaginationChange = (page: number) => {
        setCurrentPage(page)
    }

    const onRowsPerPageChange = (newRowsPerPage: number) => {
        setRowsPerPage(newRowsPerPage)
        setCurrentPage(1)
    }

    const handleExportToExcel = async () => {
        const rowsToExport = table.getFilteredRowModel().rows
        const formattedData = rowsToExport.map((row) => {
            const service = row.original
            return {
                nombreServicio: service.nombre_servicio || 'N/A',
                negocio: service.taller || 'N/A',
                ciudad: service.ciudad_taller || 'N/A',
                precio: String(service.precio ?? 'N/A'),
                fechaCreacion: service.fecha_creacion
                    ? service.fecha_creacion.toDate().toLocaleString()
                    : 'N/A',
                nombreUsuario: service.usuario?.nombre || 'N/A',
                correoUsuario: service.usuario?.email || 'N/A',
            }
        })
    
        if (formattedData.length === 0) {
            toast.push(
                <Notification title="Sin datos para exportar">
                    No hay datos disponibles en el rango de fechas seleccionado.
                </Notification>,
            );
            return;
        }
    
        await exportStyledExcel({
            rows: formattedData,
            columns: [
                { header: 'Nombre del Servicio', key: 'nombreServicio' },
                { header: 'Negocio', key: 'negocio' },
                { header: 'Ciudad', key: 'ciudad' },
                { header: 'Precio', key: 'precio' },
                { header: 'Fecha de Creación', key: 'fechaCreacion' },
                { header: 'Nombre del Usuario', key: 'nombreUsuario' },
                {
                    header: 'Correo del Usuario',
                    key: 'correoUsuario',
                    linkType: 'email',
                },
            ],
            sheetName: 'Servicios',
            fileName: 'ServiciosSolicitados.xlsx',
        })
    
        toast.push(
            <Notification title="Exportación exitosa">
                El archivo Excel se ha descargado correctamente.
            </Notification>,
        )
    }
    
    
    
    
    
    return (
        <>
            <PanelNegocio />
            <div>
                {cargando ? (
                    <p role="status" className="mb-3 text-sm font-medium text-[#151D61]">
                        Cargando contactos…
                    </p>
                ) : null}
                {errorCarga ? (
                    <p role="alert" className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">
                        {errorCarga}
                    </p>
                ) : null}
                <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    {tallerUrl ? (
                        <div className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#151D61]/10 px-3 py-1.5 text-sm text-[#151D61]">
                            <span>
                                Solo los contactos de{' '}
                                <strong>{nombreTallerUrl || 'este negocio'}</strong>
                            </span>
                            <button
                                type="button"
                                title="Ver los contactos de todos los negocios"
                                aria-label="Quitar el filtro por negocio"
                                className="rounded-full p-0.5 hover:bg-[#151D61]/15"
                                onClick={quitarFiltroTaller}
                            >
                                <HiOutlineX className="h-4 w-4" />
                            </button>
                        </div>
                    ) : null}
                    <div className="flex min-w-0 flex-1 flex-nowrap items-end justify-end gap-x-2 overflow-x-auto pb-0.5">
                        <div className="flex w-[11.25rem] shrink-0 flex-col gap-0.5 sm:w-[12rem]">
                            <span className="text-[10px] font-medium uppercase tracking-wide text-gray-500 sm:text-xs sm:normal-case sm:tracking-normal">
                                Servicio
                            </span>
                            <Select<SimpleSelectOpt, false>
                                size="sm"
                                isSearchable
                                className="w-full"
                                options={categoryOptions}
                                value={
                                    categoryOptions.find(
                                        (o) => o.value === filterCategory,
                                    ) ?? categoryOptions[0]
                                }
                                onChange={(opt) =>
                                    setFilterCategory(opt?.value ?? '')
                                }
                                placeholder="Todas"
                            />
                        </div>
                        <div className="flex w-[11.25rem] shrink-0 flex-col gap-0.5 sm:w-[12rem]">
                            <span className="text-[10px] font-medium uppercase tracking-wide text-gray-500 sm:text-xs sm:normal-case sm:tracking-normal">
                                Ciudad
                            </span>
                            <Select<SimpleSelectOpt, false>
                                size="sm"
                                isSearchable
                                className="w-full"
                                options={cityOptions}
                                value={
                                    cityOptions.find(
                                        (o) => o.value === filterCity,
                                    ) ?? cityOptions[0]
                                }
                                onChange={(opt) =>
                                    setFilterCity(opt?.value ?? '')
                                }
                                placeholder="Todas"
                            />
                        </div>
                        <div className="flex w-[13.75rem] shrink-0 flex-col gap-0.5 sm:w-[15rem]">
                            <span className="text-[10px] font-medium uppercase tracking-wide text-gray-500 sm:text-xs sm:normal-case sm:tracking-normal">
                                Fecha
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
                            onClick={clearFilters}
                            disabled={!hasActiveFilters}
                            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-600 shadow-sm transition hover:border-[#151D61]/40 hover:bg-[#151D61]/5 hover:text-[#151D61] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <HiOutlineX className="h-5 w-5" />
                        </button>
                    </div>
                </div>
                <div className="rounded-3xl border border-[#E3E5EE] bg-white p-3 shadow-sm sm:p-4">
                    {vista === 'tarjetas' ? (
                        filasPagina.length ? (
                            <ul className="flex flex-col gap-3">
                                {filasPagina.map((row) => {
                                    const c = row.original
                                    const celdaNegocio = row
                                        .getVisibleCells()
                                        .find((x) => x.column.id === 'taller')
                                    // Igual que la columna «Precio» de la tabla (sin suponer moneda).
                                    const precio =
                                        c.precio !== undefined && c.precio !== null && String(c.precio) !== ''
                                            ? String(c.precio)
                                            : ''
                                    return (
                                        <li
                                            key={row.id}
                                            className="flex flex-col gap-2 rounded-2xl border border-[#E3E5EE] bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:gap-4 sm:p-4"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-base font-semibold text-[#1F2344]">
                                                    {c.nombre_servicio || 'Servicio sin nombre'}
                                                </p>
                                                <p className="mt-0.5 truncate text-sm text-[#5B6078]">
                                                    {celdaNegocio
                                                        ? flexRender(celdaNegocio.column.columnDef.cell, celdaNegocio.getContext())
                                                        : c.taller || 'Sin nombre'}
                                                    {c.ciudad_taller ? ` · ${c.ciudad_taller}` : ''}
                                                    {c.categoria_label ? ` · ${c.categoria_label}` : ''}
                                                </p>
                                                <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#5B6078]">
                                                    <span>
                                                        Conductor:{' '}
                                                        <strong className="text-[#1F2344]">
                                                            {c.usuario?.nombre || 'Sin nombre'}
                                                        </strong>
                                                        {c.usuario?.email ? ` · ${c.usuario.email}` : ''}
                                                    </span>
                                                    <span>{formatFechaCreacionContact(c.fecha_creacion) || 'Sin fecha'}</span>
                                                </p>
                                            </div>
                                            {precio ? (
                                                <div className="shrink-0 text-right">
                                                    <div className="text-xs text-[#5B6078]">Precio</div>
                                                    <div className="text-base font-bold text-[#1F2344]">{precio}</div>
                                                </div>
                                            ) : null}
                                        </li>
                                    )
                                })}
                            </ul>
                        ) : (
                            <div className="px-4 py-16 text-center">
                                <p className="text-base font-semibold text-[#1F2344]">No hay contactos aquí</p>
                                <p className="mt-1 text-sm text-[#5B6078]">Prueba con otros filtros o limpia la búsqueda.</p>
                            </div>
                        )
                    ) : (
                        <div className="overflow-x-auto">
                    <Table className="w-full rounded-lg">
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
                                                        {...{
                                                            className:
                                                                header.column.getCanSort()
                                                                    ? 'cursor-pointer select-none'
                                                                    : '',
                                                            onClick:
                                                                header.column.getToggleSortingHandler(),
                                                        }}
                                                    >
                                                        {flexRender(
                                                            header.column
                                                                .columnDef
                                                                .header,
                                                            header.getContext(),
                                                        )}
                                                        
                                                    </div>
                                                )}
                                            </Th>
                                        )
                                    })}
                                </Tr>
                            ))}
                        </THead>
                        <TBody>
                            {filasPagina
                                .map((row) => {
                                    return (
                                        <Tr key={row.id}>
                                            {row
                                                .getVisibleCells()
                                                .map((cell) => {
                                                    return (
                                                        <Td key={cell.id}>
                                                            {flexRender(
                                                                cell.column
                                                                    .columnDef
                                                                    .cell,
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
            </div>
        </>
    )
}

export default Services
