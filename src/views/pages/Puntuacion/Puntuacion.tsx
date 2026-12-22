import { useEffect, useMemo, useRef, useState } from 'react'
import Pagination from '@/components/ui/Pagination'
import Table from '@/components/ui/Table'
import Button from '@/components/ui/Button'
import Dialog from '@/components/ui/Dialog'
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
    getDocs,
    query,
    Timestamp,
    doc,
} from 'firebase/firestore'
import { db } from '@/configs/firebaseAssets.config'
import toast from '@/components/ui/toast'
import Notification from '@/components/ui/Notification'
import { HiOutlineSearch } from 'react-icons/hi'
import { exportStyledExcel } from '@/utils/excelExport'
import { FaRegStar, FaStar } from 'react-icons/fa'
import useEstadoRecordado from '@/utils/hooks/useEstadoRecordado'
import SelectorVista, { type Vista } from '@/components/shared/SelectorVista'
import {
    cargarTalleresActivos,
    esDeTallerActivo,
    tallerDeRegistro,
} from '@/utils/talleresActivos'
import PanelNegocio from '@/views/pages/Garages/PanelNegocio'
import EnlaceNegocio from '@/views/pages/Garages/EnlaceNegocio'
import EncabezadoApp from '@/components/shared/EncabezadoApp'
import DatePicker from '@/components/ui/DatePicker'
import FiltroNegocio from '@/components/shared/FiltroNegocio'
import { enRangoDeDias, useFechasActividad, useNegocioActividad } from '@/utils/filtrosActividad'

/** Fecha de la reseña como la muestra la tabla ('Sin fecha' si no hay). */
function fechaResena(fecha: unknown): string {
    const f = fecha as { toDate?: () => Date } | Date | undefined
    if (f && typeof (f as { toDate?: () => Date }).toDate === 'function') {
        return (f as { toDate: () => Date }).toDate().toLocaleString()
    }
    if (f instanceof Date) return f.toLocaleString()
    return 'Sin fecha'
}

type Calificacion = {
    nombre_taller?: string
    uid_taller?: string
    nombre_servicio?: string
    comentario?: string
    puntuacion?: number
    fecha_creacion?: Timestamp
    usuario?: {
        email?: string
        uid?: string
        nombre?: string
    }
    id?: string
}

function formatFechaCalificacion(ts: Timestamp | Date | undefined): string {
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

function calificacionSearchableText(r: Calificacion): string {
    const parts: string[] = []
    const push = (...vals: (string | number | undefined | null)[]) => {
        for (const v of vals) {
            if (v === undefined || v === null) continue
            parts.push(String(v))
        }
    }
    push(r.nombre_taller, r.nombre_servicio, r.comentario, r.id)
    if (r.puntuacion !== undefined && r.puntuacion !== null) {
        parts.push(String(r.puntuacion))
    }
    parts.push(formatFechaCalificacion(r.fecha_creacion))
    const u = r.usuario
    if (u) {
        push(u.nombre, u.email, u.uid)
    }
    return parts.join(' ').toLowerCase()
}

type ServicioConCalificaciones = {
    nombre_servicio: string;
    uid_servicio: string; // ID del servicio
    uid_taller: string;
    calificaciones: Calificacion[]; // Subcolección de calificaciones
};

const Puntuacion = () => {
    const [sorting, setSorting] = useState<ColumnSort[]>([])
    const [filtering, setFiltering] = useState<ColumnFiltersState>([])
    const [selectedPuntuacion, setSelectedPuntuacion] =
        useState<Calificacion | null>(null)
    const [searchTerm, setSearchTerm] = useState('')
    const [starFilter, setStarFilter] = useState<number | null>(null) // null = Todas, 1-5 = esa cantidad de estrellas
    const [dataPuntuacion, setDataPuntuacion] = useState<
    Calificacion[]
    >([])
    // Fechas y negocio compartidos con las demás pestañas de Actividad.
    const fechas = useFechasActividad()
    const negocio = useNegocioActividad()
    const [cargado, setCargado] = useState(false)
    const [startDate, setStartDate] = useState<string>('')
    const [endDate, setEndDate] = useState<string>('')

    const getAllData = async () => {
        try {
            // Obtén todos los servicios
            const [serviciosSnapshot, activos] = await Promise.all([
                getDocs(collection(db, 'Servicios')),
                cargarTalleresActivos(),
            ]);
            const serviciosConCalificaciones: ServicioConCalificaciones[] = [];
    
            // Itera por cada servicio y carga las calificaciones
            await Promise.all(
                serviciosSnapshot.docs
                    .filter((d) => esDeTallerActivo(d.data(), activos))
                    .map(async (doc) => {
                    const servicioData = doc.data();
                    const uid_servicio = doc.id;
    
                    // Obtén la subcolección 'calificaciones' para cada servicio
                    const calificacionesSnapshot = await getDocs(
                        collection(db, 'Servicios', uid_servicio, 'calificaciones')
                    );
    
                    const calificaciones: Calificacion[] = calificacionesSnapshot.docs.map((calDoc) => ({
                        ...calDoc.data(),
                        id: calDoc.id,
                    })) as Calificacion[];

                    serviciosConCalificaciones.push({
                        nombre_servicio: servicioData.nombre_servicio,
                        uid_servicio,
                        uid_taller: tallerDeRegistro(servicioData),
                        calificaciones,
                    });
                })
            );
    
            // Aplana las calificaciones para mostrarlas en la tabla
            const dataPuntuacion = serviciosConCalificaciones.flatMap((servicio) =>
                servicio.calificaciones.map((calificacion) => ({
                    ...calificacion,
                    nombre_servicio: servicio.nombre_servicio, // Incluye el nombre del servicio en cada calificación
                    uid_taller: servicio.uid_taller,
                }))
            );
    
            setDataPuntuacion(dataPuntuacion);
            setCargado(true)
        } catch (error) {
            console.error('Error obteniendo los datos:', error);
        }
    };

    useEffect(() => {
        getAllData();
    }, []);
    
    

    const handleRefresh = async () => {
        await getAllData()
        toast.push(
            <Notification title="Datos actualizados">
                La tabla ha sido actualizada con éxito.
            </Notification>,
        )
    }
        
    const handleSearchChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        setSearchTerm(event.target.value)
    }

    const handleStarFilterClick = (stars: number | null) => {
        setStarFilter((prev) => (prev === stars ? null : stars))
    }

    useEffect(() => {
        setFiltering(
            starFilter !== null && starFilter >= 1 && starFilter <= 5
                ? [{ id: 'puntuacion', value: starFilter }]
                : []
        )
    }, [starFilter])

    const [dialogIsOpen, setIsOpen] = useState(false)
    
    const handleOpenDialog = () => {
        setIsOpen(true)
    }

    const handleCloseDialog = () => {
        setIsOpen(false)
        setStartDate('')
        setEndDate('')
    }


    const columns: ColumnDef<Calificacion>[] = [
        {
            header: 'Negocio',
            accessorKey: 'nombre_taller',
            cell: ({ row }) => {
                const nombre = row.original.nombre_taller || 'Sin nombre'
                const uid = row.original.uid_taller
                if (!uid) return nombre
                return (
                    <EnlaceNegocio uid={uid} className="font-medium text-blue-900 hover:underline">
                        {nombre}
                    </EnlaceNegocio>
                )
            },
        },
        {
            header: 'Servicio',
            accessorKey: 'nombre_servicio',
        },
        {
            header: 'Fecha de Creación',
            cell: ({ row }) => fechaResena(row.original.fecha_creacion),
        },
        {
            header: 'Nombre del Usuario',
            accessorKey: 'usuario.nombre',
        },
        {
            header: 'Correo del Usuario',
            accessorKey: 'usuario.email',
        },
        {
            header: 'Puntuación',
            accessorKey: 'puntuacion',
            filterFn: (row, columnId, filterValue) => {
                if (filterValue == null || filterValue === '') return true
                const val = row.getValue(columnId) as number | undefined
                const num = typeof val === 'number' ? val : Number(val)
                return num === Number(filterValue)
            },
            cell: ({ row }) => {
                const puntuacion = row.original.puntuacion || 0;
                const maxPuntuacion = 5;
    
                const estrellas = Array.from({ length: maxPuntuacion }, (_, index) =>
                    index < puntuacion ? (
                        <FaStar key={index} color="gold" />
                    ) : (
                        <FaRegStar key={index} color="gray" />
                    )
                );
    
                return <div style={{ display: 'flex', gap: '2px' }}>{estrellas}</div>;
            },
        },
        {
            header: 'Comentario',
            accessorKey: 'comentario',
        },
    ];
    
    const { Tr, Th, Td, THead, TBody, Sorter } = Table

    const resenasFiltradas = useMemo(
        () =>
            dataPuntuacion.filter((r) => {
                if (negocio.uid && String(r.uid_taller || '').trim() !== negocio.uid) return false
                return enRangoDeDias(r.fecha_creacion?.toDate?.() ?? null, fechas.rango)
            }),
        [dataPuntuacion, negocio.uid, fechas.rango],
    )

    const table = useReactTable({
        data: resenasFiltradas,
        columns,
        state: {
            sorting,
            columnFilters: filtering,
            globalFilter: searchTerm,
        },
        onSortingChange: setSorting,
        onColumnFiltersChange: setFiltering,
        onGlobalFilterChange: (updater) => {
            const next = typeof updater === 'function' ? updater(searchTerm) : updater
            setSearchTerm(next ?? '')
        },
        globalFilterFn: (row, _columnId, filterValue) => {
            const term = (filterValue ?? '').toString().toLowerCase().trim()
            if (!term) return true
            return calificacionSearchableText(row.original).includes(term)
        },
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
    })


    const [currentPage, setCurrentPage] = useEstadoRecordado('Puntuacion/Puntuacion:pagina', 1)
    const [rowsPerPage, setRowsPerPage] = useEstadoRecordado('Puntuacion/Puntuacion:filas', 10)
    // Vista tipo app (tarjetas) por defecto; la tabla sigue disponible.
    const [vista, setVista] = useEstadoRecordado<Vista>('Puntuacion/Puntuacion:vista', 'tarjetas')

    // Suponiendo que tienes un array de datos
    const data = table.getRowModel().rows // O la fuente de datos que estés utilizando
    const filasPagina = data.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage)
    const totalRows = data.length

    // Al cambiar las fechas o el negocio, volver a la página 1.
    const primeraVez = useRef(true)
    useEffect(() => {
        if (primeraVez.current) {
            primeraVez.current = false
            return
        }
        setCurrentPage(1)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [negocio.uid, fechas.rango])

    const onPaginationChange = (page: number) => {
        setCurrentPage(page)
    }

    const onRowsPerPageChange = (newRowsPerPage: number) => {
        setRowsPerPage(newRowsPerPage)
        setCurrentPage(1)
    }

    // Calcular el índice de inicio y fin para la paginación
    // Si un filtro (también el de fechas, que se cambia desde otra pestaña)
    // deja menos filas, no quedarse en una página vacía.
    useEffect(() => {
        const ultima = Math.max(1, Math.ceil(totalRows / rowsPerPage))
        if (cargado && currentPage > ultima) setCurrentPage(1)
    }, [cargado, currentPage, rowsPerPage, setCurrentPage, totalRows])

    const startIndex = (currentPage - 1) * rowsPerPage
    const endIndex = startIndex + rowsPerPage

    const handleExportToExcel = async () => {
        // Exporta lo que se ve en la tabla (búsqueda y estrellas). Las fechas
        // son opcionales: sin fechas no se recorta por fecha.
        const desde = startDate ? new Date(startDate) : null
        desde?.setUTCHours(0, 0, 0, 0)
        const hasta = endDate ? new Date(endDate) : null
        hasta?.setUTCHours(23, 59, 59, 999)

        const formattedData = table
            .getRowModel()
            .rows.map((row) => row.original)
            .filter((puntuacion) => {
                if (!desde && !hasta) return true
                const creationDate = puntuacion.fecha_creacion?.toDate?.()
                if (!creationDate) return false
                if (desde && creationDate < desde) return false
                if (hasta && creationDate > hasta) return false
                return true
            })
            .map((puntuacion) => ({
                nombreNegocio: puntuacion.nombre_taller || 'N/A',
                puntuacion: String(puntuacion.puntuacion ?? 'N/A'),
                fechaCreacion: puntuacion.fecha_creacion
                    ? puntuacion.fecha_creacion.toDate().toLocaleString()
                    : 'N/A',
                nombreUsuario: puntuacion.usuario?.nombre || 'N/A',
                correoUsuario: puntuacion.usuario?.email || 'N/A',
            }));
    
        if (formattedData.length === 0) {
            toast.push(
                <Notification title="Sin datos para exportar">
                    No hay calificaciones con los filtros y fechas elegidos.
                </Notification>,
            );
            return;
        }
    
        await exportStyledExcel({
            rows: formattedData,
            columns: [
                { header: 'Nombre del negocio', key: 'nombreNegocio' },
                { header: 'Puntuación', key: 'puntuacion' },
                { header: 'Fecha de Creación', key: 'fechaCreacion' },
                { header: 'Nombre del Usuario', key: 'nombreUsuario' },
                {
                    header: 'Correo del Usuario',
                    key: 'correoUsuario',
                    linkType: 'email',
                },
            ],
            sheetName: 'Puntuaciones',
            fileName: 'Puntuaciones.xlsx',
        });
    
        toast.push(
            <Notification title="Exportación exitosa">
                El archivo Excel se ha descargado correctamente.
            </Notification>,
        );
    
        handleCloseDialog();
    };
    
    
    
    
    
    return (
        <>
            <PanelNegocio />
            <div>
                <EncabezadoApp titulo="Puntuación de negocios" subtitulo="Cómo califican los conductores a cada negocio" onActualizar={handleRefresh} />
                <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                    <div className="flex items-center gap-3">
                        {negocio.uid ? (
                            <FiltroNegocio texto="Solo las reseñas de" nombre={negocio.nombre} onQuitar={negocio.quitar} />
                        ) : null}
                    </div>
                    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-end">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-gray-600">
                                Estrellas:
                            </span>
                            <button
                                type="button"
                                onClick={() => handleStarFilterClick(null)}
                                className={`rounded-lg px-2.5 py-1.5 text-sm font-medium transition-all ${
                                    starFilter === null
                                        ? 'bg-blue-100 text-blue-800 shadow-sm ring-1 ring-blue-400'
                                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                                }`}
                            >
                                Todas
                            </button>
                            {[1, 2, 3, 4, 5].map((num) => (
                                <button
                                    key={num}
                                    type="button"
                                    onClick={() => handleStarFilterClick(num)}
                                    className={`flex items-center gap-0.5 rounded-lg p-1.5 transition-all hover:scale-105 ${
                                        starFilter === num
                                            ? 'bg-amber-100 ring-1 ring-amber-400'
                                            : 'hover:bg-amber-50'
                                    }`}
                                    title={`${num} estrella${num > 1 ? 's' : ''}`}
                                >
                                    {Array.from({ length: num }, (_, i) =>
                                        starFilter === num ? (
                                            <FaStar
                                                key={i}
                                                className="h-4 w-4 text-amber-500"
                                            />
                                        ) : (
                                            <FaRegStar
                                                key={i}
                                                className="h-4 w-4 text-gray-400"
                                            />
                                        )
                                    )}
                                </button>
                            ))}
                        </div>
                        <div className="w-full shrink-0 sm:w-[15rem]">
                            <span className="mb-1 block text-xs font-medium text-gray-600">
                                Fecha
                            </span>
                            <DatePicker.DatePickerRange
                                clearable
                                className="w-full"
                                inputFormat="DD/MM/YYYY"
                                placeholder="Desde — hasta"
                                separator=" — "
                                size="sm"
                                value={fechas.rango}
                                onChange={fechas.setRango}
                            />
                        </div>
                        <div className="w-full min-w-[12rem] max-w-sm shrink-0 sm:w-80">
                            <span className="mb-1 block text-xs font-medium text-gray-600">
                                Buscar en la tabla
                            </span>
                            <div className="relative">
                                <input
                                    type="text"
                                    placeholder="Negocio, servicio, usuario, correo, puntuación, comentario, id…"
                                    className="h-10 w-full rounded-lg border border-gray-300 bg-white py-2 pl-10 pr-3 text-sm shadow-sm focus:border-[#151D61] focus:outline-none focus:ring-2 focus:ring-[#151D61]/20"
                                    value={searchTerm}
                                    onChange={handleSearchChange}
                                />
                                <HiOutlineSearch className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-500" />
                            </div>
                        </div>
                        <SelectorVista vista={vista} onCambio={setVista} />
                        <button
                            type="button"
                            style={{ backgroundColor: '#10B981' }}
                            className="h-10 min-w-[120px] shrink-0 whitespace-nowrap rounded-md px-4 text-sm font-medium text-white shadow-md transition duration-200 hover:opacity-90"
                            onClick={handleOpenDialog}
                        >
                            Exportar a Excel
                        </button>
                    </div>
                </div>
                <div className="rounded-3xl border border-[#E3E5EE] bg-white p-3 shadow-sm sm:p-4">
                    {vista === 'tarjetas' ? (
                        filasPagina.length ? (
                            <ul className="flex flex-col gap-3">
                                {filasPagina.map((row) => {
                                    const celda = (id: string) => {
                                        const c = row.getVisibleCells().find((x) => x.column.id === id)
                                        return c ? flexRender(c.column.columnDef.cell, c.getContext()) : null
                                    }
                                    const r = row.original
                                    const comentario = String(r.comentario ?? '').trim()
                                    const fecha = fechaResena(r.fecha_creacion)
                                    return (
                                        <li
                                            key={row.id}
                                            className="flex flex-col gap-2 rounded-2xl border border-[#E3E5EE] bg-white p-3 shadow-sm sm:p-4"
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="min-w-0 flex-1">
                                                    <p className="truncate text-base font-semibold">
                                                        {celda('nombre_taller')}
                                                    </p>
                                                    <p className="truncate text-sm text-[#5B6078]">
                                                        {r.nombre_servicio || 'Sin servicio'}
                                                    </p>
                                                </div>
                                                <div
                                                    className="shrink-0 text-lg [&_svg]:pointer-events-none"
                                                    role="img"
                                                    aria-label={`${r.puntuacion || 0} de 5 estrellas`}
                                                >
                                                    <span aria-hidden="true">{celda('puntuacion')}</span>
                                                </div>
                                            </div>
                                            {comentario ? (
                                                <p className="break-words rounded-xl bg-[#F5F6FA] px-3 py-2 text-sm text-[#1F2344]">
                                                    “{comentario}”
                                                </p>
                                            ) : null}
                                            <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#5B6078]">
                                                <span>
                                                    <strong className="text-[#1F2344]">{r.usuario?.nombre || 'Sin nombre'}</strong>
                                                    {r.usuario?.email ? ` · ${r.usuario.email}` : ''}
                                                </span>
                                                <span>{fecha}</span>
                                            </p>
                                        </li>
                                    )
                                })}
                            </ul>
                        ) : (
                            <div className="px-4 py-16 text-center">
                                <p className="text-base font-semibold text-[#1F2344]">No hay calificaciones aquí</p>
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
                <Dialog isOpen={dialogIsOpen} onClose={handleCloseDialog}>
                <div className="p-4">
                    <h3 className="text-lg font-bold">Exportar a Excel</h3>
                    <p className="mt-1 text-sm text-gray-600">
                        Se exportan las calificaciones que ves en la tabla.
                        Las fechas son opcionales: déjalas vacías para
                        exportarlo todo.
                    </p>
                    <div className="mt-4 space-y-4">
                        <div>
                            <label htmlFor="startDate" className="block text-sm">
                                Desde (opcional):
                            </label>
                            <input
                                id="startDate"
                                type="date"
                                value={startDate}
                                onChange={(e) => setStartDate(e.target.value)}
                                className="w-full border border-gray-300 rounded-md p-2"
                            />
                        </div>
                        <div>
                            <label htmlFor="endDate" className="block text-sm">
                                Hasta (opcional):
                            </label>
                            <input
                                id="endDate"
                                type="date"
                                value={endDate}
                                onChange={(e) => setEndDate(e.target.value)}
                                className="w-full border border-gray-300 rounded-md p-2"
                            />
                        </div>
                    </div>
                    <div className="mt-6 flex justify-end space-x-4">
                        <Button onClick={handleCloseDialog}>Cancelar</Button>
                        <Button onClick={handleExportToExcel} 
                        className="text-white hover:opacity-80"
                        style={{ backgroundColor: '#10B981' }}
                        >
                            Exportar
                        </Button>
                    </div>
                </div>
            </Dialog>
            </div>
        </>
    )
}

export default Puntuacion
