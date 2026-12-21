import { useEffect, useState } from 'react'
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
import { FaCheckCircle, FaTimesCircle } from 'react-icons/fa'
import { z } from 'zod'
import {
    collection,
    getDocs,
    query,
    where,
    doc,
    updateDoc,
    addDoc,
} from 'firebase/firestore'
import { db } from '@/configs/firebaseAssets.config'
import Button from '@/components/ui/Button'
import toast from '@/components/ui/toast'
import Notification from '@/components/ui/Notification'
import { Drawer, Switcher } from '@/components/ui'
import * as Yup from 'yup'
import { Formik, Field, Form, ErrorMessage, FormikHelpers } from 'formik'
import { HiOutlinePencil, HiOutlineSearch } from 'react-icons/hi'
import Tooltip from '@/components/ui/Tooltip'
import { sortPlansByDisplayOrder } from '@/utils/sortPlansByDisplayOrder'
import useEstadoRecordado from '@/utils/hooks/useEstadoRecordado'
import SelectorVista, { type Vista } from '@/components/shared/SelectorVista'
import EncabezadoApp from '@/components/shared/EncabezadoApp'

type Plans = {
    nombre?: string
    descripcion?: string
    cantidad_servicios: number
    monto: string
    status?: string
    vigencia?: string
    uid: string
    id: string
}

function planSearchableText(p: Plans): string {
    const parts: string[] = []
    const push = (...vals: (string | number | undefined | null)[]) => {
        for (const v of vals) {
            if (v === undefined || v === null) continue
            parts.push(String(v))
        }
    }
    push(p.nombre, p.descripcion, p.monto, p.status, p.vigencia, p.uid, p.id)
    if (p.cantidad_servicios !== undefined && p.cantidad_servicios !== null) {
        parts.push(String(p.cantidad_servicios))
    }
    return parts.join(' ').toLowerCase()
}

// IVA de Venezuela (16%). Se aplica sobre el monto del plan.
const IVA_RATE = 0.16

// Clave para emparejar el plan de un negocio con el plan del catalogo
// ("GRATIS", "Plan Oro "...): sin mayusculas, acentos ni espacios sobrantes.
function planKey(nombre?: string): string {
    return (nombre || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase()
}

const Plans = () => {
    const [dataPlans, setDataPlans] = useState<Plans[]>([])
    const [sorting, setSorting] = useState<ColumnSort[]>([])
    const [filtering, setFiltering] = useState<ColumnFiltersState>([])
    const [searchTerm, setSearchTerm] = useState('')
    const [selectedPerson, setSelectedPerson] = useState<Plans | null>(null)
    const [drawerIsOpen, setDrawerIsOpen] = useState(false)
    // null = no se pudo cargar el conteo
    const [subscribersByPlan, setSubscribersByPlan] = useState<Record<
        string,
        number
    > | null>({})

    const getData = async () => {
        const q = query(collection(db, 'Planes'))
        const querySnapshot = await getDocs(q)
        const planes: Plans[] = []

        querySnapshot.forEach((doc) => {
            const plansData = doc.data() as Plans
            planes.push({ ...plansData, uid: doc.id })
        })

        setDataPlans(sortPlansByDisplayOrder(planes))

        // Req. 003: suscriptores por plan. Se cuentan los negocios activos en
        // la plataforma (no eliminados) segun el plan de su suscripcion actual.
        try {
            const talleresSnap = await getDocs(
                query(
                    collection(db, 'Usuarios'),
                    where('typeUser', '==', 'Taller'),
                ),
            )
            const conteo: Record<string, number> = {}
            talleresSnap.forEach((t) => {
                const data = t.data() as {
                    status?: string
                    subscripcion_actual?: { nombre?: string }
                }
                if (data.status === 'Eliminado') return
                const clave = planKey(data.subscripcion_actual?.nombre)
                if (!clave) return
                conteo[clave] = (conteo[clave] || 0) + 1
            })
            setSubscribersByPlan(conteo)
        } catch (error) {
            console.warn('No se pudo contar suscriptores por plan:', error)
            setSubscribersByPlan(null)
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
    const [newPlan, setNewPlan] = useState<Plans | null>({
        nombre: '',
        descripcion: '',
        cantidad_servicios: 0,
        monto: '',
        status: '',
        vigencia: '',
        uid: '', // Asignar valor vacío si no quieres que sea undefined
        id: '', // También puedes asignar un valor vacío si no quieres undefined
    })

    const openDrawer = (person: Plans) => {
        setSelectedPerson(person)
        setDrawerIsOpen(true) // Abre el Drawer
    }

    const validationSchema = Yup.object().shape({
        nombre: Yup.string()
            .required('El nombre es obligatorio')
            .min(3, 'El nombre debe tener al menos 3 caracteres'),
        cantidad_servicios: Yup.number()
            .typeError('Debe ingresar un número en la cantidad de servicios')
            .required('La cantidad de servicios es obligatoria')
            .integer('Debe ser un número entero')
            .positive('Debe ser un número positivo'),
        monto: Yup.number()
            .typeError('Debe ingresar un número en el monto')
            .required('El monto es obligatorio')
            .positive('Debe ser un monto positivo'),
        vigencia: Yup.string()
            .required('La vigencia es obligatoria')
            .matches(/^\d+$/, 'La vigencia debe ser un número válido'),
    })

    const handleCreatePlans = async (values: any) => {
        try {
            // Creación del usuario en la base de datos
            const userRef = collection(db, 'Planes')
            const docRef = await addDoc(userRef, {
                nombre: values.nombre,
                // Req. 003: nombre y descripcion cumplian la misma funcion; solo
                // se pide el nombre y la descripcion lo replica.
                descripcion: values.nombre,
                cantidad_servicios: values.cantidad_servicios,
                monto: values.monto,
                status: 'Activo',
                vigencia: values.vigencia, // Ahora siempre tiene valor
                uid: '', // Inicialmente vacío, se actualizará después
            })

            // Actualización del uid
            await updateDoc(docRef, {
                uid: docRef.id,
            })

            toast.push(
                <Notification title="Éxito">
                    Plan creado con éxito.
                </Notification>,
            )

            setDrawerCreateIsOpen(false) // Cerrar el Drawer
            getData() // Refrescar la lista de usuarios
        } catch (error) {
            if (error instanceof z.ZodError) {
                const errorMessages = error.errors
                    .map((err) => err.message)
                    .join(', ')
                toast.push(
                    <Notification title="Error">{errorMessages}</Notification>,
                )
            } else {
                console.error('Error creando plan:', error)
                toast.push(
                    <Notification title="Error">
                        Hubo un error al crear el plan.
                    </Notification>,
                )
            }
        }
    }

    const handleSearchChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        setSearchTerm(event.target.value)
    }
    const handleSaveChanges = async () => {
        if (selectedPerson) {
            const cantidad = Number(selectedPerson.cantidad_servicios)
            if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 999) {
                toast.push(
                    <Notification title="Revisa la cantidad">
                        La cantidad de servicios debe ser un número entero
                        entre 1 y 999.
                    </Notification>,
                )
                return
            }
            try {
                const userDoc = doc(db, 'Planes', selectedPerson.uid)
                // Requerimiento 002 punto 3: el monto no se modifica desde el panel.
                // Se omite a proposito para que conserve el valor de Firestore.
                await updateDoc(userDoc, {
                    nombre: selectedPerson.nombre,
                    descripcion: selectedPerson.descripcion,
                    cantidad_servicios: cantidad,
                    status: selectedPerson.status,
                    vigencia: selectedPerson.vigencia,
                })
                // Mensaje de éxito
                toast.push(
                    <Notification title="Éxito">
                        Plan actualizado con éxito.
                    </Notification>,
                )
                setDrawerIsOpen(false)
                getData() // Refrescar datos después de guardar
            } catch (error) {
                console.error('Error actualizando el plan:', error)
                // Mensaje de error
                toast.push(
                    <Notification title="Error">
                        Hubo un error al actualizar el plan.
                    </Notification>,
                )
            }
        }
    }

    // Obtener iniciales de los nombres
    const getInitials = (nombre: string | undefined): string => {
        if (!nombre) return ''
        const words = nombre.split(' ').filter(Boolean) // Filtrar elementos vacíos
        return words
            .map((word) => {
                if (typeof word === 'string' && word.length > 0) {
                    return word[0].toUpperCase()
                }
                return '' // Retorna una cadena vacía si la palabra no es válida
            })
            .join('')
    }

    const columns: ColumnDef<Plans>[] = [
        {
            header: 'Nombre',
            accessorKey: 'nombre',
            cell: ({ getValue }) => getValue(),
            filterFn: 'includesString',
            footer: (props) => props.column.id,
        },
        {
            header: 'Cantidad de Servicios',
            accessorKey: 'cantidad_servicios',
            filterFn: 'includesString',
        },
        {
            header: 'Suscriptores',
            id: 'suscriptores',
            cell: ({ row }) =>
                subscribersByPlan === null
                    ? '—'
                    : subscribersByPlan[planKey(row.original.nombre)] || 0,
        },

        {
            header: 'Monto',
            accessorKey: 'monto',
            filterFn: 'includesString',
            cell: ({ row }) => {
                const monto = parseFloat(row.original.monto) // Asegúrate de que sea un número
                return `$${monto.toFixed(2)}`
            },
        },
        // Req. 003: precios + IVA. El monto guardado es el precio sin IVA.
        {
            header: `IVA (${Math.round(IVA_RATE * 100)}%)`,
            id: 'iva',
            cell: ({ row }) => {
                const monto = parseFloat(row.original.monto) || 0
                return monto > 0 ? `$${(monto * IVA_RATE).toFixed(2)}` : '—'
            },
        },
        {
            header: 'Total con IVA',
            id: 'totalConIva',
            cell: ({ row }) => {
                const monto = parseFloat(row.original.monto) || 0
                return monto > 0
                    ? `$${(monto * (1 + IVA_RATE)).toFixed(2)}`
                    : 'Gratis'
            },
        },
        {
            header: 'Vigencia',
            accessorKey: 'vigencia',
            filterFn: 'includesString',
        },
        {
            header: 'Estado',
            accessorKey: 'status',
            cell: ({ row }) => {
                const status = row.getValue('status') as string // Aserción de tipo
                let icon
                let color

                switch (status) {
                    case 'Activo':
                        icon = <FaCheckCircle className="text-green-500 mr-1" />
                        color = 'text-green-500' // Color para el texto
                        break
                    case 'Inactivo':
                        icon = <FaTimesCircle className="text-red-500 mr-1" />
                        color = 'text-red-500' // Color para el texto
                        break
                }

                return (
                    <div className={`flex items-center ${color}`}>
                        {icon}
                        <span>{status}</span>
                    </div>
                )
            },
        },
        {
            id: 'acciones_col',
            header: ' ',
            cell: ({ row }) => {
                const person = row.original
                return (
                    <div className="gap-2">
                        <Tooltip title="Editar">
                            <button
                                type="button"
                                aria-label={`Editar el plan ${person.nombre || ''}`.trim()}
                                className="rounded p-1 text-blue-900 hover:bg-blue-50"
                                onClick={() => openDrawer(person)}
                            >
                                <HiOutlinePencil className="h-5 w-5" />
                            </button>
                        </Tooltip>
                    </div>
                )
            },
        },
    ]

    const { Tr, Th, Td, THead, TBody, Sorter } = Table

    const handleDrawerClose = () => {
        setDrawerIsOpen(false)
        setDrawerCreateIsOpen(false)
        setSelectedPerson(null) // Limpiar la selección
        setNewPlan({
            nombre: '',
            descripcion: '',
            cantidad_servicios: 0,
            monto: '',
            vigencia: '',
            id: '',
            uid: '',
        }) // Limpiar inputs
    }

    const table = useReactTable({
        data: dataPlans,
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
            return planSearchableText(row.original).includes(term)
        },
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
    })

    const [currentPage, setCurrentPage] = useEstadoRecordado('Plans/Plans:pagina', 1)
    const [rowsPerPage, setRowsPerPage] = useEstadoRecordado('Plans/Plans:filas', 10)
    // Vista tipo app (tarjetas) por defecto; la tabla sigue disponible.
    const [vista, setVista] = useEstadoRecordado<Vista>('Plans/Plans:vista', 'tarjetas')

    const [showPassword, setShowPassword] = useState(false)
    // Suponiendo que tienes un array de datos
    const data = table.getRowModel().rows // O la fuente de datos que estés utilizando
    const totalRows = data.length

    const onPaginationChange = (page: number) => {
        setCurrentPage(page)
    }

    const onRowsPerPageChange = (newRowsPerPage: number) => {
        setRowsPerPage(newRowsPerPage)
        setCurrentPage(1)
    }

    // Calcular el índice de inicio y fin para la paginación
    const startIndex = (currentPage - 1) * rowsPerPage
    const endIndex = startIndex + rowsPerPage

    return (
        <>
            <EncabezadoApp titulo="Planes" subtitulo="Planes que pueden contratar los talleres" onActualizar={handleRefresh} />
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                </div>
                <div className="flex flex-wrap items-end justify-end gap-3">
                    <div className="w-full min-w-[12rem] max-w-sm shrink-0 sm:w-80">
                        <span className="mb-1 block text-xs font-medium text-gray-600">
                            Buscar en la tabla
                        </span>
                        <div className="relative">
                            <input
                                type="text"
                                placeholder="Nombre, descripción, servicios, monto, vigencia, estado, id…"
                                className="h-10 w-full rounded-lg border border-gray-300 bg-white py-2 pl-10 pr-3 text-sm shadow-sm focus:border-[#151D61] focus:outline-none focus:ring-2 focus:ring-[#151D61]/20"
                                value={searchTerm}
                                onChange={handleSearchChange}
                            />
                            <HiOutlineSearch className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-500" />
                        </div>
                    </div>
                    <SelectorVista vista={vista} onCambio={setVista} />
                    <Button
                        className="h-10 w-40 shrink-0 text-sm text-white hover:opacity-80"
                        style={{ backgroundColor: '#151D61' }}
                        onClick={() => setDrawerCreateIsOpen(true)}
                    >
                        Crear Plan
                    </Button>
                </div>
            </div>
            <div className="rounded-3xl border border-[#E3E5EE] bg-white p-3 shadow-sm sm:p-4">
                {vista === 'tarjetas' ? (
                    data.length ? (
                        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                            {data.slice(startIndex, endIndex).map((row) => {
                                const celda = (id: string) => {
                                    const c = row.getVisibleCells().find((x) => x.column.id === id)
                                    return c ? flexRender(c.column.columnDef.cell, c.getContext()) : null
                                }
                                const plan = row.original
                                const monto = parseFloat(String(plan.monto)) || 0
                                const activo = String(plan.status ?? '').trim() === 'Activo'
                                // Desde el Req. 003 la descripción repite el nombre: solo se
                                // muestra si dice algo distinto.
                                const descripcionBruta = String(plan.descripcion ?? '').trim()
                                const descripcion =
                                    descripcionBruta.toLowerCase() !== String(plan.nombre ?? '').trim().toLowerCase()
                                        ? descripcionBruta
                                        : ''
                                return (
                                    <li
                                        key={row.id}
                                        className={`flex flex-col rounded-2xl border bg-white p-5 shadow-sm ${
                                            activo ? 'border-[#E3E5EE]' : 'border-dashed border-[#C5C8DA] opacity-80'
                                        }`}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="truncate text-lg font-extrabold uppercase tracking-wide text-[#151D61]">
                                                    {plan.nombre || 'Sin nombre'}
                                                </p>
                                                <div className="mt-1 text-sm">{celda('status')}</div>
                                            </div>
                                            <div className="shrink-0">{celda('acciones_col')}</div>
                                        </div>
                                        <div className="mt-4">
                                            <div className="text-3xl font-extrabold text-[#1F2344]">
                                                {celda('totalConIva')}
                                            </div>
                                            {monto > 0 ? (
                                                <div className="mt-0.5 text-xs text-[#5B6078]">
                                                    {celda('monto')} + IVA {celda('iva')}
                                                </div>
                                            ) : null}
                                        </div>
                                        {descripcion ? (
                                            <p className="mt-3 line-clamp-3 text-sm text-[#5B6078]">{descripcion}</p>
                                        ) : null}
                                        <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-[#E3E5EE] pt-4 text-center">
                                            <div>
                                                <dt className="text-xs text-[#5B6078]">Vigencia</dt>
                                                <dd className="text-base font-bold text-[#1F2344]">
                                                    {plan.vigencia ? `${plan.vigencia} días` : '—'}
                                                </dd>
                                            </div>
                                            <div>
                                                <dt className="text-xs text-[#5B6078]">Servicios</dt>
                                                <dd className="text-base font-bold text-[#1F2344]">
                                                    {plan.cantidad_servicios ?? '—'}
                                                </dd>
                                            </div>
                                            <div>
                                                <dt className="text-xs text-[#5B6078]">Suscriptores</dt>
                                                <dd className="text-base font-bold text-[#1F2344]">
                                                    {celda('suscriptores')}
                                                </dd>
                                            </div>
                                        </dl>
                                    </li>
                                )
                            })}
                        </ul>
                    ) : (
                        <div className="px-4 py-16 text-center">
                            <p className="text-base font-semibold text-[#1F2344]">No hay planes aquí</p>
                            <p className="mt-1 text-sm text-[#5B6078]">Prueba con otra búsqueda o crea un plan.</p>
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
                                                        header.column.columnDef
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
            <Drawer
                isOpen={drawerIsOpen}
                onClose={handleDrawerClose}
                className="rounded-md shadow" // Añadir estilo al Drawer
            >
                <div className="grid grid-cols-2">
                    <h2 className="flex mb-4 text-xl font-bold">Editar Plan</h2>
                    <div className="flex items-center">
                        <Switcher
                            defaultChecked={selectedPerson?.status === 'Activo'} // Determina si el Switcher debe estar activado o no
                            onChange={(e) =>
                                setSelectedPerson((prev: any) => ({
                                    ...(prev ?? {
                                        descripcion: '',
                                        nombre: '',
                                        cantidad_servicios: 0,
                                        monto: '',
                                        uid: '',
                                        vigencia: '',
                                        id: '',
                                        status: '',
                                    }),
                                    status: e ? 'Activo' : 'Inactivo', // Cambia el estado según la posición del Switcher
                                }))
                            }
                            color={
                                selectedPerson?.status === 'Activo'
                                    ? 'green-500'
                                    : 'red-500'
                            } // Cambia el color según el estado
                        />
                        <span className="ml-2 text-gray-700">
                            {selectedPerson?.status}
                        </span>{' '}
                        {/* Muestra el estado actual */}
                    </div>
                </div>

                <div className="flex flex-col space-y-6">
                    {' '}
                    {/* Aumentar el espacio entre campos */}
                    {/* Campo para Nombre */}
                    <label className="flex flex-col">
                        <span className="font-semibold text-gray-700">
                            Nombre:
                        </span>
                        <input
                            type="text"
                            value={selectedPerson?.nombre || ''}
                            readOnly // Aquí se agrega el atributo readOnly
                            className="mt-1 p-3 border border-gray-300 rounded-lg bg-gray-100 cursor-not-allowed" // Se añade cursor-not-allowed para indicar que no se puede editar
                        />
                    </label>
                    {/* Campo para Cantidad de Servicios */}
                    <label className="flex flex-col">
                        <span className="font-semibold text-gray-700">
                            Cantidad de Servicios:
                        </span>
                        {/* Req. 003: la cantidad de servicios por plan se modifica desde el panel. */}
                        <input
                            type="number"
                            min={1}
                            step={1}
                            inputMode="numeric"
                            value={selectedPerson?.cantidad_servicios ?? ''}
                            onChange={(e) => {
                                const soloDigitos = e.target.value.replace(/\D/g, '')
                                setSelectedPerson((prev: any) =>
                                    prev
                                        ? {
                                              ...prev,
                                              cantidad_servicios:
                                                  soloDigitos === ''
                                                      ? ''
                                                      : parseInt(soloDigitos, 10),
                                          }
                                        : prev,
                                )
                            }}
                            className="mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                    </label>
                    {/* Campo para Monto */}
                    <label className="flex flex-col">
                        <span className="font-semibold text-gray-700">
                            Monto:
                        </span>
                        <input
                            type="text"
                            value={selectedPerson?.monto || ''}
                            readOnly
                            className="mt-1 p-3 border border-gray-300 rounded-lg bg-gray-100 cursor-not-allowed" // Se añade cursor-not-allowed para indicar que no se puede editar
                        />
                    </label>
                    <label className="flex flex-col">
                        <span className="font-semibold text-gray-700">
                            Vigencia:
                        </span>
                        <input
                            type="text"
                            value={selectedPerson?.vigencia || ''}
                            readOnly
                            className="mt-1 p-3 border border-gray-300 rounded-lg bg-gray-100 cursor-not-allowed" // Se añade cursor-not-allowed para indicar que no se puede editar
                        />
                    </label>
                </div>

                <div className="text-center mt-6 ">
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
                <h2 className="mb-4 text-xl font-bold">Crear Plan</h2>
                <Formik
                    initialValues={{
                        nombre: '',
                        descripcion: '',
                        cantidad_servicios: '',
                        monto: '',
                        vigencia: '',
                    }}
                    validationSchema={validationSchema}
                    onSubmit={(values, { setSubmitting }) => {
                        handleCreatePlans(values)
                        setSubmitting(false)
                    }}
                >
                    {({ isSubmitting, values }) => (
                        <Form className="flex flex-col space-y-6">
                            <div className="flex flex-col">
                                <label className="font-semibold text-gray-700">
                                    Nombre:
                                </label>
                                <Field
                                    type="text"
                                    name="nombre"
                                    className="mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-200"
                                />
                                <ErrorMessage
                                    name="nombre"
                                    component="div"
                                    className="text-red-600 text-sm mt-1"
                                />
                            </div>

                            <div className="flex flex-col">
                                <label className="font-semibold text-gray-700">
                                    Cantidad de Servicios:
                                </label>
                                <Field
                                    type="text"
                                    name="cantidad_servicios"
                                    className="mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-200"
                                />
                                <ErrorMessage
                                    name="cantidad_servicios"
                                    component="div"
                                    className="text-red-600 text-sm mt-1"
                                />
                            </div>

                            <div className="flex flex-col">
                                <label className="font-semibold text-gray-700">
                                    Monto:
                                </label>
                                <Field
                                    type="text"
                                    name="monto"
                                    className="mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-200"
                                />
                                <ErrorMessage
                                    name="monto"
                                    component="div"
                                    className="text-red-600 text-sm mt-1"
                                />
                            </div>

                            <div className="flex flex-col">
                                <label className="font-semibold text-gray-700">
                                    Vigencia:
                                </label>
                                <Field
                                    type="text"
                                    name="vigencia"
                                    className="mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-200"
                                />
                                <ErrorMessage
                                    name="vigencia"
                                    component="div"
                                    className="text-red-600 text-sm mt-1"
                                />
                            </div>

                            <div className="text-right mt-6">
                                <Button
                                    variant="default"
                                    onClick={() => setDrawerCreateIsOpen(false)}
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
                                    {isSubmitting ? 'Guardando...' : 'Guardar'}
                                </Button>
                            </div>
                        </Form>
                    )}
                </Formik>
            </Drawer>
        </>
    )
}

export default Plans
