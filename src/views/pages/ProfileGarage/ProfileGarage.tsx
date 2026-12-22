import { diasHasta, fechaCorta } from '@/utils/fechas'
import { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { estaPorAprobar } from '@/utils/pagos'
import { APP_PREFIX_PATH } from '@/constants/route.constant'
import { RUTA_SECCION, PARAM_FILTRO_NEGOCIO } from '@/views/secciones/rutas'
import Switcher from '@/components/ui/Switcher'
import { ChangeEvent } from 'react'
import {
    doc,
    getDocs,
    getDoc,
    updateDoc,
    deleteDoc,
    collection,
    where,
    DocumentData,
    query,
    addDoc,
    Timestamp,
    setDoc,
    runTransaction,
    serverTimestamp,
} from 'firebase/firestore'
import Container from '@/components/shared/Container'
import Card from '@/components/ui/Card'
import Avatar from '@/components/ui/Avatar'
import Button from '@/components/ui/Button'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import {
    FaCamera,
    FaFacebookF,
    FaInstagram,
    FaArrowLeft,
    FaTiktok,
    FaWhatsapp,
    FaFileUpload,
    FaFilePdf,
    FaImage,
    FaTimes,
    FaRegEye,
    FaSearchPlus,
    FaSearchMinus,
    FaExpand,
    FaRedo,
    FaUndo,
    FaArrowsAltH,
    FaArrowsAltV,
    FaChevronLeft,
    FaChevronRight,
} from 'react-icons/fa'
import { HiPencilAlt } from 'react-icons/hi'
import { app, db, storage, auth } from '@/configs/firebaseAssets.config'
import { onAuthStateChanged } from 'firebase/auth'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import Tag from '@/components/ui/Tag'
import { HiFire } from 'react-icons/hi'
import Table from '@/components/ui/Table'
import { Dialog, Notification, Pagination, toast } from '@/components/ui'
import { FaEdit, FaStar, FaStarHalfAlt, FaTrash } from 'react-icons/fa'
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
import { HiOutlineCash, HiOutlineCreditCard } from 'react-icons/hi'
import { RiBankLine } from 'react-icons/ri'
import { MdOutlinePhoneAndroid } from 'react-icons/md'
import Checkbox from '@/components/ui/Checkbox'
import { SiZelle } from 'react-icons/si'
import PaymentDrawer from './Components/PaymentForm'
import { useAppSelector } from '@/store'
import { ADMIN, SUPPORT } from '@/constants/roles.constant'
import {
    deleteObject,
    getDownloadURL,
    getStorage,
    ref,
    uploadBytes,
} from 'firebase/storage'
import { getFunctions, httpsCallable } from 'firebase/functions'
import MapsEdit from './Components/MapsEdit'
import EditServiceDrawer from './Components/EditServiceDrawer'
import CreateServiceDrawer from './Components/CreateServiceDrawer'
import ProfileGarageTabs, {
    type ClienteHistorico,
} from './Components/ProfileGarageTabs'
import axios from 'axios'
import { sortPlansByDisplayOrder } from '@/utils/sortPlansByDisplayOrder'
import {
    isFreePlanAmount,
    maybeActivateServicesOnSubscription,
    activateOnWorkshopApproval,
} from '@/utils/subscriptionServiceActivation'
import {
    formatPrefixedDocumentId,
    getPrefixedDocumentNumber,
    getPrefixedDocumentPrefix,
} from '@/utils/prefixedDocumentId'
import { posicionEnCola } from '@/utils/colaNegocios'
import {
    DIAS_CORTESIA,
    MOTIVO_CORTESIA_MAX,
    darPlanCortesia,
    errorCortesia,
    finCortesia,
    HayPagoPendienteError,
    PlanCambiadoError,
    type PlanParaCortesia,
} from '@/utils/planCortesia'
import { whatsappUrl } from '@/utils/whatsapp'

type Service = {
    nombre_servicio: string
    descripcion: string
    precio: string
    taller: string
    puntuacion: string
    uid_servicio: string
    estatus: boolean
    uid_taller: string
    uid_categoria: string
    nombre_categoria: string
    subcategoria: any[]
    garantia: string
    typeService: string
    service_image: string[]
    views_count: number
    reviews_count: number
    rating_average: number
    latest_comments: string[]
    latest_reviews: {
        comentario: string
        puntuacion: number
        fecha_texto: string
        usuario_nombre: string
    }[]
}

type Planes = {
    uid: string
    nombre: string
    descripcion: string
    monto: number
    status: string
    vigencia: string
    cantidad_servicios: number
}

type SubscriptionHistory = {
    uid: string
    nombre: string
    monto: number
    vigencia: string
    status: string
    cantidad_servicios: number
    fecha_fin: Timestamp
    fecha_inicio: Timestamp
    taller_uid: string
    fechaCreacion: Timestamp
}

function firestoreTimestampMs(value: unknown): number {
    if (value == null) return 0
    if (value instanceof Timestamp) return value.toMillis()
    if (
        typeof value === 'object' &&
        value !== null &&
        'seconds' in value &&
        typeof (value as { seconds: unknown }).seconds === 'number'
    ) {
        return (value as { seconds: number }).seconds * 1000
    }
    return 0
}

/** Fecha más reciente del registro (creación, inicio o fin) para ordenar el historial. */
function subscriptionDocRecencyMs(data: DocumentData): number {
    return Math.max(
        firestoreTimestampMs(data.fechaCreacion),
        firestoreTimestampMs(data.fecha_creacion),
        firestoreTimestampMs(data.fecha_inicio),
        firestoreTimestampMs(data.fecha_fin),
    )
}

function coerceFirestoreTimestamp(value: unknown): Timestamp {
    if (value instanceof Timestamp) return value
    if (
        value &&
        typeof value === 'object' &&
        'seconds' in value &&
        typeof (value as { seconds: unknown }).seconds === 'number'
    ) {
        const s = (value as { seconds: number }).seconds
        const ns = (value as { nanoseconds?: number }).nanoseconds ?? 0
        return new Timestamp(s, ns)
    }
    return Timestamp.fromMillis(0)
}

type HistoricoRecord = ClienteHistorico

// Rediseño del panel (fase 2): la ficha también se abre dentro del panel
// lateral de Negocios. Ahí recibe el negocio por props y «Volver»,
// «Anterior» y «Siguiente» actúan sobre el panel en vez de cambiar de página.
type ProfileGarageProps = {
    idNegocio?: string
    enPanel?: boolean
    onCerrar?: () => void
    onIrANegocio?: (id: string) => void
}

const ProfileGarage = ({ idNegocio, enPanel = false, onCerrar, onIrANegocio }: ProfileGarageProps = {}) => {
    const cloudFunctions = getFunctions(app, 'us-central1')
    const sendWorkshopDecisionEmailCallable = httpsCallable(
        cloudFunctions,
        'sendWorkshopDecisionEmail',
    )

    const [data, setData] = useState<DocumentData | null>(null)
    const [isSuscrito, setIsSuscrito] = useState(false)
    const [selectedPlan, setSelectedPlan] = useState<Planes | null>(null)
    const [services, setServices] = useState<Service[]>([])

    const [planes, setPlanes] = useState<Planes[]>([])
    const [loading, setLoading] = useState(true)
    const [dialogOpen, setDialogOpen] = useState(false)
    const [dialogOpensub, setDialogOpensub] = useState(false)
    const [editModalOpen, setEditModalOpen] = useState(false)
    const [reviewDecisionModalOpen, setReviewDecisionModalOpen] = useState(false)
    const [reviewAction, setReviewAction] = useState<'Aprobado' | 'Rechazado' | ''>('')
    const [reviewReason, setReviewReason] = useState('')
    const [isSubmittingReview, setIsSubmittingReview] = useState(false)
    // Tras aprobar o rechazar, si hay otro negocio en la cola, el modal ofrece
    // «Ir al siguiente» en lugar de cerrarse.
    const [revisionTerminada, setRevisionTerminada] = useState<
        'Aprobado' | 'Rechazado' | null
    >(null)
    const [dataOrigin, setdataOrigin] = useState<DocumentData | null>(null)
    const [diasRestantes, setDiasRestantes] = useState<number | null>(null)
    const [subscription, setSubscription] = useState({
        fecha_fin: Timestamp,
        fecha_inicio: Timestamp,
        nombre: '',
        cantidad_servicios: 0,
        monto: 0,
        status: '',
        vigencia: '',
        uid: '',
        fechaCreacion: Timestamp.fromDate(new Date()),
    })
    const [subscripcionestable, setSubscriptionHistory] = useState<
        SubscriptionHistory[]
    >([])
    const [historicoClientes, setHistoricoClientes] = useState<HistoricoRecord[]>(
        [],
    )
    const [formData, setFormData] = useState<{
        image_perfil: string
        nombre: string
        email: string
        phone: string
        rif: string
        status: string
        Direccion: string
        ubicacion: { lat: number; lng: number }
        LinkFacebook: string
        LinkTiktok: string
        LinkInstagram: string
        estado: string
        whatsapp: string
        newLogoFile?: File | null
        rifIdFiscal?: string
        permisoOperacion?: string
        logotipoNegocio?: string
        fotoFrenteTaller?: string
        fotoInternaTaller?: string
        rifIdFiscal_file?: File | null
        permisoOperacion_file?: File | null
        logotipoNegocio_file?: File | null
        fotoFrenteTaller_file?: File | null
        fotoInternaTaller_file?: File | null
    }>({
        image_perfil: '',
        nombre: '',
        email: '',
        phone: '',
        rif: '',
        status: '',
        Direccion: '',
        ubicacion: { lat: 0, lng: 0 },
        LinkFacebook: '',
        LinkTiktok: '',
        LinkInstagram: '',
        estado: '',
        whatsapp: '',
        newLogoFile: null,
        rifIdFiscal: '',
        permisoOperacion: '',
        logotipoNegocio: '',
        fotoFrenteTaller: '',
        fotoInternaTaller: '',
        rifIdFiscal_file: null,
        permisoOperacion_file: null,
        logotipoNegocio_file: null,
        fotoFrenteTaller_file: null,
        fotoInternaTaller_file: null,
    })

    const [selectedPlace, setSelectedPlace] = useState<{
        lat: number
        lng: number
    } | null>(null)

    const [paymentMethodsState, setPaymentMethodsState] = useState<
        Record<string, boolean>
    >({
        pagoMovil: false,
        transferencia: false,
        puntoVenta: false,
        zinli: false,
        efectivo: false,
        zelle: false,
        tarjetaCreditoN: false,
        tarjetaCreditoI: false,
    })

    const path =
        idNegocio ||
        location.pathname.substring(location.pathname.lastIndexOf('/') + 1)
    const navigate = useNavigate()
    const ubicacion = useLocation()
    const userAuthority = useAppSelector((state) => state.auth.user.authority)
    const userNameSesion = useAppSelector((state) => state.auth.user.userName)
    const isSupportRole = userAuthority?.includes(SUPPORT)
    const isAdminRole = userAuthority?.includes(ADMIN)

    const canGoBack =
        userAuthority?.includes('Admin') || userAuthority?.includes('Certificador')
    const canReviewWorkshop =
        userAuthority?.includes('Admin') || userAuthority?.includes('Certificador')

    // Cola que deja la lista de Negocios al abrir un perfil.
    // Solo vale si se llegó desde esa lista (no desde el mapa, un enlace, etc.).
    const vieneDeLaLista = Boolean(
        (ubicacion.state as { desdeCola?: boolean } | null)?.desdeCola,
    )
    const cola = useMemo(
        () => (vieneDeLaLista || enPanel ? posicionEnCola(path) : null),
        [path, vieneDeLaLista, enPanel],
    )
    const irANegocio = (id: string | null) => {
        if (!id) return
        if (enPanel && onIrANegocio) {
            onIrANegocio(id)
            return
        }
        // Conserva la pestaña (?tab=...) para revisar varios seguidos.
        navigate(`/profilegarage/${id}${window.location.search}`, {
            state: { desdeCola: true },
        })
    }

    const normalizeStatusValue = (value?: string) =>
        String(value || '')
            .normalize('NFD')
            .replace(/[̀-ͯ]/g, '')
            .toLowerCase()
            .trim()

    const isPendingApprovalStatus =
        normalizeStatusValue(data?.status) === 'en espera por aprobacion'
    const isApprovedStatus = normalizeStatusValue(data?.status) === 'aprobado'
    const isDeletedStatus = normalizeStatusValue(data?.status) === 'eliminado'

    const hasUsedFreePlan = useMemo(() => {
        const hadFreeInHistory = subscripcionestable.some((subscription) =>
            isFreePlanAmount(subscription.monto),
        )
        const hasCurrentFreePlan = isFreePlanAmount(
            (data?.subscripcion_actual as { monto?: unknown } | undefined)?.monto,
        )
        return hadFreeInHistory || hasCurrentFreePlan
    }, [subscripcionestable, data?.subscripcion_actual])

    const availablePlans = useMemo(() => {
        if (isAdminRole) return planes
        return planes.filter((plan) => !isFreePlanAmount(plan.monto))
    }, [planes, isAdminRole])

    const getData = async () => {
        setLoading(true)
        try {
            // Obtener datos del usuario desde la colección 'Usuarios'
            const docRef = doc(db, 'Usuarios', path) // `path` es el ID del usuario o taller
            const resp = await getDoc(docRef)
            const dataFinal = resp.data() || null

            setdataOrigin(dataFinal)

            const paymentMethodsData = dataFinal?.metodos_pago || {}
            setPaymentMethodsState((prevState) => ({
                ...prevState,
                ...paymentMethodsData,
            }))

            // Obtener información de la suscripción actual
            let subscripcionActual = dataFinal?.subscripcion_actual || null

            setIsSuscrito(!!subscripcionActual)

            const subscripcionesQuery = query(
                collection(db, 'Subscripciones'),
                where('taller_uid', '==', path),
            )

            const subscripcionesSnapshot = await getDocs(subscripcionesQuery)
            const sortedSubscriptionDocs = subscripcionesSnapshot.docs
                .slice()
                .sort((docA, docB) => {
                    const mb = subscriptionDocRecencyMs(docB.data())
                    const ma = subscriptionDocRecencyMs(docA.data())
                    if (mb !== ma) return mb - ma
                    return docB.id.localeCompare(docA.id)
                })

            const subscripciones = sortedSubscriptionDocs.map((doc) => {
                const data = doc.data()
                const fechaCreacion = coerceFirestoreTimestamp(
                    data.fechaCreacion ?? data.fecha_creacion,
                )

                return {
                    uid: doc.id,
                    nombre: data.nombre || '',
                    monto: data.monto || '0',
                    vigencia: data.vigencia || '',
                    status: data.status || '',
                    cantidad_servicios: data.cantidad_servicios || 0,
                    fecha_fin: data.fecha_fin || 'no hay fecha',
                    fecha_inicio: data.fecha_inicio || 'no hay fecha',
                    taller_uid: data.taller_uid || '', // UID del taller
                    fechaCreacion,
                }
            })

            // Req. 003: el perfil muestra fecha y metodo de pago de la suscripcion
            // actual. El comprobante vive en el documento de 'Subscripciones'.
            if (subscripcionActual) {
                const docActual =
                    sortedSubscriptionDocs.find(
                        (d) => d.id === subscripcionActual.uid,
                    ) ?? sortedSubscriptionDocs[0]
                const comprobante =
                    subscripcionActual.comprobante_pago ??
                    docActual?.data()?.comprobante_pago
                if (comprobante) {
                    subscripcionActual = {
                        ...subscripcionActual,
                        comprobante_pago: comprobante,
                    }
                }
                // El motivo de una cortesía solo está en Subscripciones.
                const docCortesia = sortedSubscriptionDocs.find(
                    (d) => d.id === subscripcionActual.uid,
                )?.data()?.cortesia
                if (subscripcionActual.es_cortesia === true && docCortesia) {
                    subscripcionActual = { ...subscripcionActual, cortesia: docCortesia }
                }
            }

            // Obtener detalles de cada servicio basado en los IDs
            const servicesQuery = query(
                collection(db, 'Servicios'),
                where('uid_taller', '==', path),
            )

            // Obtener los servicios que coinciden con el `uid_taller`
            const querySnapshot = await getDocs(servicesQuery)

            const serviceContactsSnap = await getDocs(
                query(collection(db, 'serviceContact'), where('uid_taller', '==', path)),
            )
            const serviceViewsMap = new Map<string, number>()
            serviceContactsSnap.forEach((docSnap) => {
                const raw = docSnap.data() as { uid_servicio?: string }
                const serviceId = raw.uid_servicio || ''
                if (!serviceId) return
                serviceViewsMap.set(serviceId, (serviceViewsMap.get(serviceId) || 0) + 1)
            })

            // Procesar los resultados y devolver un array con los servicios
            const services = await Promise.all(
                querySnapshot.docs.map(async (doc) => {
                    const serviceData = doc.data()
                    const calificacionesSnap = await getDocs(
                        collection(db, 'Servicios', doc.id, 'calificaciones'),
                    )
                    const calificaciones = calificacionesSnap.docs.map((calDoc) => {
                        const calData = calDoc.data() as {
                            comentario?: string
                            puntuacion?: number
                            fecha_creacion?: Timestamp | Date
                            usuario?: {
                                nombre?: string
                            }
                        }
                        const fechaCreacion =
                            calData.fecha_creacion instanceof Timestamp
                                ? calData.fecha_creacion.toDate()
                                : calData.fecha_creacion instanceof Date
                                  ? calData.fecha_creacion
                                  : null
                        return {
                            comentario: (calData.comentario || '').trim(),
                            puntuacion: Number(calData.puntuacion || 0),
                            fechaMs: fechaCreacion?.getTime() || 0,
                            fechaTexto: fechaCreacion
                                ? fechaCreacion.toLocaleString('es-VE')
                                : 'Sin fecha',
                            usuarioNombre:
                                (calData.usuario?.nombre || '').trim() || 'Usuario sin nombre',
                        }
                    })
                    const reviewsCount = calificaciones.length
                    const ratingAverage =
                        reviewsCount > 0
                            ? calificaciones.reduce(
                                  (acc, current) => acc + current.puntuacion,
                                  0,
                              ) / reviewsCount
                            : 0
                    const latestComments = calificaciones
                        .slice()
                        .sort((a, b) => b.fechaMs - a.fechaMs)
                        .map((item) => item.comentario)
                        .filter(Boolean)
                        .slice(0, 2)
                    const latestReviews = calificaciones
                        .slice()
                        .sort((a, b) => b.fechaMs - a.fechaMs)
                        .map((item) => ({
                            comentario: item.comentario || 'Sin comentario',
                            puntuacion: item.puntuacion,
                            fecha_texto: item.fechaTexto,
                            usuario_nombre: item.usuarioNombre,
                        }))

                    return {
                        uid_servicio: doc.id,
                        nombre_servicio: serviceData?.nombre_servicio || '',
                        descripcion: serviceData?.descripcion || '',
                        precio: serviceData?.precio || '0',
                        estatus: serviceData?.estatus,
                        taller: serviceData?.taller || '',
                        puntuacion: serviceData?.puntuacion || '0',
                        uid_taller: serviceData?.uid_taller || '',
                        uid_categoria: serviceData?.uid_categoria || '',
                        nombre_categoria: serviceData?.nombre_categoria || '',
                        subcategoria: serviceData?.subcategoria || [],
                        garantia: serviceData?.garantia || '',
                        typeService: serviceData?.typeService || 'local',
                        service_image:
                            serviceData?.service_image ||
                            serviceData?.imagenes ||
                            [],
                        views_count: serviceViewsMap.get(doc.id) || 0,
                        reviews_count: reviewsCount,
                        rating_average: ratingAverage,
                        latest_comments: latestComments,
                        latest_reviews: latestReviews,
                    }
                }),
            )

            const toText = (value: unknown) => {
                if (value === null || value === undefined) return ''
                return String(value).trim()
            }
            const formatDateValue = (value: unknown) => {
                if (!value) return 'Sin fecha'
                if (
                    typeof value === 'object' &&
                    value !== null &&
                    'toDate' in (value as Record<string, unknown>) &&
                    typeof (value as { toDate?: () => Date }).toDate ===
                        'function'
                ) {
                    return (
                        value as { toDate: () => Date }
                    ).toDate().toLocaleString('es-VE')
                }
                if (value instanceof Date) {
                    return value.toLocaleString('es-VE')
                }
                return toText(value)
            }
            const toMillis = (value: unknown): number => {
                if (!value) return 0
                if (
                    typeof value === 'object' &&
                    value !== null &&
                    'toDate' in (value as Record<string, unknown>) &&
                    typeof (value as { toDate?: () => Date }).toDate ===
                        'function'
                ) {
                    return (value as { toDate: () => Date }).toDate().getTime()
                }
                if (value instanceof Date) return value.getTime()
                const parsed = new Date(String(value)).getTime()
                return Number.isNaN(parsed) ? 0 : parsed
            }

            const solicitudesSnapshot = await getDocs(
                query(
                    collection(db, 'Solicitudes'),
                    where('uid_taller', '==', path),
                ),
            )
            const solicitudesHistorico: HistoricoRecord[] =
                solicitudesSnapshot.docs
                    .flatMap((docSnap) => {
                        const raw = docSnap.data() as Record<string, any>
                        const user = raw.usuario ?? {}
                        const vehiculo = raw.vehiculo ?? {}
                        const fechaRaw =
                            raw.fecha_solicitud ??
                            raw.fecha_creacion ??
                            raw.createdAt
                        const item: HistoricoRecord = {
                            id: `sol-${docSnap.id}`,
                            tipo: 'emergencia',
                            nombre:
                                toText(raw.nombre_usuario) ||
                                toText(user.nombre) ||
                                'Sin nombre',
                            vehiculo:
                                toText(vehiculo.vehiculo_marca) ||
                                toText(vehiculo.tipo_vehiculo) ||
                                'Sin vehículo',
                            contacto:
                                toText(raw.phone_usuario) ||
                                toText(user.phone) ||
                                toText(user.email) ||
                                'Sin contacto',
                            servicio:
                                toText(raw.nombre_servicio) ||
                                toText(raw.servicio) ||
                                'Servicio de emergencia',
                            fecha: formatDateValue(fechaRaw),
                            fechaTs: toMillis(fechaRaw),
                            descripcion: toText(raw.descripcion),
                        }
                        return [
                            item,
                        ]
                    })

            const servicesContactSnapshot = await getDocs(
                query(
                    collection(db, 'servicesContact'),
                    where('uid_taller', '==', path),
                ),
            )
            const servicesContactHistorico: HistoricoRecord[] =
                servicesContactSnapshot.docs
                    .flatMap((docSnap) => {
                        const raw = docSnap.data() as Record<string, any>
                        const user = raw.usuario ?? {}
                        const vehiculo = raw.vehiculo ?? {}
                        const fechaRaw =
                            raw.fecha_creacion ??
                            raw.fecha_solicitud ??
                            raw.createdAt
                        const item: HistoricoRecord = {
                            id: `sc-${docSnap.id}`,
                            tipo: 'normal',
                            nombre:
                                toText(user.nombre) ||
                                toText(raw.nombre_usuario) ||
                                'Sin nombre',
                            vehiculo:
                                toText(vehiculo.vehiculo_marca) ||
                                toText(raw.vehiculo) ||
                                'Sin vehículo',
                            contacto:
                                toText(user.email) ||
                                toText(user.phone) ||
                                toText(raw.phone_usuario) ||
                                'Sin contacto',
                            servicio:
                                toText(raw.nombre_servicio) || 'Servicio normal',
                            fecha: formatDateValue(fechaRaw),
                            fechaTs: toMillis(fechaRaw),
                            descripcion: toText(raw.descripcion),
                        }
                        return [item]
                    })

            // Obtener todos los planes desde la colección 'Planes'
            const planesSnapshot = await getDocs(collection(db, 'Planes'))
            const planes = sortPlansByDisplayOrder(
                planesSnapshot.docs.map((doc) => ({
                    uid: doc.id,
                    nombre: doc.data().nombre || '',
                    descripcion: doc.data().descripcion || '',
                    monto: doc.data().monto || 0,
                    status: doc.data().status || '',
                    vigencia: doc.data().vigencia || '',
                    cantidad_servicios: doc.data().cantidad_servicios || 0,
                })),
            )

            setData(dataFinal)
            setServices(services)
            setPlanes(planes)
            setSubscription(subscripcionActual)
            setSubscriptionHistory(subscripciones)
            setHistoricoClientes([
                ...solicitudesHistorico,
                ...servicesContactHistorico,
            ])

            const endDate = subscripcionActual?.fecha_fin

            setDiasRestantes(endDate ? calculateDaysRemaining(endDate) : null)

            // Actualizar formData con los datos relevantes del usuario o taller
            setFormData({
                nombre: dataFinal?.nombre ?? '',
                image_perfil: dataFinal?.image_perfil ?? '',
                email: dataFinal?.email ?? '',
                phone: dataFinal?.phone ?? '',
                rif: formatPrefixedDocumentId(
                    getPrefixedDocumentPrefix(dataFinal?.rif, 'J'),
                    getPrefixedDocumentNumber(dataFinal?.rif, 'J'),
                ),
                status: dataFinal?.status ?? '',
                Direccion: dataFinal?.Direccion ?? '',
                LinkFacebook: dataFinal?.LinkFacebook ?? '',
                LinkInstagram: dataFinal?.LinkInstagram ?? '',
                LinkTiktok: dataFinal?.LinkTiktok ?? '',
                whatsapp: dataFinal?.whatsapp ?? '',
                estado: dataFinal?.estado ?? '',
                ubicacion: dataFinal?.ubicacion
                    ? {
                          lat: dataFinal.ubicacion.lat,
                          lng: dataFinal.ubicacion.lng,
                      }
                    : { lat: 0, lng: 0 },
                newLogoFile: dataFinal?.newLogoFile ?? null,
                rifIdFiscal: dataFinal?.rifIdFiscal ?? '',
                permisoOperacion: dataFinal?.permisoOperacion ?? '',
                logotipoNegocio: dataFinal?.logotipoNegocio ?? '',
                fotoFrenteTaller: dataFinal?.fotoFrenteTaller ?? '',
                fotoInternaTaller: dataFinal?.fotoInternaTaller ?? '',
                rifIdFiscal_file: null,
                permisoOperacion_file: null,
                logotipoNegocio_file: null,
                fotoFrenteTaller_file: null,
                fotoInternaTaller_file: null,
            })
        } catch (error) {
            console.error('Error al obtener los datos del cliente:', error)
            toast.push(
                <Notification title="Error">
                    Ocurrió un error al cargar los datos del cliente.
                </Notification>,
            )
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        // Esperar a que Firebase Auth restaure la sesión antes de leer
        // Firestore. En recarga en duro o al abrir por URL directa, getData()
        // se disparaba antes de que la sesión estuviera lista y, con las reglas
        // bloqueadas (request.auth != null), todo volvía "no disponible"
        // (nombre, categorías, etc.), aunque el dato sí exista.
        if (auth.currentUser) {
            getData()
            return
        }
        const unsubscribe = onAuthStateChanged(auth, (user) => {
            if (user) {
                getData()
            }
        })
        return () => unsubscribe()
    }, [])

    type CustomerInfoFieldProps = {
        title?: string
        value?: any
    }

    // Fechas robustas (rediseño, fase 1): antes solo se leía `.seconds` y
    // salía «NaN/NaN/NaN» con fechas guardadas de otra forma.
    const calculateDaysRemaining = (endDate: unknown) => diasHasta(endDate)

    const formatDate = (timestamp: unknown) => fechaCorta(timestamp, 'Sin fecha')

    // Función helper para extraer el nombre del archivo de una URL
    const getFileNameFromUrl = (url: string | undefined): string => {
        if (!url) return 'Documento existente'
        try {
            // Decodificar la URL para manejar caracteres especiales
            const decodedUrl = decodeURIComponent(url)

            // Intentar extraer el nombre del archivo de diferentes formatos de URL
            // Formato 1: .../documents/{uid}/{fieldName}.{extension}?...
            // Formato 2: .../o/documents%2F{uid}%2F{fieldName}.{extension}?...

            // Buscar el patrón /documents/ o documents%2F
            const documentsMatch =
                decodedUrl.match(/\/documents\/[^\/]+\/([^?]+)/) ||
                decodedUrl.match(/documents%2F[^%]+%2F([^?%]+)/)

            if (documentsMatch && documentsMatch[1]) {
                const fileName = documentsMatch[1]
                // Si el nombre tiene extensión, devolverlo
                if (fileName.includes('.')) {
                    return fileName
                }
            }

            // Si no se encontró con el patrón anterior, intentar extraer de la última parte de la URL
            const urlParts = decodedUrl.split('/')
            const lastPart = urlParts[urlParts.length - 1]
            const fileName = lastPart.split('?')[0]

            // Si el nombre tiene extensión, devolverlo
            if (fileName && fileName.includes('.')) {
                return fileName
            }

            return 'Documento existente'
        } catch (error) {
            console.error('Error extrayendo nombre del archivo:', error)
            return 'Documento existente'
        }
    }

    // ── Plan de cortesía (solo administrador) ─────────────────────────────
    const [cortesiaPlan, setCortesiaPlan] = useState<PlanParaCortesia | null>(null)
    const [cortesiaDias, setCortesiaDias] = useState<number>(30)
    const [cortesiaMotivo, setCortesiaMotivo] = useState('')
    const [cortesiaGuardando, setCortesiaGuardando] = useState(false)
    const [cortesiaError, setCortesiaError] = useState('')
    // Plan que tenía el negocio al abrir el diálogo (para no pisar un cambio).
    const [cortesiaPlanUidVisto, setCortesiaPlanUidVisto] = useState('')

    const abrirCortesia = (plan: PlanParaCortesia) => {
        setCortesiaPlan(plan)
        setCortesiaPlanUidVisto(
            String((data?.subscripcion_actual as { uid?: unknown } | undefined)?.uid || ''),
        )
        setCortesiaDias(30)
        setCortesiaMotivo('')
        setCortesiaError('')
    }
    const cerrarCortesia = () => {
        if (cortesiaGuardando) return
        setCortesiaPlan(null)
    }
    const confirmarCortesia = async () => {
        if (!cortesiaPlan || cortesiaGuardando || !isAdminRole || !path) return
        const error = errorCortesia(cortesiaPlan, cortesiaDias, cortesiaMotivo)
        if (error) {
            setCortesiaError(error)
            return
        }
        setCortesiaGuardando(true)
        setCortesiaError('')
        try {
            const { fin, serviciosOk } = await darPlanCortesia({
                tallerUid: path,
                plan: cortesiaPlan,
                dias: cortesiaDias,
                motivo: cortesiaMotivo,
                planUidVisto: cortesiaPlanUidVisto,
            })
            toast.push(
                <Notification title="Cortesía activada" type={serviciosOk ? 'success' : 'warning'}>
                    {`${cortesiaPlan.nombre} sin cobro hasta el ${fechaCorta(fin)}.`}
                    {serviciosOk
                        ? ''
                        : ' No pudimos revisar sus servicios: revisa que estén encendidos.'}
                </Notification>,
            )
            setCortesiaPlan(null)
            onDialogClosesub()
            await getData()
        } catch (e) {
            console.error('Error al dar la cortesía:', e)
            // Los errores propios traen un texto para el administrador; los de
            // Firestore (con `code`) no, y se muestra uno genérico.
            const propio =
                e instanceof HayPagoPendienteError ||
                e instanceof PlanCambiadoError ||
                (e instanceof Error && !('code' in e) && e.message)
            setCortesiaError(
                propio ? (e as Error).message : 'No se pudo dar la cortesía. Inténtalo de nuevo.',
            )
        } finally {
            setCortesiaGuardando(false)
        }
    }

    const registrandoPagoRef = useRef(false)
    const handleSubscribe = async (plan: any) => {
        if (isSupportRole) {
            toast.push(
                <Notification title="Acción no permitida" type="warning">
                    El rol Soporte no puede modificar planes del taller.
                </Notification>,
            )
            return
        }
        try {
            const usuarioDocRef = doc(db, 'Usuarios', path)
            const newSubscriptionRef = doc(collection(db, 'Subscripciones'))

            // Determinar si el plan es gratuito
            const isFreePlan = isFreePlanAmount(plan.monto)

            if (isFreePlan && hasUsedFreePlan && !isAdminRole) {
                toast.push(
                    <Notification title="No disponible">
                        El plan gratuito ya fue utilizado por este taller y no puede volver a seleccionarse.
                    </Notification>,
                )
                return
            }

            // Si es plan gratuito, aprobar automáticamente; si no, dejar pendiente
            const subscriptionStatus = isFreePlan ? 'Aprobado' : 'Por Aprobar'

            const fechaInicio = new Date()
            const vigenciaDias = parseInt(plan.vigencia, 10) || 30 // Si no hay vigencia, usar 30 días por defecto
            const fechaFin = new Date(fechaInicio)
            fechaFin.setDate(fechaInicio.getDate() + vigenciaDias)

            const subscriptionData = {
                uid: newSubscriptionRef.id,
                nombre: plan.nombre,
                monto: plan.monto,
                vigencia: plan.vigencia,
                cantidad_servicios: plan.cantidad_servicios,
                status: subscriptionStatus,
                taller_uid: path,
                fechaCreacion: Timestamp.fromDate(new Date()),
                ...(isFreePlan && {
                    fecha_inicio: Timestamp.fromDate(fechaInicio),
                    fecha_fin: Timestamp.fromDate(fechaFin),
                }),
            }

            // U4 (fase 2): un plan de pago asignado desde el panel queda como
            // pago por validar, igual que uno reportado desde la app: no
            // reemplaza el plan actual ni queda vigente sin cobro. Se valida en
            // «Plan y pagos» de esta misma ficha (o en Pagos), y ahí empieza.
            if (!isFreePlan) {
                // Todo en una transacción: la suscripción y el aviso de pago
                // pendiente se guardan juntos o ninguno. Si ya hay otro pago
                // por validar de este negocio, no se registra uno nuevo encima.
                if (registrandoPagoRef.current) return
                registrandoPagoRef.current = true
                try {
                    await runTransaction(db, async (tx) => {
                        const usuario = await tx.get(usuarioDocRef)
                        const pendiente = (usuario.data() as Record<string, unknown> | undefined)
                            ?.pago_pendiente as { uid?: unknown } | undefined
                        const uidPendiente = String(pendiente?.uid || '').trim()
                        if (uidPendiente) {
                            const previo = await tx.get(doc(db, 'Subscripciones', uidPendiente))
                            if (previo.exists() && estaPorAprobar(previo.data()?.status)) {
                                throw new Error('HAY_PAGO_PENDIENTE')
                            }
                        }
                        tx.set(newSubscriptionRef, {
                            ...subscriptionData,
                            fecha_registro: Timestamp.now(),
                            origen: 'panel',
                        })
                        tx.update(usuarioDocRef, {
                            pago_pendiente: {
                                uid: newSubscriptionRef.id,
                                nombre: plan.nombre,
                                metodo: 'Registrado en el panel',
                                fecha_registro: Timestamp.now(),
                            },
                        })
                    })
                } catch (e) {
                    if (e instanceof Error && e.message === 'HAY_PAGO_PENDIENTE') {
                        toast.push(
                            <Notification title="Ya hay un pago por validar" type="warning">
                                Este negocio tiene otro pago pendiente. Valídalo o recházalo en
                                «Plan y pagos» antes de registrar uno nuevo.
                            </Notification>,
                        )
                        return
                    }
                    throw e
                } finally {
                    registrandoPagoRef.current = false
                }
                await getData()
                onDialogClosesub()
                toast.push(
                    <Notification title="Pago por validar" type="success">
                        Quedó registrado el plan {plan.nombre} como pago por validar. Su plan
                        actual sigue igual hasta que lo valides en «Plan y pagos».
                    </Notification>,
                )
                return
            }

            await setDoc(newSubscriptionRef, subscriptionData)

            await updateDoc(usuarioDocRef, {
                subscripcion_actual: {
                    uid: newSubscriptionRef.id,
                    nombre: plan.nombre,
                    monto: plan.monto,
                    vigencia: plan.vigencia,
                    cantidad_servicios: plan.cantidad_servicios,
                    status: subscriptionStatus,
                    fecha_inicio: Timestamp.fromDate(fechaInicio),
                    fecha_fin: Timestamp.fromDate(fechaFin),
                },
            })

            if (isFreePlan) {
                const activation = await maybeActivateServicesOnSubscription({
                    tallerUid: path,
                    subscriptionDocId: newSubscriptionRef.id,
                    newPlanCantidadServiciosRaw: plan.cantidad_servicios,
                    newPlanMontoRaw: plan.monto,
                })
                if (activation.usuarioCantidadServicios !== undefined) {
                    await updateDoc(usuarioDocRef, {
                        'subscripcion_actual.cantidad_servicios':
                            activation.usuarioCantidadServicios,
                    })
                }
            }

            setIsSuscrito(true)
            await getData()

            onDialogClosesub()
            toast.push(
                <Notification title="Éxito" type="success">
                    {isFreePlan
                        ? 'Suscrito correctamente al plan gratuito. Tu plan está activo.'
                        : 'Suscrito correctamente a este plan. Espera la aprobación del pago.'}
                </Notification>,
            )
        } catch (error) {
            console.error('Error al guardar la subscripción:', error)
            toast.push(
                <Notification title="Error">
                    Ocurrió un error al subscribirse a este plan. Inténtalo
                    nuevamente.
                </Notification>,
            )
        }
    }

    const CustomerInfoField = ({ title, value }: CustomerInfoFieldProps) => {
        return (
            <div>
                <span>{title}</span>
                <p className="text-gray-700 dark:text-gray-200 font-semibold">
                    {value}
                </p>
            </div>
        )
    }

    const handleFilterChange = (columnId: string, value: string) => {
        setFiltering((prev) => {
            // Actualizar el filtro correspondiente a la columna
            const newFilters = prev.filter((filter) => filter.id !== columnId)
            if (value !== '') {
                newFilters.push({ id: columnId, value })
            }
            return newFilters
        })
    }
    const handleEditChange = (e: any) => {
        const { name, value } = e.target
        setFormData((prev) => ({ ...prev, [name]: value }))
    }

    const [urlErrors, setUrlErrors] = useState({
        facebook: '',
        instagram: '',
        tiktok: '',
        whatsapp: '',
    })

    const validateUrl = (url: string, platform: string): string => {
        const regexMap: Record<string, RegExp> = {
            facebook: /^(https?:\/\/)?(www\.)?facebook\.com\/.+$/,
            instagram: /^(https?:\/\/)?(www\.)?instagram\.com\/.+$/,
            tiktok: /^(https?:\/\/)?(www\.)?tiktok\.com\/.+$/,
        }

        if (!regexMap[platform].test(url)) {
            return `La URL ingresada no es válida para ${platform}.`
        }
        return ''
    }

    const handleUrlChange = (
        e: React.ChangeEvent<HTMLInputElement>,
        platform: string,
    ) => {
        const { value } = e.target

        setFormData((prev) => ({
            ...prev,
            [`Link${platform.charAt(0).toUpperCase() + platform.slice(1)}`]:
                value,
        }))

        const error = validateUrl(value, platform)
        setUrlErrors((prev) => ({
            ...prev,
            [platform]: error,
        }))
    }
    const handleEditSave = async () => {
        // Validaciones antes de proceder con la actualización
        if (!formData.nombre || formData.nombre.trim() === '') {
            toast.push(
                <Notification title="Error">
                    El nombre no puede estar vacío.
                </Notification>,
            )
            return
        }

        if (!formData.phone || !/^[1-9]\d*$/.test(formData.phone)) {
            toast.push(
                <Notification title="Error">
                    El teléfono debe contener solo números y no puede comenzar
                    con 0.
                </Notification>,
            )
            return
        }

        if (formData.whatsapp && !/^[1-9]\d*$/.test(formData.whatsapp)) {
            toast.push(
                <Notification title="Error">
                    El WhatsApp debe contener solo números y no puede comenzar
                    con 0.
                </Notification>,
            )
            return
        }

        const rifNormalized = formatPrefixedDocumentId(
            getPrefixedDocumentPrefix(formData.rif, 'J'),
            getPrefixedDocumentNumber(formData.rif, 'J'),
        )

        if (!rifNormalized || !/^[JVEGCP]-\d{9}$/.test(rifNormalized)) {
            toast.push(
                <Notification title="Error">
                    El RIF debe tener exactamente 9 dígitos (Ejemplo:
                    J-123456789).
                </Notification>,
            )
            return
        }

        if (!formData.Direccion || formData.Direccion.trim() === '') {
            toast.push(
                <Notification title="Error">
                    La dirección no puede estar vacía.
                </Notification>,
            )
            return
        }

        if (!formData.estado) {
            toast.push(
                <Notification title="Error">
                    Debes seleccionar un estado.
                </Notification>,
            )
            return
        }

        // Validar que los documentos obligatorios existan (archivo nuevo o URL existente)
        if (!formData.rifIdFiscal_file && !formData.rifIdFiscal) {
            toast.push(
                <Notification title="Error">
                    El RIF ID Fiscal es obligatorio. Debes subir un archivo o
                    mantener el existente.
                </Notification>,
            )
            return
        }

        if (!formData.fotoFrenteTaller_file && !formData.fotoFrenteTaller) {
            toast.push(
                <Notification title="Error">
                    La foto del frente del negocio es obligatoria. Debes subir un
                    archivo o mantener el existente.
                </Notification>,
            )
            return
        }

        if (!formData.fotoInternaTaller_file && !formData.fotoInternaTaller) {
            toast.push(
                <Notification title="Error">
                    La foto interna del negocio es obligatoria. Debes subir un
                    archivo o mantener el existente.
                </Notification>,
            )
            return
        }

        try {
            // Referencia a la colección 'Usuarios'
            const usuariosRef = collection(db, 'Usuarios')
            const querySnapshot = await getDocs(usuariosRef)

            // Verifica si el RIF ya está registrado
            const rifExiste = querySnapshot.docs.some(
                (doc) => doc.data().rif === rifNormalized && doc.id !== path, // Excluye el documento actual
            )

            if (rifExiste) {
                toast.push(
                    <Notification title="Error">
                        El RIF ya está registrado. Por favor, verifica e intenta
                        con otro.
                    </Notification>,
                )
                return
            }

            // Verifica si el teléfono ya está registrado
            const phoneExiste = querySnapshot.docs.some(
                (doc) => doc.data().phone === formData.phone && doc.id !== path, // Excluye el documento actual
            )

            if (phoneExiste) {
                toast.push(
                    <Notification title="Error">
                        El teléfono ya está registrado. Por favor, verifica e
                        intenta con otro.
                    </Notification>,
                )
                return
            }

            let newImageUrl = formData.image_perfil // Mantiene la URL actual por defecto

            // Subir nueva imagen si se seleccionó un archivo
            if (formData.newLogoFile) {
                const decodedUrl = decodeURIComponent(formData.image_perfil)
                const lastImageName = decodedUrl.split('/').pop()?.split('?')[0] // Usa el operador opcional "?" aquí
                const baseName = `${path}_` // Usa `path` como UID del taller
                const match = lastImageName?.match(/_(\d+)\.jpg$/) // Busca un número antes de ".jpg"
                const lastNumber = match ? parseInt(match[1], 10) : 0
                const newImageName = `${baseName}${lastNumber + 1}.jpg`


                // Referencia a la imagen anterior
                const oldImageRef = ref(
                    storage,
                    `profileImages/${lastImageName}`,
                )

                try {
                    // Eliminar la imagen anterior si existe
                    await deleteObject(oldImageRef)
                } catch (error) {
                    console.error(
                        'Error al eliminar la imagen anterior:',
                        error,
                    )
                    // Si la imagen no existe o no se puede eliminar, se registra el error pero no se detiene el flujo
                }

                // Subir la nueva imagen
                const storageRef = ref(storage, `profileImages/${newImageName}`)
                await uploadBytes(storageRef, formData.newLogoFile)

                // Obtener la URL de la nueva imagen
                newImageUrl = await getDownloadURL(storageRef)
            }

            // Función helper para eliminar documento del storage
            const deleteDocumentFromStorage = async (
                url: string,
                fieldName: string,
            ) => {
                try {
                    // Extraer el nombre del archivo de la URL
                    // Sirve con el enlace público antiguo y con el enlace con
                    // clave (".../o/documents%2F<uid>%2Frif.pdf?alt=media&token=…").
                    const urlParts = url.split('/')
                    const fileNameWithQuery = urlParts[urlParts.length - 1]
                    const fileName = decodeURIComponent(
                        fileNameWithQuery.split('?')[0],
                    )
                        .split('/')
                        .pop()
                    const oldDocRef = ref(
                        storage,
                        `documents/${path}/${fileName}`,
                    )
                    await deleteObject(oldDocRef)
                } catch (error) {
                    console.error(
                        `Error eliminando documento ${fieldName} del storage:`,
                        error,
                    )
                }
            }

            // Función helper para subir/actualizar documentos
            const uploadDocument = async (
                file: File | null,
                fieldName: string,
                currentUrl: string | undefined,
                shouldDelete: boolean = false,
            ): Promise<string | null> => {
                // Si se debe eliminar y hay una URL actual, eliminar del storage
                if (shouldDelete && currentUrl) {
                    await deleteDocumentFromStorage(currentUrl, fieldName)
                    return null
                }

                // Si no hay archivo nuevo, mantener la URL actual
                if (!file) {
                    return currentUrl || null
                }

                try {
                    // Eliminar documento anterior si existe
                    if (currentUrl) {
                        await deleteDocumentFromStorage(currentUrl, fieldName)
                    }

                    // Obtener la extensión del archivo
                    const fileType = file.name.split('.').pop()?.toLowerCase()
                    if (!fileType) {
                        console.warn(
                            `No se pudo obtener la extensión del archivo: ${fieldName}`,
                        )
                        return currentUrl || null
                    }

                    // Crear el nombre del archivo: {nombreCampo}.{extension}
                    const fileName = `${fieldName}.${fileType}`
                    const storageRef = ref(
                        storage,
                        `documents/${path}/${fileName}`,
                    )

                    // Subir el archivo
                    await uploadBytes(storageRef, file)

                    // Obtener la URL del archivo subido
                    const downloadUrl = await getDownloadURL(storageRef)
                    return downloadUrl
                } catch (error) {
                    console.error(`Error subiendo ${fieldName}:`, error)
                    return currentUrl || null
                }
            }

            // Determinar qué documentos deben eliminarse (campo vacío en formData pero había URL en dataOrigin)
            const shouldDeleteRifIdFiscal =
                !formData.rifIdFiscal_file &&
                !formData.rifIdFiscal &&
                !!dataOrigin?.rifIdFiscal
            const shouldDeletePermisoOperacion =
                !formData.permisoOperacion_file &&
                !formData.permisoOperacion &&
                !!dataOrigin?.permisoOperacion
            const shouldDeleteLogotipoNegocio =
                !formData.logotipoNegocio_file &&
                !formData.logotipoNegocio &&
                !!dataOrigin?.logotipoNegocio
            const shouldDeleteFotoFrenteTaller =
                !formData.fotoFrenteTaller_file &&
                !formData.fotoFrenteTaller &&
                !!dataOrigin?.fotoFrenteTaller
            const shouldDeleteFotoInternaTaller =
                !formData.fotoInternaTaller_file &&
                !formData.fotoInternaTaller &&
                !!dataOrigin?.fotoInternaTaller

            // Subir/actualizar documentos
            const documentPromises = [
                uploadDocument(
                    formData.rifIdFiscal_file || null,
                    'rifIdFiscal',
                    formData.rifIdFiscal ||
                        dataOrigin?.rifIdFiscal ||
                        undefined,
                    shouldDeleteRifIdFiscal,
                ),
                uploadDocument(
                    formData.permisoOperacion_file || null,
                    'permisoOperacion',
                    formData.permisoOperacion ||
                        dataOrigin?.permisoOperacion ||
                        undefined,
                    shouldDeletePermisoOperacion,
                ),
                uploadDocument(
                    formData.logotipoNegocio_file || null,
                    'logotipoNegocio',
                    formData.logotipoNegocio ||
                        dataOrigin?.logotipoNegocio ||
                        undefined,
                    shouldDeleteLogotipoNegocio,
                ),
                uploadDocument(
                    formData.fotoFrenteTaller_file || null,
                    'fotoFrenteTaller',
                    formData.fotoFrenteTaller ||
                        dataOrigin?.fotoFrenteTaller ||
                        undefined,
                    shouldDeleteFotoFrenteTaller,
                ),
                uploadDocument(
                    formData.fotoInternaTaller_file || null,
                    'fotoInternaTaller',
                    formData.fotoInternaTaller ||
                        dataOrigin?.fotoInternaTaller ||
                        undefined,
                    shouldDeleteFotoInternaTaller,
                ),
            ]

            const documentResults = await Promise.all(documentPromises)

            // Preparar actualizaciones para Firestore
            const documentUpdates: Record<string, string | null> = {}
            const fieldNames = [
                'rifIdFiscal',
                'permisoOperacion',
                'logotipoNegocio',
                'fotoFrenteTaller',
                'fotoInternaTaller',
            ]

            fieldNames.forEach((fieldName, index) => {
                // Si el resultado es null, significa que se eliminó, así que establecer como null
                // Si hay un resultado, actualizar con la nueva URL
                if (documentResults[index] !== undefined) {
                    documentUpdates[fieldName] = documentResults[index]
                }
            })

            // Actualiza los datos
            const docRef = doc(db, 'Usuarios', path)
            const updatedData = {
                ...formData,
                rif: rifNormalized,
                image_perfil: newImageUrl,
                ...documentUpdates,
            }
            delete updatedData.newLogoFile // Elimina cualquier campo no deseado antes de actualizar
            // El estatus solo cambia desde «Revisar taller», que además activa
            // los servicios y el plan al aprobar. Editar no lo toca.
            delete (updatedData as { status?: string }).status
            delete updatedData.rifIdFiscal_file
            delete updatedData.permisoOperacion_file
            delete updatedData.logotipoNegocio_file
            delete updatedData.fotoFrenteTaller_file
            delete updatedData.fotoInternaTaller_file

            await updateDoc(docRef, updatedData)

            // Actualiza el estado local
            setData((prev) => ({
                ...formData,
                status: prev?.status ?? dataOrigin?.status ?? '',
                image_perfil: newImageUrl,
            }))
            setEditModalOpen(false)
            getData()

            // Notifica éxito
            toast.push(
                <Notification title="Éxito" type="success">
                    Datos de Usuario actualizados correctamente.
                </Notification>,
            )
        } catch (error) {
            console.error('Error al actualizar los datos:', error)
            toast.push(
                <Notification title="Error">
                    Ocurrió un error al actualizar los datos del usuario.
                    Inténtalo nuevamente.
                </Notification>,
            )
        }
    }

    const handleSavePaymentMethods = async () => {
        try {
            const docRef = doc(db, 'Usuarios', path)
            await updateDoc(docRef, {
                metodos_pago: paymentMethodsState,
            })
            toast.push(
                <Notification title="Éxito" type="success">
                    Métodos de pago actualizados correctamente.
                </Notification>,
            )
        } catch (error) {
            console.error('Error al guardar los métodos de pago:', error)
            toast.push(
                <Notification title="Error">
                    Ocurrió un error al actualizar los métodos de pago.
                    Inténtalo nuevamente.
                </Notification>,
            )
        }
    }

    const paymentMethods = [
        {
            name: 'Pago móvil',
            icon: <MdOutlinePhoneAndroid />,
            dbKey: 'pagoMovil',
        },
        {
            name: 'Transferencias bancarias',
            icon: <RiBankLine />,
            dbKey: 'transferencia',
        },
        {
            name: 'Punto de venta',
            icon: <HiOutlineCreditCard />,
            dbKey: 'puntoVenta',
        },
        { name: 'Zinli', icon: <HiOutlineCash />, dbKey: 'zinli' },
        { name: 'Efectivo', icon: <HiOutlineCash />, dbKey: 'efectivo' },
        { name: 'Zelle', icon: <SiZelle />, dbKey: 'zelle' },
        {
            name: 'Tarjetas de crédito nacional',
            icon: <HiOutlineCreditCard />,
            dbKey: 'tarjetaCreditoN',
        },
        {
            name: 'Tarjetas de crédito internacional',
            icon: <HiOutlineCreditCard />,
            dbKey: 'tarjetaCreditoI',
        },
    ]

    const onDialogOpensub = () => setDialogOpensub(true)
    const onDialogOpen = () => setDialogOpen(true)
    const onDialogClosesub = () => setDialogOpensub(false)
    const onDialogClose = () => setDialogOpen(false)
    const onEdit = () => setEditModalOpen(true)

    const openWorkshopReviewModal = (accion: 'Aprobado' | 'Rechazado' | '' = '') => {
        setReviewAction(accion)
        setReviewReason('')
        setRevisionTerminada(null)
        setReviewDecisionModalOpen(true)
    }

    const closeWorkshopReviewModal = () => {
        if (isSubmittingReview) return
        setReviewDecisionModalOpen(false)
        setReviewAction('')
        setReviewReason('')
        setRevisionTerminada(null)
    }

    const handleWorkshopReviewSubmit = async () => {
        if (!reviewAction) {
            toast.push(
                <Notification title="Error">
                    Debes seleccionar si deseas aprobar o rechazar al taller.
                </Notification>,
            )
            return
        }

        if (reviewAction === 'Rechazado' && !reviewReason.trim()) {
            toast.push(
                <Notification title="Error">
                    Debes indicar el motivo del rechazo.
                </Notification>,
            )
            return
        }

        try {
            setIsSubmittingReview(true)
            const docRef = doc(db, 'Usuarios', path)
            const motivoRechazo =
                reviewAction === 'Rechazado' ? reviewReason.trim() : ''

            await updateDoc(docRef, {
                status: reviewAction,
                motivoRechazo,
                // U15: quién decidió y cuándo («Mis revisiones» lo cuenta).
                decision_por_uid: auth.currentUser?.uid || '',
                decision_por_nombre: String(userNameSesion || auth.currentUser?.email || ''),
                fecha_decision: serverTimestamp(),
            })

            setData((prev) =>
                prev
                    ? {
                          ...prev,
                          status: reviewAction,
                          motivoRechazo,
                      }
                    : prev,
            )
            setFormData((prev) => ({
                ...prev,
                status: reviewAction,
            }))

            try {
                await sendWorkshopDecisionEmailCallable({
                    to: String(dataOrigin?.email || formData?.email || '').trim(),
                    workshopName: String(dataOrigin?.nombre || formData?.nombre || 'Taller'),
                    decision: reviewAction,
                    reason: reviewAction === 'Rechazado' ? reviewReason.trim() : '',
                })
            } catch (error) {
                console.error('Error al invocar Cloud Function de correo:', error)
            }

            if (reviewAction === 'Aprobado') {
                // Requerimiento 001 puntos 6 y 7: activar todos los servicios
                // del comercio y arrancar la vigencia de su plan.
                try {
                    await activateOnWorkshopApproval(path)
                } catch (error) {
                    console.error(
                        'Error al activar servicios/plan tras aprobar:',
                        error,
                    )
                }

                if (dataOrigin?.token) {
                    try {
                        await axios.post(
                            'https://apisolvers.solversapp.com/api/usuarios/sendNotification',
                            {
                                token: dataOrigin.token,
                                title: 'Taller aprobado',
                                body: 'Tu taller fue aprobado. Ya puedes ingresar y continuar usando la plataforma.',
                                secretCode: 'Aprobacion de taller',
                            },
                        )
                    } catch (error) {
                        console.error('Error al enviar notificación de aprobación:', error)
                    }
                }

                toast.push(
                    <Notification title="Éxito" type="success">
                        Taller aprobado correctamente.
                    </Notification>,
                )
            } else {
                toast.push(
                    <Notification title="Éxito" type="success">
                        Taller rechazado y motivo guardado correctamente.
                    </Notification>,
                )
            }

            if (cola?.siguiente) {
                setRevisionTerminada(reviewAction)
            } else {
                closeWorkshopReviewModal()
            }
            getData()
        } catch (error) {
            console.error('Error al revisar taller:', error)
            toast.push(
                <Notification title="Error">
                    Ocurrió un error al procesar la revisión del taller.
                </Notification>,
            )
        } finally {
            setIsSubmittingReview(false)
        }
    }
    const [filtering, setFiltering] = useState<ColumnFiltersState>([])
    const [sorting, setSorting] = useState<ColumnSort[]>([])
    const [sortingHistorialSubs, setSortingHistorialSubs] = useState<
        ColumnSort[]
    >([{ id: 'fecha_fin', desc: true }])

    const handleEditService = (service: Service) => {
        setSelectedService(service)
        setIsEditDrawerOpen(true)
    }

    const [isDeleteServiceDialogOpen, setIsDeleteServiceDialogOpen] =
        useState(false)
    const [serviceToDelete, setServiceToDelete] = useState<Service | null>(null)
    const [isDeletingService, setIsDeletingService] = useState(false)

    const openDeleteServiceDialog = (service: Service) => {
        if (isSupportRole) {
            toast.push(
                <Notification title="Acción no permitida" type="warning">
                    El rol Soporte no puede eliminar servicios.
                </Notification>,
            )
            return
        }
        setServiceToDelete(service)
        setIsDeleteServiceDialogOpen(true)
    }

    const closeDeleteServiceDialog = () => {
        if (isDeletingService) return
        setIsDeleteServiceDialogOpen(false)
        setServiceToDelete(null)
    }

    /** Desactiva un servicio activo y libera el cupo del plan (mismo proceso del switch). */
    const deactivateServiceForDelete = async (
        service: Service,
    ): Promise<boolean> => {
        const usuarioDocRef = doc(db, 'Usuarios', path)
        const usuarioSnapshot = await getDoc(usuarioDocRef)
        const usuarioData = usuarioSnapshot.data()
        const subscripcionActual = usuarioData?.subscripcion_actual
        const cantidadServiciosRaw = subscripcionActual?.cantidad_servicios

        if (
            !subscripcionActual ||
            cantidadServiciosRaw === undefined ||
            cantidadServiciosRaw === null ||
            String(cantidadServiciosRaw).trim() === ''
        ) {
            toast.push(
                <Notification title="Configuración incompleta" type="warning">
                    No se puede desactivar el servicio porque falta la
                    configuración de cantidad de servicios en la suscripción.
                </Notification>,
            )
            return false
        }

        const cantidadServiciosActual = Number(cantidadServiciosRaw)
        if (!Number.isFinite(cantidadServiciosActual)) {
            toast.push(
                <Notification title="Configuración inválida" type="warning">
                    La cantidad de servicios de la suscripción no es válida.
                </Notification>,
            )
            return false
        }

        const nuevaCantidadServicios = cantidadServiciosActual + 1
        const docRef = doc(db, 'Servicios', service.uid_servicio)

        await updateDoc(docRef, { estatus: false })
        await updateDoc(usuarioDocRef, {
            'subscripcion_actual.cantidad_servicios': String(
                nuevaCantidadServicios,
            ),
        })

        setData((prev) =>
            prev
                ? {
                      ...prev,
                      subscripcion_actual: {
                          ...prev.subscripcion_actual,
                          cantidad_servicios: String(nuevaCantidadServicios),
                      },
                  }
                : prev,
        )

        return true
    }

    const handleDeleteService = async () => {
        if (!serviceToDelete || isSupportRole || isDeletingService) return

        setIsDeletingService(true)
        try {
            // 1) Si está activo, primero desactivar para liberar cupo
            if (serviceToDelete.estatus) {
                const deactivated =
                    await deactivateServiceForDelete(serviceToDelete)
                if (!deactivated) return
            }

            // 2) Eliminar el documento del servicio
            await deleteDoc(doc(db, 'Servicios', serviceToDelete.uid_servicio))

            setServices((prev) =>
                prev.filter(
                    (service) =>
                        service.uid_servicio !== serviceToDelete.uid_servicio,
                ),
            )

            toast.push(
                <Notification title="Éxito" type="success">
                    Servicio {serviceToDelete.nombre_servicio} eliminado
                    correctamente.
                </Notification>,
            )

            setIsDeleteServiceDialogOpen(false)
            setServiceToDelete(null)
        } catch (error) {
            console.error('Error al eliminar el servicio:', error)
            toast.push(
                <Notification title="Error" type="danger">
                    Hubo un error al eliminar el servicio.
                </Notification>,
            )
        } finally {
            setIsDeletingService(false)
        }
    }

    const [isReviewsDialogOpen, setIsReviewsDialogOpen] = useState(false)
    const [selectedServiceForReviews, setSelectedServiceForReviews] =
        useState<Service | null>(null)

    const columns: ColumnDef<Service>[] = useMemo(
        () => [
            {
                header: 'Nombre del Servicio',
                accessorKey: 'nombre_servicio',
            },
            {
                header: 'Precio',
                accessorKey: 'precio',
                cell: ({ row }) => {
                    const precio = parseFloat(row.original.precio)
                    return `$${precio.toFixed(2)}`
                },
            },
            {
                header: 'Vistas',
                accessorKey: 'views_count',
                cell: ({ row }) => row.original.views_count ?? 0,
            },
            {
                header: 'Reseñas y comentarios',
                accessorKey: 'reviews_count',
                cell: ({ row }) => {
                    const reviewsCount = row.original.reviews_count ?? 0
                    const ratingAverage = row.original.rating_average ?? 0

                    return (
                        <div className="max-w-[280px]">
                            <p className="text-xs font-semibold text-gray-700">
                                {reviewsCount} reseña(s) | Promedio:{' '}
                                {ratingAverage.toFixed(1)}
                            </p>
                            <Button
                                size="xs"
                                variant="default"
                                className="mt-2"
                                onClick={() => {
                                    setSelectedServiceForReviews(row.original)
                                    setIsReviewsDialogOpen(true)
                                }}
                            >
                                Ver reseñas
                            </Button>
                        </div>
                    )
                },
            },
            {
                header: 'Estatus',
                accessorKey: 'estatus',
                cell: ({ row }) => {
                    const [estatus, setEstatus] = useState<boolean>(
                        row.original.estatus ?? false,
                    )
                    const handleStatusChange = async (val: boolean) => {
                        if (isSupportRole) {
                            toast.push(
                                <Notification
                                    title="Acción no permitida"
                                    type="warning"
                                >
                                    El rol Soporte no puede encender ni apagar
                                    servicios.
                                </Notification>,
                            )
                            return
                        }
                        // Si intenta encender el servicio, verificar que el plan esté activo y aprobado
                        if (val === true) {
                            if (subscription?.status !== 'Aprobado') {
                                toast.push(
                                    <Notification
                                        title="Plan no activo"
                                        type="warning"
                                    >
                                        No puedes encender servicios. Tu plan
                                        debe estar activo y aprobado.
                                    </Notification>,
                                )
                                return
                            }
                        }

                        try {
                            const usuarioDocRef = doc(db, 'Usuarios', path)
                            const usuarioSnapshot = await getDoc(usuarioDocRef)
                            const usuarioData = usuarioSnapshot.data()
                            const subscripcionActual =
                                usuarioData?.subscripcion_actual

                            const cantidadServiciosRaw =
                                subscripcionActual?.cantidad_servicios

                            if (
                                !subscripcionActual ||
                                cantidadServiciosRaw === undefined ||
                                cantidadServiciosRaw === null ||
                                String(cantidadServiciosRaw).trim() === ''
                            ) {
                                toast.push(
                                    <Notification
                                        title="Configuración incompleta"
                                        type="warning"
                                    >
                                        No se puede cambiar el estatus del
                                        servicio porque falta la configuración
                                        de cantidad de servicios en la
                                        suscripción.
                                    </Notification>,
                                )
                                return
                            }

                            const cantidadServiciosActual = Number(
                                cantidadServiciosRaw,
                            )
                            if (!Number.isFinite(cantidadServiciosActual)) {
                                toast.push(
                                    <Notification
                                        title="Configuración inválida"
                                        type="warning"
                                    >
                                        La cantidad de servicios de la
                                        suscripción no es válida.
                                    </Notification>,
                                )
                                return
                            }

                            const nuevaCantidadServicios = val
                                ? cantidadServiciosActual - 1
                                : cantidadServiciosActual + 1

                            if (val && nuevaCantidadServicios < 0) {
                                toast.push(
                                    <Notification
                                        title="Límite alcanzado"
                                        type="warning"
                                    >
                                        Usted ya alcanzó el número máximo de
                                        servicios activos, para activar este
                                        servico debe desactivar otro
                                    </Notification>,
                                )
                                return
                            }

                            const docRef = doc(
                                db,
                                'Servicios',
                                row.original.uid_servicio,
                            )
                            await updateDoc(docRef, { estatus: val })
                            await updateDoc(usuarioDocRef, {
                                'subscripcion_actual.cantidad_servicios':
                                    String(nuevaCantidadServicios),
                            })

                            setEstatus(val)

                            const updatedServices = services.map((service) =>
                                service.uid_servicio === row.original.uid_servicio
                                    ? { ...service, estatus: val }
                                    : service,
                            )
                            setServices(updatedServices)

                            setData((prev) =>
                                prev
                                    ? {
                                          ...prev,
                                          subscripcion_actual: {
                                              ...prev.subscripcion_actual,
                                              cantidad_servicios: String(
                                                  nuevaCantidadServicios,
                                              ),
                                          },
                                      }
                                    : prev,
                            )
                        } catch (error) {
                            console.error(
                                'Error al actualizar el estado del servicio:',
                                error,
                            )
                        }
                    }

                    return (
                        <div>
                            <Switcher
                                checked={estatus}
                                onChange={() => handleStatusChange(!estatus)}
                                disabled={isSupportRole}
                            />
                        </div>
                    )
                },
            },
            {
                header: 'Acciones',
                id: 'actions',
                cell: ({ row }) => {
                    return (
                        <div className="flex items-center gap-2">
                            {!isSupportRole ? (
                                <>
                                    <Button
                                        size="sm"
                                        variant="solid"
                                        onClick={() =>
                                            handleEditService(row.original)
                                        }
                                        className="text-blue-900 hover:bg-blue-700"
                                    >
                                        <FaEdit />
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="solid"
                                        onClick={() =>
                                            openDeleteServiceDialog(
                                                row.original,
                                            )
                                        }
                                        className="bg-red-700 hover:bg-red-800 text-white"
                                    >
                                        <FaTrash />
                                    </Button>
                                </>
                            ) : null}
                        </div>
                    )
                },
            },
        ],
        [
            subscription,
            services,
            handleEditService,
            openDeleteServiceDialog,
            isSupportRole,
        ],
    )

    const columns2: ColumnDef<Planes>[] = [
        {
            header: 'Nombre del Plan',
            accessorKey: 'nombre',
        },
        {
            header: 'Monto',
            accessorKey: 'monto',
            cell: ({ getValue }) => {
                const value = getValue() as number
                if (value === 0 || (value < 0.01 && value > -0.01)) {
                    return 'Gratis'
                }
                return value
            },
        },
        {
            header: 'Descripción',
            accessorKey: 'descripcion',
        },
        {
            header: 'Cantidad de servicios',
            accessorKey: 'cantidad_servicios',
        },
    ]
    const columns3: ColumnDef<SubscriptionHistory>[] = [
        {
            header: 'Nombre del Plan',
            accessorKey: 'nombre',
        },
        {
            header: 'Monto',
            accessorKey: 'monto',
            cell: ({ getValue }) => {
                const value = getValue() as number
                if (value === 0 || (value < 0.01 && value > -0.01)) {
                    return 'Gratuito'
                }
                return `$${value}`
            },
        },
        {
            header: 'vigencia',
            accessorKey: 'vigencia',
        },
        {
            header: 'Fecha de vencimiento',
            accessorKey: 'fecha_fin',
            sortingFn: (rowA, rowB, columnId) => {
                const a = rowA.getValue(columnId) as unknown
                const b = rowB.getValue(columnId) as unknown
                const ms = (v: unknown) => firestoreTimestampMs(v)
                return ms(a) - ms(b)
            },
            cell: ({ row }) => {
                const fecha = formatDate(row.original.fecha_fin)
                return `${fecha}`
            },
        },
    ]

    const { Tr, Th, Td, THead, TBody, Sorter } = Table

    const table = useReactTable({
        data: services, // Cambiar aquí para usar el estado de servicios
        columns,
        state: {
            sorting,
            columnFilters: filtering,
        },
        onSortingChange: setSorting,
        onColumnFiltersChange: setFiltering,
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
    })

    const table2 = useReactTable({
        data: availablePlans,
        columns: columns2,
        state: {
            sorting,
            columnFilters: filtering,
        },
        onSortingChange: setSorting,
        onColumnFiltersChange: setFiltering,
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
    })
    const table3 = useReactTable({
        data: subscripcionestable,
        columns: columns3,
        state: {
            sorting: sortingHistorialSubs,
            columnFilters: filtering,
        },
        onSortingChange: setSortingHistorialSubs,
        onColumnFiltersChange: setFiltering,
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
    })
    const [currentPage, setCurrentPage] = useState(1)
    const [rowsPerPage, setRowsPerPage] = useState(10)

    const dataservice = table.getRowModel().rows
    const totalRows = dataservice.length

    const onPaginationChange = (page: number) => {
        setCurrentPage(page)
    }

    const onRowsPerPageChange = (newRowsPerPage: number) => {
        setRowsPerPage(newRowsPerPage)
        setCurrentPage(1)
    }



    const [isMapOpen, setIsMapOpen] = useState(false) // Estado para controlar el modal del mapa
    const [isEditDrawerOpen, setIsEditDrawerOpen] = useState(false) // Estado para controlar el drawer de edición
    const [isCreateServiceDrawerOpen, setIsCreateServiceDrawerOpen] =
        useState(false)
    const [selectedService, setSelectedService] = useState<Service | null>(null) // Servicio seleccionado para editar
    const [documentModalOpen, setDocumentModalOpen] = useState(false) // Estado para controlar el modal de documentos
    const [selectedDocument, setSelectedDocument] = useState<{
        url: string
        name: string
        type: 'image' | 'pdf'
    } | null>(null) // Documento seleccionado para mostrar en el modal
    const [zoomLevel, setZoomLevel] = useState(1) // Nivel de zoom (1 = 100%)
    const [dragPosition, setDragPosition] = useState({ x: 0, y: 0 }) // Posición de arrastre
    const [isDragging, setIsDragging] = useState(false) // Si está arrastrando
    const [imageRotation, setImageRotation] = useState(0) // Rotación en grados (0, 90, 180, 270)
    const [flipHorizontal, setFlipHorizontal] = useState(false)
    const [flipVertical, setFlipVertical] = useState(false)
    const [dragStart, setDragStart] = useState({ x: 0, y: 0 }) // Posición inicial del mouse al comenzar arrastre

    const toggleMapModal = () => {
        setIsMapOpen((prev) => !prev) // Alternar la visibilidad del modal
    }

    const openDocumentModal = (
        url: string,
        name: string,
        type: 'image' | 'pdf',
    ) => {
        setSelectedDocument({ url, name, type })
        setDocumentModalOpen(true)
        setZoomLevel(1) // Resetear zoom al abrir un nuevo documento
        setDragPosition({ x: 0, y: 0 }) // Resetear posición de arrastre
        setImageRotation(0)
        setFlipHorizontal(false)
        setFlipVertical(false)
    }

    const closeDocumentModal = () => {
        setDocumentModalOpen(false)
        setSelectedDocument(null)
        setZoomLevel(1) // Resetear zoom al cerrar
        setDragPosition({ x: 0, y: 0 }) // Resetear posición de arrastre
        setIsDragging(false)
        setImageRotation(0)
        setFlipHorizontal(false)
        setFlipVertical(false)
    }

    const handleZoomIn = () => {
        setZoomLevel((prev) => Math.min(prev + 0.25, 3)) // Máximo 300%
    }

    const handleZoomOut = () => {
        setZoomLevel((prev) => Math.max(prev - 0.25, 0.5)) // Mínimo 50%
    }

    const handleZoomReset = () => {
        setZoomLevel(1)
        setDragPosition({ x: 0, y: 0 }) // Resetear posición al resetear zoom
    }

    const handleRotateRight = () => {
        setImageRotation((prev) => (prev + 90) % 360)
    }

    const handleRotateLeft = () => {
        setImageRotation((prev) => (prev - 90 + 360) % 360)
    }

    const handleFlipHorizontal = () => setFlipHorizontal((prev) => !prev)
    const handleFlipVertical = () => setFlipVertical((prev) => !prev)

    const handleWheelZoom = (e: React.WheelEvent) => {
        if (e.ctrlKey || e.metaKey) {
            e.preventDefault()
            const delta = e.deltaY > 0 ? -0.1 : 0.1
            setZoomLevel((prev) => Math.max(0.5, Math.min(3, prev + delta)))
        }
    }

    const handleMouseDown = (e: React.MouseEvent) => {
        if (zoomLevel > 1 && selectedDocument?.type === 'image') {
            setIsDragging(true)
            setDragStart({
                x: e.clientX - dragPosition.x,
                y: e.clientY - dragPosition.y,
            })
            e.preventDefault()
        }
    }

    const handleMouseMove = (e: React.MouseEvent) => {
        if (isDragging && zoomLevel > 1) {
            const newX = e.clientX - dragStart.x
            const newY = e.clientY - dragStart.y
            setDragPosition({ x: newX, y: newY })
        }
    }

    const handleMouseUp = () => {
        setIsDragging(false)
    }

    // Resetear posición cuando el zoom vuelve a 1
    useEffect(() => {
        if (zoomLevel === 1) {
            setDragPosition({ x: 0, y: 0 })
        }
    }, [zoomLevel])

    // Manejar eventos globales para el arrastre
    useEffect(() => {
        if (isDragging) {
            const handleGlobalMouseMove = (e: MouseEvent) => {
                const newX = e.clientX - dragStart.x
                const newY = e.clientY - dragStart.y
                setDragPosition({ x: newX, y: newY })
            }

            const handleGlobalMouseUp = () => {
                setIsDragging(false)
            }

            document.addEventListener('mousemove', handleGlobalMouseMove)
            document.addEventListener('mouseup', handleGlobalMouseUp)

            return () => {
                document.removeEventListener('mousemove', handleGlobalMouseMove)
                document.removeEventListener('mouseup', handleGlobalMouseUp)
            }
        }
    }, [isDragging, dragStart])

    const handleCloseEditDrawer = () => {
        setIsEditDrawerOpen(false)
        setSelectedService(null)
    }

    const handleServiceUpdated = () => {
        // Recargar los servicios después de una actualización
        getData()
    }

    const handleServiceCreated = () => {
        getData()
    }

    return (
        <Container className="min-h-screen bg-slate-50/50 pb-8 pt-2">
            {(canGoBack || cola || isAdminRole) && (
                <div className="mb-4 ml-1 flex flex-wrap items-center gap-2">
                    {canGoBack && (
                        <button
                            type="button"
                            onClick={() =>
                                enPanel && onCerrar
                                    ? onCerrar()
                                    : navigate(`${APP_PREFIX_PATH}/garages`)
                            }
                            className="flex items-center rounded-full border border-[#E3E5EE] bg-white px-4 py-2 text-sm font-semibold text-[#151D61] shadow-sm transition duration-200 hover:border-[#151D61]/40"
                        >
                            <FaArrowLeft className="mr-2" />
                            <span>Volver</span>
                        </button>
                    )}
                    {cola && (
                        <>
                            <button
                                type="button"
                                disabled={!cola.anterior}
                                onClick={() => irANegocio(cola.anterior)}
                                className="flex items-center rounded-full border border-[#E3E5EE] bg-white px-4 py-2 text-sm font-semibold text-[#151D61] shadow-sm transition duration-200 hover:border-[#151D61]/40 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                                <FaChevronLeft className="mr-2" />
                                <span>Anterior</span>
                            </button>
                            <button
                                type="button"
                                data-tour="perfil-siguiente"
                                disabled={!cola.siguiente}
                                onClick={() => irANegocio(cola.siguiente)}
                                className="flex items-center rounded-full border border-[#E3E5EE] bg-white px-4 py-2 text-sm font-semibold text-[#151D61] shadow-sm transition duration-200 hover:border-[#151D61]/40 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                                <span>Siguiente</span>
                                <FaChevronRight className="ml-2" />
                            </button>
                            <span className="text-xs text-gray-500">
                                {cola.posicion} de {cola.total}
                            </span>
                        </>
                    )}
                    {/* Solicitudes, contactos y reseñas de este negocio (filtro compartido de Actividad). */}
                    {isAdminRole && path && (
                        <button
                            type="button"
                            onClick={() =>
                                navigate(
                                    `${RUTA_SECCION.actividad}?vista=solicitudes&${PARAM_FILTRO_NEGOCIO}=${encodeURIComponent(path)}`,
                                )
                            }
                            className="ml-auto flex items-center rounded-full border border-[#E3E5EE] bg-white px-4 py-2 text-sm font-semibold text-[#151D61] shadow-sm transition duration-200 hover:border-[#151D61]/40"
                        >
                            Ver su actividad
                        </button>
                    )}
                </div>
            )}
            {/* Aqui empieza el card del taller */}
            <div className="flex flex-col gap-5 pb-8 xl:flex-row">
                <Card
                    bordered
                    bodyClass="p-0"
                    className="overflow-hidden rounded-3xl border-[#E3E5EE] shadow-sm xl:w-[380px] xl:max-w-[380px] xl:shrink-0"
                >
                    {/* Cabecera con la línea de la app: azul marino y amarillo. */}
                    <div className="bg-[#151D61] px-5 pb-5 pt-4 text-white">
                        <div className="flex justify-end gap-2">
                            {canReviewWorkshop && data && !isDeletedStatus && !isApprovedStatus && (
                                <>
                                    {/* Fase 2: Aprobar y Rechazar directos; el diálogo solo
                                        confirma (y pide el motivo al rechazar). */}
                                    <button
                                        type="button"
                                        data-tour="perfil-revisar"
                                        className={
                                            isPendingApprovalStatus
                                                ? 'rounded-full bg-[#FCC800] px-4 py-2 text-sm font-bold text-[#151D61] hover:bg-[#E6BF00]'
                                                : 'rounded-full border border-white/30 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10'
                                        }
                                        onClick={() => openWorkshopReviewModal('Aprobado')}
                                    >
                                        Aprobar
                                    </button>
                                    <button
                                        type="button"
                                        className="rounded-full border border-white/30 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10"
                                        onClick={() => openWorkshopReviewModal('Rechazado')}
                                    >
                                        Rechazar
                                    </button>
                                </>
                            )}
                            <button
                                type="button"
                                className="rounded-full border border-white/30 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10"
                                onClick={onEdit}
                            >
                                Editar
                            </button>
                        </div>
                        <div className="mt-3 flex items-center gap-4">
                            <Avatar
                                size={80}
                                shape="circle"
                                src={
                                    data?.image_perfil ||
                                    '/img/logo/logo-light-streamline.png'
                                }
                                className="shrink-0 bg-white p-1.5 shadow-lg"
                            />
                            <div className="min-w-0">
                                <h4 className="sv-sin-raya break-words text-xl font-extrabold leading-tight text-[#FCC800]">
                                    {data?.nombre || 'Nombre no disponible'}
                                </h4>
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                    {data?.status ? (
                                        <span
                                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                                isApprovedStatus
                                                    ? 'bg-[#E7F6EE] text-[#1E7F46]'
                                                    : isDeletedStatus
                                                      ? 'bg-gray-100 text-gray-600'
                                                      : isPendingApprovalStatus
                                                        ? 'bg-[#E8EAFB] text-[#000B7E]'
                                                        : 'bg-[#FFF4E0] text-[#955800]'
                                            }`}
                                        >
                                            {data.status}
                                        </span>
                                    ) : null}
                                    {subscription?.nombre ? (
                                        <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-white">
                                            Plan {subscription.nombre}
                                            {typeof diasRestantes === 'number'
                                                ? diasRestantes > 0
                                                    ? ` · ${diasRestantes} ${diasRestantes === 1 ? 'día' : 'días'}`
                                                    : diasRestantes === 0
                                                      ? ' · vence hoy'
                                                      : ' · vencido'
                                                : ''}
                                        </span>
                                    ) : null}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Datos del negocio en filas, como en la app. */}
                    <div className="px-5 py-4">
                        <dl className="divide-y divide-[#E3E5EE]">
                            {[
                                ['Correo electrónico', data?.email || 'Correo no disponible'],
                                ['Teléfono', data?.phone || 'Teléfono no disponible'],
                                ['RIF', data?.rif || 'Rif no disponible'],
                                ['Estado', data?.estado || 'Estado no disponible'],
                                ['Estatus', data?.status || 'Estatus no disponible'],
                                ['Dirección', data?.Direccion || 'Dirección no disponible'],
                            ].map(([titulo, valor]) => (
                                <div key={String(titulo)} className="py-2.5">
                                    <dt className="text-xs font-medium text-[#5B6078]">{titulo}</dt>
                                    <dd className="mt-0.5 break-words text-sm font-semibold text-[#1F2344]">
                                        {String(valor)}
                                    </dd>
                                </div>
                            ))}
                        </dl>

                        <div className="mt-3 space-y-3">
                            {data?.ubicacion ? (
                                <a
                                    href={`https://www.google.com/maps?q=${data.ubicacion.lat},${data.ubicacion.lng}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex w-full items-center justify-center rounded-full border border-[#151D61]/20 bg-[#F5F6FA] px-4 py-2.5 text-sm font-semibold text-[#151D61] transition hover:border-[#151D61]/40"
                                >
                                    Abrir mapa
                                </a>
                            ) : (
                                <p className="text-sm text-[#5B6078]">Ubicación no disponible</p>
                            )}

                            {/* Redes Sociales */}
                            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                                <span className="text-sm font-semibold text-gray-700">
                                    Redes sociales
                                </span>
                                <div className="mt-3 flex gap-2">
                                    {data?.LinkFacebook ||
                                    data?.LinkInstagram ||
                                    data?.whatsapp ||
                                    data?.LinkTiktok ? (
                                        <>
                                            {data.LinkFacebook && (
                                                <a
                                                    href={data.LinkFacebook}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    title={data.LinkFacebook} // Tooltip al pasar el mouse
                                                >
                                                    <Button
                                                        shape="circle"
                                                        size="sm"
                                                        icon={
                                                            <FaFacebookF className="text-[#1773ea]" />
                                                        }
                                                    />
                                                </a>
                                            )}
                                            {data.LinkInstagram && (
                                                <a
                                                    href={data.LinkInstagram}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    title={data.LinkInstagram} // Tooltip al pasar el mouse
                                                >
                                                    <Button
                                                        shape="circle"
                                                        size="sm"
                                                        icon={
                                                            <FaInstagram className="text-[#E1306C]" />
                                                        }
                                                    />
                                                </a>
                                            )}
                                            {data.LinkTiktok && (
                                                <a
                                                    href={data.LinkTiktok}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    title={data.LinkTiktok} // Tooltip al pasar el mouse
                                                >
                                                    <Button
                                                        shape="circle"
                                                        size="sm"
                                                        icon={
                                                            <FaTiktok className="text-black" />
                                                        }
                                                    />
                                                </a>
                                            )}
                                            {whatsappUrl(data.whatsapp) && (
                                                <a
                                                    href={whatsappUrl(
                                                        data.whatsapp,
                                                        'Hola, quiero más información sobre el servicio',
                                                    )}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    title={data.whatsapp}
                                                >
                                                    <Button
                                                        shape="circle"
                                                        size="sm"
                                                        icon={
                                                            <FaWhatsapp className="text-[#25d366]" />
                                                        }
                                                    />
                                                </a>
                                            )}
                                        </>
                                    ) : (
                                        <p className="text-gray-500">
                                            No hay redes sociales disponibles
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </Card>
                <ProfileGarageTabs
                    table={
                        table as Parameters<
                            typeof ProfileGarageTabs
                        >[0]['table']
                    }
                    table3={
                        table3 as Parameters<
                            typeof ProfileGarageTabs
                        >[0]['table3']
                    }
                    currentPage={currentPage}
                    rowsPerPage={rowsPerPage}
                    totalRows={totalRows}
                    onPaginationChange={onPaginationChange}
                    onRowsPerPageChange={onRowsPerPageChange}
                    subscription={subscription}
                    isSuscrito={isSuscrito}
                    onOpenPlansDialog={() => setDialogOpensub(true)}
                    tallerUid={path}
                    formatDate={formatDate}
                    diasRestantes={diasRestantes}
                    paymentMethods={paymentMethods}
                    paymentMethodsState={paymentMethodsState}
                    setPaymentMethodsState={setPaymentMethodsState}
                    onSavePaymentMethods={handleSavePaymentMethods}
                    data={data}
                    historicoClientes={historicoClientes}
                    openDocumentModal={openDocumentModal}
                    onOpenCreateService={
                        isSupportRole
                            ? undefined
                            : () => setIsCreateServiceDrawerOpen(true)
                    }
                />
            </div>

            <Dialog
                width={1000}
                isOpen={dialogOpensub}
                onClose={onDialogClosesub}
            >
                <div>
                    <h2 className="mb-4">Planes de suscripción</h2>
                    <div className="p-2 rounded-lg shadow">
                        <Table className="w-full rounded-lg">
                            <THead>
                                {table2.getHeaderGroups().map((headerGroup) => (
                                    <Tr key={headerGroup.id}>
                                        {headerGroup.headers.map((header) => (
                                            <Th
                                                key={header.id}
                                                colSpan={header.colSpan}
                                            >
                                                {header.isPlaceholder ? null : (
                                                    <div
                                                        className={
                                                            header.column.getCanSort()
                                                                ? 'cursor-pointer select-none'
                                                                : ''
                                                        }
                                                        onClick={header.column.getToggleSortingHandler()}
                                                    >
                                                        {flexRender(
                                                            header.column
                                                                .columnDef
                                                                .header,
                                                            header.getContext(),
                                                        )}

                                                        {header.column.getCanFilter() ? (
                                                            <input
                                                                type="text"
                                                                value={
                                                                    filtering
                                                                        .find(
                                                                            (
                                                                                filter,
                                                                            ) =>
                                                                                filter.id ===
                                                                                header.id,
                                                                        )
                                                                        ?.value?.toString() ||
                                                                    ''
                                                                }
                                                                onChange={(e) =>
                                                                    handleFilterChange(
                                                                        header.id,
                                                                        e.target
                                                                            .value,
                                                                    )
                                                                }
                                                                placeholder="Buscar"
                                                                className="mt-2 p-1 border rounded"
                                                                onClick={(e) =>
                                                                    e.stopPropagation()
                                                                }
                                                            />
                                                        ) : null}
                                                    </div>
                                                )}
                                            </Th>
                                        ))}
                                        {!isSupportRole ? <Th>Acción</Th> : null}
                                    </Tr>
                                ))}
                            </THead>
                            <TBody>
                                {table2
                                    .getRowModel()
                                    .rows.slice(
                                        (currentPage - 1) * rowsPerPage,
                                        currentPage * rowsPerPage,
                                    )
                                    .map((row) => (
                                        <Tr key={row.id}>
                                            {row
                                                .getVisibleCells()
                                                .map((cell) => (
                                                    <Td key={cell.id}>
                                                        {flexRender(
                                                            cell.column
                                                                .columnDef.cell,
                                                            cell.getContext(),
                                                        )}
                                                    </Td>
                                                ))}
                                            {!isSupportRole ? (
                                                <Td>
                                                    <button
                                                        className="bg-[#1d1e56] text-white px-4 py-2 rounded"
                                                        onClick={() =>
                                                            handleSubscribe(
                                                                row.original,
                                                            )
                                                        }
                                                    >
                                                        Suscribirse
                                                    </button>
                                                    {isAdminRole &&
                                                    !isFreePlanAmount(row.original?.monto) ? (
                                                        <button
                                                            className="ml-2 rounded border border-[#1d1e56] px-4 py-2 text-[#1d1e56]"
                                                            title="Activar este plan sin cobro, con un motivo"
                                                            onClick={() =>
                                                                abrirCortesia(row.original)
                                                            }
                                                        >
                                                            Regalar
                                                        </button>
                                                    ) : null}
                                                </Td>
                                            ) : null}
                                        </Tr>
                                    ))}
                            </TBody>
                        </Table>
                    </div>
                </div>
            </Dialog>
            <Dialog
                width={520}
                isOpen={cortesiaPlan !== null}
                onClose={cerrarCortesia}
                onRequestClose={cerrarCortesia}
            >
                <h5 className="mb-1">Regalar {cortesiaPlan?.nombre}</h5>
                <p className="mb-4 text-sm text-gray-600">
                    El negocio tendrá este plan sin pagar. Empieza hoy y reemplaza su plan
                    actual: se pierden los días que le queden. No cuenta como ingreso ni
                    como pago.
                </p>
                <p className="mb-1 text-sm font-semibold text-gray-700">Duración</p>
                <div className="mb-4 flex flex-wrap gap-2">
                    {DIAS_CORTESIA.map((d) => (
                        <button
                            key={d}
                            type="button"
                            disabled={cortesiaGuardando}
                            onClick={() => setCortesiaDias(d)}
                            className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${
                                cortesiaDias === d
                                    ? 'border-[#151D61] bg-[#151D61] text-white'
                                    : 'border-[#E3E5EE] bg-white text-[#151D61]'
                            }`}
                        >
                            {d} días
                        </button>
                    ))}
                </div>
                <p className="mb-4 text-xs text-gray-500">
                    Vence el {fechaCorta(finCortesia(new Date(), cortesiaDias))}.
                </p>
                <label className="mb-1 block text-sm font-semibold text-gray-700" htmlFor="motivo-cortesia">
                    Motivo
                </label>
                <textarea
                    id="motivo-cortesia"
                    rows={3}
                    maxLength={MOTIVO_CORTESIA_MAX}
                    disabled={cortesiaGuardando}
                    value={cortesiaMotivo}
                    onChange={(e) => setCortesiaMotivo(e.target.value)}
                    placeholder="Por ejemplo: acuerdo de lanzamiento con el taller"
                    className="w-full rounded-lg border border-gray-300 p-2 text-sm"
                />
                {cortesiaError ? (
                    <p className="mt-2 text-sm text-red-600">{cortesiaError}</p>
                ) : null}
                <div className="mt-5 flex justify-end gap-2">
                    <Button size="sm" disabled={cortesiaGuardando} onClick={cerrarCortesia}>
                        Cancelar
                    </Button>
                    <Button
                        size="sm"
                        variant="solid"
                        loading={cortesiaGuardando}
                        onClick={confirmarCortesia}
                    >
                        Activar cortesía
                    </Button>
                </div>
            </Dialog>
            <Dialog
                width={800}
                isOpen={isReviewsDialogOpen}
                onClose={() => {
                    setIsReviewsDialogOpen(false)
                    setSelectedServiceForReviews(null)
                }}
            >
                <div className="p-2">
                    <div className="rounded-xl border border-blue-100 bg-gradient-to-r from-blue-50 to-indigo-50 p-4">
                        <h5 className="text-gray-900">Reseñas del servicio</h5>
                        <p className="mt-1 text-sm text-gray-700">
                            <span className="font-semibold">Servicio:</span>{' '}
                            {selectedServiceForReviews?.nombre_servicio || 'Sin servicio'}
                        </p>
                    </div>

                    <div className="mt-4 space-y-3">
                        {selectedServiceForReviews?.latest_reviews?.length ? (
                            selectedServiceForReviews.latest_reviews.map((review, idx) => (
                                <div
                                    key={`${selectedServiceForReviews.uid_servicio}-${idx}`}
                                    className="sv-card rounded-3xl border border-gray-200 bg-white p-4 shadow-sm"
                                >
                                    <div className="flex items-center justify-between gap-3">
                                        <div>
                                            <p className="text-sm font-semibold text-gray-900">
                                                {review.usuario_nombre}
                                            </p>
                                            <p className="text-xs text-gray-500">
                                                {selectedServiceForReviews?.nombre_servicio}
                                            </p>
                                        </div>
                                        <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600">
                                            {review.fecha_texto}
                                        </span>
                                    </div>
                                    <div className="mt-2 flex items-center gap-2">
                                        <span className="text-xs font-medium text-blue-800">
                                            Puntuación: {review.puntuacion}
                                        </span>
                                        <FaStar className="text-amber-400" />
                                    </div>
                                    <p className="mt-3 rounded-lg bg-gray-50 p-3 text-sm leading-relaxed text-gray-700">
                                        {review.comentario}
                                    </p>
                                </div>
                            ))
                        ) : (
                            <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-6 text-center">
                                <p className="text-sm text-gray-500">
                                    Este servicio no tiene reseñas registradas.
                                </p>
                            </div>
                        )}
                    </div>
                </div>
            </Dialog>

            <Dialog
                isOpen={reviewDecisionModalOpen}
                onClose={closeWorkshopReviewModal}
                onRequestClose={closeWorkshopReviewModal}
                width={560}
            >
                {revisionTerminada ? (
                    <>
                        <div className="p-6">
                            <h5 className="text-lg font-semibold text-gray-900">
                                {revisionTerminada === 'Aprobado'
                                    ? 'Taller aprobado'
                                    : 'Taller rechazado'}
                            </h5>
                            <p className="mt-1 text-sm text-gray-600">
                                {revisionTerminada === 'Aprobado'
                                    ? 'Se activaron sus servicios y su plan, y se le avisó por correo.'
                                    : 'Se guardó el motivo y se le avisó por correo.'}{' '}
                                ¿Pasas al siguiente negocio de la lista?
                            </p>
                        </div>
                        <div className="flex justify-end gap-2 rounded-b-lg border-t bg-gray-50 px-6 py-3">
                            <Button size="sm" onClick={closeWorkshopReviewModal}>
                                Quedarme aquí
                            </Button>
                            <Button
                                size="sm"
                                variant="solid"
                                onClick={() => {
                                    closeWorkshopReviewModal()
                                    irANegocio(cola?.siguiente ?? null)
                                }}
                            >
                                Ir al siguiente
                            </Button>
                        </div>
                    </>
                ) : (
                <>
                <div className="p-6">
                    <h5 className="text-lg font-semibold text-gray-900">
                        {reviewAction === 'Aprobado'
                            ? `¿Aprobar ${data?.nombre || 'este negocio'}?`
                            : reviewAction === 'Rechazado'
                              ? `¿Rechazar ${data?.nombre || 'este negocio'}?`
                              : 'Revisión del taller'}
                    </h5>
                    <p className="mt-1 text-sm text-gray-600">
                        {reviewAction === 'Aprobado'
                            ? 'Se activan sus servicios y su plan, y se le avisa por correo y en la app.'
                            : reviewAction === 'Rechazado'
                              ? 'Se le avisa por correo con el motivo para que lo corrija.'
                              : 'Selecciona si deseas aprobar o rechazar este taller.'}
                    </p>

                    <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <button
                            type="button"
                            className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${
                                reviewAction === 'Aprobado'
                                    ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                                    : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                            } disabled:cursor-not-allowed disabled:opacity-40`}
                            disabled={isApprovedStatus}
                            title={
                                isApprovedStatus
                                    ? 'Este taller ya está aprobado'
                                    : undefined
                            }
                            onClick={() => setReviewAction('Aprobado')}
                        >
                            Aprobar
                        </button>
                        <button
                            type="button"
                            className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${
                                reviewAction === 'Rechazado'
                                    ? 'border-rose-600 bg-rose-50 text-rose-700'
                                    : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                            }`}
                            onClick={() => setReviewAction('Rechazado')}
                        >
                            Rechazar
                        </button>
                    </div>

                    {reviewAction === 'Rechazado' && (
                        <div className="mt-4">
                            <label className="text-sm font-semibold text-gray-700">
                                Motivo del rechazo
                            </label>
                            <textarea
                                className="mt-2 min-h-[120px] w-full rounded-lg border border-gray-300 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
                                placeholder="Explica por qué se rechaza el taller..."
                                value={reviewReason}
                                onChange={(e) => setReviewReason(e.target.value)}
                            />
                        </div>
                    )}
                </div>

                <div className="flex justify-end gap-2 rounded-b-lg border-t bg-gray-50 px-6 py-3">
                    <Button
                        size="sm"
                        onClick={closeWorkshopReviewModal}
                        disabled={isSubmittingReview}
                    >
                        Cancelar
                    </Button>
                    <Button
                        size="sm"
                        variant="solid"
                        loading={isSubmittingReview}
                        onClick={handleWorkshopReviewSubmit}
                    >
                        {reviewAction === 'Aprobado'
                            ? 'Sí, aprobar'
                            : reviewAction === 'Rechazado'
                              ? 'Sí, rechazar'
                              : 'Guardar decisión'}
                    </Button>
                </div>
                </>
                )}
            </Dialog>

            {editModalOpen && (
                <ConfirmDialog
                    isOpen={editModalOpen}
                    title="Editar Negocio"
                    width={780}
                    height="85vh"
                    confirmButtonColor="blue-600"
                    onClose={() => setEditModalOpen(false)}
                    onRequestClose={() => setEditModalOpen(false)}
                    onCancel={() => setEditModalOpen(false)}
                    onConfirm={handleEditSave}
                >
                    <div className="max-h-[calc(85vh-11rem)] overflow-y-auto pr-2">
                        <div className="mt-2 flex justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-gray-50 px-6 py-10">
                            <div className="text-center">
                                {!formData.image_perfil &&
                                !formData.newLogoFile ? (
                                    <FaCamera
                                        className="mx-auto h-12 w-12 text-gray-300"
                                        aria-hidden="true"
                                    />
                                ) : (
                                    <div>
                                        <img
                                            src={
                                                formData.newLogoFile
                                                    ? URL.createObjectURL(
                                                          formData.newLogoFile,
                                                      )
                                                    : formData.image_perfil
                                            }
                                            alt="Preview Logo"
                                            className="mx-auto h-32 w-32 object-cover"
                                        />
                                        <button
                                            onClick={() =>
                                                setFormData((prev) => ({
                                                    ...prev,
                                                    newLogoFile: null,
                                                    image_perfil: '',
                                                }))
                                            }
                                            className="mt-2 text-red-500 hover:text-red-700"
                                        >
                                            Quitar Logo
                                        </button>
                                    </div>
                                )}
                                <div className="mt-4 flex text-sm leading-6 text-gray-600 justify-center">
                                    <label
                                        htmlFor="logo-upload"
                                        className="relative cursor-pointer rounded-md bg-white font-semibold text-indigo-600 focus-within:outline-none focus-within:ring-2 focus-within:ring-indigo-600 focus-within:ring-offset-2 hover:text-indigo-500 flex justify-center items-center"
                                    >
                                        <span>
                                            {formData.newLogoFile
                                                ? 'Cambiar Logo'
                                                : 'Seleccionar Logo'}
                                        </span>
                                        <input
                                            id="logo-upload"
                                            name="logo-upload"
                                            type="file"
                                            accept="image/*"
                                            className="sr-only"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0]
                                                setFormData((prev) => ({
                                                    ...prev,
                                                    newLogoFile: file || null, // Actualiza el archivo o lo establece como null
                                                }))
                                            }}
                                        />
                                    </label>
                                </div>
                            </div>
                        </div>

                        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                            <label className="block">
                                <span className="text-gray-700 font-semibold">
                                    Nombre
                                </span>
                                <input
                                    className="w-full mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring focus:ring-blue-200"
                                    placeholder="Nombre"
                                    name="nombre"
                                    value={formData.nombre}
                                    onChange={handleEditChange}
                                />
                            </label>
                            <label className="block">
                                <span className="text-gray-700 font-semibold">
                                    Correo Electrónico
                                </span>
                                <input
                                    className="w-full mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring focus:ring-blue-200"
                                    placeholder="Correo Electrónico"
                                    disabled
                                    name="email"
                                    value={formData.email}
                                    onChange={handleEditChange}
                                />
                            </label>
                            <label className="block">
                                <span className="text-gray-700 font-semibold">
                                    Teléfono
                                </span>
                                <input
                                    className="w-full mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring focus:ring-blue-200"
                                    placeholder="Teléfono"
                                    name="phone"
                                    value={formData.phone}
                                    onChange={handleEditChange}
                                    onKeyDown={(
                                        e: React.KeyboardEvent<HTMLInputElement>,
                                    ) => {
                                        // Prevenir escribir 0 al principio
                                        if (
                                            e.currentTarget.value === '' &&
                                            e.key === '0'
                                        ) {
                                            e.preventDefault()
                                        }
                                    }}
                                    onInput={(
                                        e: React.FormEvent<HTMLInputElement>,
                                    ) => {
                                        // Remover 0 al principio si se pega texto
                                        const target =
                                            e.target as HTMLInputElement
                                        const value = target.value.replace(
                                            /^0+/,
                                            '',
                                        )
                                        if (value !== target.value) {
                                            setFormData((prev) => ({
                                                ...prev,
                                                phone: value,
                                            }))
                                        }
                                    }}
                                />
                            </label>
                            <label className="block">
                                <span className="text-gray-700 font-semibold">
                                    WhatsApp
                                </span>
                                <input
                                    className="w-full mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring focus:ring-blue-200"
                                    placeholder="WhatsApp"
                                    name="whatsapp"
                                    value={formData.whatsapp}
                                    onChange={handleEditChange}
                                    onKeyDown={(
                                        e: React.KeyboardEvent<HTMLInputElement>,
                                    ) => {
                                        // Prevenir escribir 0 al principio
                                        if (
                                            e.currentTarget.value === '' &&
                                            e.key === '0'
                                        ) {
                                            e.preventDefault()
                                        }
                                    }}
                                    onInput={(
                                        e: React.FormEvent<HTMLInputElement>,
                                    ) => {
                                        // Remover 0 al principio si se pega texto
                                        const target =
                                            e.target as HTMLInputElement
                                        const value = target.value.replace(
                                            /^0+/,
                                            '',
                                        )
                                        if (value !== target.value) {
                                            setFormData((prev) => ({
                                                ...prev,
                                                whatsapp: value,
                                            }))
                                        }
                                    }}
                                />
                            </label>
                            <label className="flex flex-col">
                                <span className="font-semibold text-gray-700">
                                    RIF:
                                </span>
                                <div className="flex items-center mt-1">
                                    <select
                                        value={getPrefixedDocumentPrefix(
                                            formData.rif,
                                            'J',
                                        )}
                                        onChange={(e) =>
                                            setFormData((prev: any) => ({
                                                ...prev,
                                                rif: formatPrefixedDocumentId(
                                                    e.target.value,
                                                    getPrefixedDocumentNumber(
                                                        prev?.rif,
                                                        'J',
                                                    ),
                                                ),
                                            }))
                                        }
                                        className="mx-2 p-3 border border-gray-300 rounded-l-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-200"
                                    >
                                        <option value="J">J-</option>
                                        <option value="V">V-</option>
                                        <option value="E">E-</option>
                                        <option value="C">C-</option>
                                        <option value="G">G-</option>
                                        <option value="P">P-</option>
                                    </select>
                                    <input
                                        disabled
                                        type="text"
                                        inputMode="numeric"
                                        maxLength={9}
                                        value={getPrefixedDocumentNumber(
                                            formData.rif,
                                            'J',
                                        )}
                                        onChange={(e) =>
                                            setFormData((prev: any) => ({
                                                ...prev,
                                                rif: formatPrefixedDocumentId(
                                                    getPrefixedDocumentPrefix(
                                                        prev?.rif,
                                                        'J',
                                                    ),
                                                    e.target.value,
                                                ),
                                            }))
                                        }
                                        className="p-3 border border-gray-300 rounded-r-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-200 mx-2 w-full"
                                    />
                                </div>
                            </label>

                            {/* Estado */}
                            <label className="flex flex-col">
                                <span className="font-semibold text-gray-700">
                                    Estado:
                                </span>
                                <select
                                    name="estado"
                                    value={formData.estado}
                                    onChange={handleEditChange} // Asegúrate de tener esta función para manejar el cambio
                                    className="mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-200"
                                >
                                    <option value="">
                                        Seleccione un Estado
                                    </option>
                                    {[
                                        'Amazonas',
                                        'Anzoátegui',
                                        'Apure',
                                        'Aragua',
                                        'Barinas',
                                        'Bolívar',
                                        'Carabobo',
                                        'Cojedes',
                                        'Delta Amacuro',
                                        'Distrito Capital',
                                        'Falcón',
                                        'Guárico',
                                        'Lara',
                                        'La Guaira',
                                        'Mérida',
                                        'Miranda',
                                        'Monagas',
                                        'Nueva Esparta',
                                        'Portuguesa',
                                        'Sucre',
                                        'Táchira',
                                        'Trujillo',
                                        'Yaracuy',
                                        'Zulia',
                                    ].map((estado) => (
                                        <option key={estado} value={estado}>
                                            {estado}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="block md:col-span-2">
                                <span className="text-gray-700 font-semibold">
                                    Dirección
                                </span>
                                <input
                                    className="w-full mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring focus:ring-blue-200"
                                    placeholder=""
                                    name="Direccion"
                                    value={formData.Direccion}
                                    onChange={handleEditChange}
                                />
                            </label>
                            <label className="block md:col-span-2">
                                <span className="text-gray-700 font-semibold">
                                    Mapa
                                </span>
                                <button
                                    type="button"
                                    className="w-full mt-1 p-3 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 focus:outline-none focus:ring focus:ring-blue-300"
                                    onClick={toggleMapModal} // Abre el modal al hacer clic
                                >
                                    Abrir Mapa
                                </button>
                            </label>

                            {/* Modal para el mapa */}
                            {isMapOpen && (
                                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
                                    <div className="w-full max-w-3xl rounded-xl bg-white p-6 shadow-lg">
                                        <div className="flex justify-between items-center mb-4">
                                            <h2 className="text-lg font-semibold text-gray-800">
                                                Editar ubicación
                                            </h2>
                                            <button
                                                className="text-gray-600 hover:text-gray-800 focus:outline-none"
                                                onClick={toggleMapModal} // Cierra el modal
                                            >
                                                ✖
                                            </button>
                                        </div>
                                        {/* Componente del mapa */}
                                        <MapsEdit
                                            initialLocation={{
                                                lat: formData.ubicacion.lat,
                                                lng: formData.ubicacion.lng,
                                            }}
                                            onLocationChange={(newLocation) =>
                                                setFormData((prev) => ({
                                                    ...prev,
                                                    ubicacion: newLocation, // Actualiza la ubicación en el formulario
                                                }))
                                            }
                                        />
                                        <div className="flex justify-end mt-4">
                                            <button
                                                type="button"
                                                className="px-4 py-2 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 focus:outline-none focus:ring focus:ring-blue-300"
                                                onClick={toggleMapModal} // Guarda y cierra el modal
                                            >
                                                Guardar
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )}
                            <div className="block">
                                <span className="text-gray-700 font-semibold">
                                    Estatus
                                </span>
                                <p className="w-full mt-1 p-3 border border-gray-200 bg-gray-50 rounded-lg text-gray-700">
                                    {dataOrigin?.status || 'Sin estatus'}
                                </p>
                                <p className="mt-1 text-xs text-gray-500">
                                    Para aprobar o rechazar usa «Revisar
                                    taller».
                                </p>
                            </div>
                            {/* URL de Facebook */}
                            <label className="block">
                                <span className="text-gray-700 font-semibold">
                                    Facebook
                                </span>
                                <input
                                    className="w-full mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring focus:ring-blue-200"
                                    placeholder="URL de Facebook"
                                    name="LinkFacebook"
                                    value={formData.LinkFacebook}
                                    onChange={(e) =>
                                        handleUrlChange(e, 'facebook')
                                    }
                                />
                                {urlErrors.facebook && (
                                    <span className="text-red-500 text-sm">
                                        {urlErrors.facebook}
                                    </span>
                                )}
                            </label>

                            {/* URL de Instagram */}
                            <label className="block">
                                <span className="text-gray-700 font-semibold">
                                    Instagram
                                </span>
                                <input
                                    className="w-full mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring focus:ring-blue-200"
                                    placeholder="URL de Instagram"
                                    name="LinkInstagram"
                                    value={formData.LinkInstagram}
                                    onChange={(e) =>
                                        handleUrlChange(e, 'instagram')
                                    }
                                />
                                {urlErrors.instagram && (
                                    <span className="text-red-500 text-sm">
                                        {urlErrors.instagram}
                                    </span>
                                )}
                            </label>

                            {/* URL de TikTok */}
                            <label className="block">
                                <span className="text-gray-700 font-semibold">
                                    TikTok
                                </span>
                                <input
                                    className="w-full mt-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring focus:ring-blue-200"
                                    placeholder="URL de TikTok"
                                    name="LinkTiktok"
                                    value={formData.LinkTiktok}
                                    onChange={(e) =>
                                        handleUrlChange(e, 'tiktok')
                                    }
                                />
                                {urlErrors.tiktok && (
                                    <span className="text-red-500 text-sm">
                                        {urlErrors.tiktok}
                                    </span>
                                )}
                            </label>
                        </div>

                        {/* Campos de documentos */}
                        <div className="border-t pt-4 mt-4 col-span-2">
                            <h3 className="text-lg font-semibold text-gray-700 mb-4">
                                Documentos
                            </h3>

                            {/* RIF ID Fiscal */}
                            <div className="mb-4">
                                <label className="block font-semibold text-gray-700 mb-2">
                                    RIF ID Fiscal:{' '}
                                    <span className="text-red-500">*</span>
                                </label>
                                {!formData.rifIdFiscal_file &&
                                !formData.rifIdFiscal ? (
                                    <div className="relative">
                                        <input
                                            type="file"
                                            accept="image/jpeg,image/jpg,image/png,image/webp,.pdf"
                                            id="rifIdFiscal-upload"
                                            className="sr-only"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0]
                                                if (file) {
                                                    setFormData((prev) => ({
                                                        ...prev,
                                                        rifIdFiscal_file: file,
                                                    }))
                                                }
                                            }}
                                        />
                                        <label
                                            htmlFor="rifIdFiscal-upload"
                                            className="flex flex-col items-center justify-center w-full h-24 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 hover:border-blue-400 transition-colors duration-200"
                                        >
                                            <div className="flex flex-col items-center justify-center pt-2">
                                                <FaFileUpload className="w-8 h-8 text-gray-400 mb-2" />
                                                <p className="text-sm text-gray-600">
                                                    <span className="font-semibold text-blue-600 hover:text-blue-700">
                                                        Click para subir
                                                    </span>{' '}
                                                    o arrastra aquí
                                                </p>
                                                <p className="text-xs text-gray-500 mt-1">
                                                    Imágenes o PDF
                                                </p>
                                            </div>
                                        </label>
                                    </div>
                                ) : (
                                    <div className="flex items-center justify-between p-3 bg-green-50 border border-green-200 rounded-lg">
                                        <div className="flex items-center gap-3 flex-1">
                                            {formData.rifIdFiscal_file ? (
                                                (
                                                    formData.rifIdFiscal_file as File
                                                ).type.includes('pdf') ? (
                                                    <FaFilePdf className="w-6 h-6 text-red-500" />
                                                ) : (
                                                    <FaImage className="w-6 h-6 text-blue-500" />
                                                )
                                            ) : formData.rifIdFiscal?.includes(
                                                  '.pdf',
                                              ) ? (
                                                <FaFilePdf className="w-6 h-6 text-red-500" />
                                            ) : (
                                                <FaImage className="w-6 h-6 text-blue-500" />
                                            )}
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-medium text-gray-900 truncate">
                                                    {formData.rifIdFiscal_file
                                                        ? (
                                                              formData.rifIdFiscal_file as File
                                                          ).name
                                                        : getFileNameFromUrl(
                                                              formData.rifIdFiscal,
                                                          )}
                                                </p>
                                                {formData.rifIdFiscal_file && (
                                                    <p className="text-xs text-gray-500">
                                                        {(
                                                            (
                                                                formData.rifIdFiscal_file as File
                                                            ).size / 1024
                                                        ).toFixed(2)}{' '}
                                                        KB
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setFormData((prev) => ({
                                                    ...prev,
                                                    rifIdFiscal_file: null,
                                                    rifIdFiscal: '',
                                                }))
                                            }
                                            className="ml-2 p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                                        >
                                            <FaTimes className="w-5 h-5" />
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* Permisos de Operación */}
                            <div className="mb-4">
                                <label className="block font-semibold text-gray-700 mb-2">
                                    Permisos de Operación:
                                </label>
                                {!formData.permisoOperacion_file &&
                                !formData.permisoOperacion ? (
                                    <div className="relative">
                                        <input
                                            type="file"
                                            accept="image/jpeg,image/jpg,image/png,image/webp,.pdf"
                                            id="permisoOperacion-upload"
                                            className="sr-only"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0]
                                                if (file) {
                                                    setFormData((prev) => ({
                                                        ...prev,
                                                        permisoOperacion_file:
                                                            file,
                                                    }))
                                                }
                                            }}
                                        />
                                        <label
                                            htmlFor="permisoOperacion-upload"
                                            className="flex flex-col items-center justify-center w-full h-24 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 hover:border-blue-400 transition-colors duration-200"
                                        >
                                            <div className="flex flex-col items-center justify-center pt-2">
                                                <FaFileUpload className="w-8 h-8 text-gray-400 mb-2" />
                                                <p className="text-sm text-gray-600">
                                                    <span className="font-semibold text-blue-600 hover:text-blue-700">
                                                        Click para subir
                                                    </span>{' '}
                                                    o arrastra aquí
                                                </p>
                                                <p className="text-xs text-gray-500 mt-1">
                                                    Imágenes o PDF
                                                </p>
                                            </div>
                                        </label>
                                    </div>
                                ) : (
                                    <div className="flex items-center justify-between p-3 bg-green-50 border border-green-200 rounded-lg">
                                        <div className="flex items-center gap-3 flex-1">
                                            {formData.permisoOperacion_file ? (
                                                (
                                                    formData.permisoOperacion_file as File
                                                ).type.includes('pdf') ? (
                                                    <FaFilePdf className="w-6 h-6 text-red-500" />
                                                ) : (
                                                    <FaImage className="w-6 h-6 text-blue-500" />
                                                )
                                            ) : formData.permisoOperacion?.includes(
                                                  '.pdf',
                                              ) ? (
                                                <FaFilePdf className="w-6 h-6 text-red-500" />
                                            ) : (
                                                <FaImage className="w-6 h-6 text-blue-500" />
                                            )}
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-medium text-gray-900 truncate">
                                                    {formData.permisoOperacion_file
                                                        ? (
                                                              formData.permisoOperacion_file as File
                                                          ).name
                                                        : getFileNameFromUrl(
                                                              formData.permisoOperacion,
                                                          )}
                                                </p>
                                                {formData.permisoOperacion_file && (
                                                    <p className="text-xs text-gray-500">
                                                        {(
                                                            (
                                                                formData.permisoOperacion_file as File
                                                            ).size / 1024
                                                        ).toFixed(2)}{' '}
                                                        KB
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setFormData((prev) => ({
                                                    ...prev,
                                                    permisoOperacion_file: null,
                                                    permisoOperacion: '',
                                                }))
                                            }
                                            className="ml-2 p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                                        >
                                            <FaTimes className="w-5 h-5" />
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* Logotipo Negocio */}
                            <div className="mb-4">
                                <label className="block font-semibold text-gray-700 mb-2">
                                    Logotipo Negocio:
                                </label>
                                {!formData.logotipoNegocio_file &&
                                !formData.logotipoNegocio ? (
                                    <div className="relative">
                                        <input
                                            type="file"
                                            accept="image/jpeg,image/jpg,image/png,image/webp"
                                            id="logotipoNegocio-upload"
                                            className="sr-only"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0]
                                                if (file) {
                                                    setFormData((prev) => ({
                                                        ...prev,
                                                        logotipoNegocio_file:
                                                            file,
                                                    }))
                                                }
                                            }}
                                        />
                                        <label
                                            htmlFor="logotipoNegocio-upload"
                                            className="flex flex-col items-center justify-center w-full h-24 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 hover:border-blue-400 transition-colors duration-200"
                                        >
                                            <div className="flex flex-col items-center justify-center pt-2">
                                                <FaImage className="w-8 h-8 text-gray-400 mb-2" />
                                                <p className="text-sm text-gray-600">
                                                    <span className="font-semibold text-blue-600 hover:text-blue-700">
                                                        Click para subir
                                                    </span>{' '}
                                                    o arrastra aquí
                                                </p>
                                                <p className="text-xs text-gray-500 mt-1">
                                                    Solo imágenes
                                                </p>
                                            </div>
                                        </label>
                                    </div>
                                ) : (
                                    <div className="flex items-center justify-between p-3 bg-green-50 border border-green-200 rounded-lg">
                                        <div className="flex items-center gap-3 flex-1">
                                            <FaImage className="w-6 h-6 text-blue-500" />
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-medium text-gray-900 truncate">
                                                    {formData.logotipoNegocio_file
                                                        ? (
                                                              formData.logotipoNegocio_file as File
                                                          ).name
                                                        : getFileNameFromUrl(
                                                              formData.logotipoNegocio,
                                                          )}
                                                </p>
                                                {formData.logotipoNegocio_file && (
                                                    <p className="text-xs text-gray-500">
                                                        {(
                                                            (
                                                                formData.logotipoNegocio_file as File
                                                            ).size / 1024
                                                        ).toFixed(2)}{' '}
                                                        KB
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setFormData((prev) => ({
                                                    ...prev,
                                                    logotipoNegocio_file: null,
                                                    logotipoNegocio: '',
                                                }))
                                            }
                                            className="ml-2 p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                                        >
                                            <FaTimes className="w-5 h-5" />
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* Foto Frente Taller */}
                            <div className="mb-4">
                                <label className="block font-semibold text-gray-700 mb-2">
                                    Foto Frente Negocio:{' '}
                                    <span className="text-red-500">*</span>
                                </label>
                                {!formData.fotoFrenteTaller_file &&
                                !formData.fotoFrenteTaller ? (
                                    <div className="relative">
                                        <input
                                            type="file"
                                            accept="image/jpeg,image/jpg,image/png,image/webp"
                                            id="fotoFrenteTaller-upload"
                                            className="sr-only"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0]
                                                if (file) {
                                                    setFormData((prev) => ({
                                                        ...prev,
                                                        fotoFrenteTaller_file:
                                                            file,
                                                    }))
                                                }
                                            }}
                                        />
                                        <label
                                            htmlFor="fotoFrenteTaller-upload"
                                            className="flex flex-col items-center justify-center w-full h-24 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 hover:border-blue-400 transition-colors duration-200"
                                        >
                                            <div className="flex flex-col items-center justify-center pt-2">
                                                <FaCamera className="w-8 h-8 text-gray-400 mb-2" />
                                                <p className="text-sm text-gray-600">
                                                    <span className="font-semibold text-blue-600 hover:text-blue-700">
                                                        Click para subir
                                                    </span>{' '}
                                                    o arrastra aquí
                                                </p>
                                                <p className="text-xs text-gray-500 mt-1">
                                                    Solo imágenes
                                                </p>
                                            </div>
                                        </label>
                                    </div>
                                ) : (
                                    <div className="flex items-center justify-between p-3 bg-green-50 border border-green-200 rounded-lg">
                                        <div className="flex items-center gap-3 flex-1">
                                            <FaImage className="w-6 h-6 text-blue-500" />
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-medium text-gray-900 truncate">
                                                    {formData.fotoFrenteTaller_file
                                                        ? (
                                                              formData.fotoFrenteTaller_file as File
                                                          ).name
                                                        : getFileNameFromUrl(
                                                              formData.fotoFrenteTaller,
                                                          )}
                                                </p>
                                                {formData.fotoFrenteTaller_file && (
                                                    <p className="text-xs text-gray-500">
                                                        {(
                                                            (
                                                                formData.fotoFrenteTaller_file as File
                                                            ).size / 1024
                                                        ).toFixed(2)}{' '}
                                                        KB
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setFormData((prev) => ({
                                                    ...prev,
                                                    fotoFrenteTaller_file: null,
                                                    fotoFrenteTaller: '',
                                                }))
                                            }
                                            className="ml-2 p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                                        >
                                            <FaTimes className="w-5 h-5" />
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* Foto Interna Taller */}
                            <div className="mb-4">
                                <label className="block font-semibold text-gray-700 mb-2">
                                    Foto Interna Negocio:{' '}
                                    <span className="text-red-500">*</span>
                                </label>
                                {!formData.fotoInternaTaller_file &&
                                !formData.fotoInternaTaller ? (
                                    <div className="relative">
                                        <input
                                            type="file"
                                            accept="image/jpeg,image/jpg,image/png,image/webp"
                                            id="fotoInternaTaller-upload"
                                            className="sr-only"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0]
                                                if (file) {
                                                    setFormData((prev) => ({
                                                        ...prev,
                                                        fotoInternaTaller_file:
                                                            file,
                                                    }))
                                                }
                                            }}
                                        />
                                        <label
                                            htmlFor="fotoInternaTaller-upload"
                                            className="flex flex-col items-center justify-center w-full h-24 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 hover:border-blue-400 transition-colors duration-200"
                                        >
                                            <div className="flex flex-col items-center justify-center pt-2">
                                                <FaCamera className="w-8 h-8 text-gray-400 mb-2" />
                                                <p className="text-sm text-gray-600">
                                                    <span className="font-semibold text-blue-600 hover:text-blue-700">
                                                        Click para subir
                                                    </span>{' '}
                                                    o arrastra aquí
                                                </p>
                                                <p className="text-xs text-gray-500 mt-1">
                                                    Solo imágenes
                                                </p>
                                            </div>
                                        </label>
                                    </div>
                                ) : (
                                    <div className="flex items-center justify-between p-3 bg-green-50 border border-green-200 rounded-lg">
                                        <div className="flex items-center gap-3 flex-1">
                                            <FaImage className="w-6 h-6 text-blue-500" />
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-medium text-gray-900 truncate">
                                                    {formData.fotoInternaTaller_file
                                                        ? (
                                                              formData.fotoInternaTaller_file as File
                                                          ).name
                                                        : getFileNameFromUrl(
                                                              formData.fotoInternaTaller,
                                                          )}
                                                </p>
                                                {formData.fotoInternaTaller_file && (
                                                    <p className="text-xs text-gray-500">
                                                        {(
                                                            (
                                                                formData.fotoInternaTaller_file as File
                                                            ).size / 1024
                                                        ).toFixed(2)}{' '}
                                                        KB
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setFormData((prev) => ({
                                                    ...prev,
                                                    fotoInternaTaller_file:
                                                        null,
                                                    fotoInternaTaller: '',
                                                }))
                                            }
                                            className="ml-2 p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                                        >
                                            <FaTimes className="w-5 h-5" />
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </ConfirmDialog>
            )}

            <ConfirmDialog
                isOpen={isDeleteServiceDialogOpen}
                type="danger"
                title="Eliminar servicio"
                confirmText="Eliminar"
                confirmButtonColor="red-600"
                cancelText="Cancelar"
                onClose={closeDeleteServiceDialog}
                onRequestClose={closeDeleteServiceDialog}
                onCancel={closeDeleteServiceDialog}
                onConfirm={handleDeleteService}
            >
                <p>
                    ¿Estás seguro de que deseas eliminar el servicio{' '}
                    <strong>{serviceToDelete?.nombre_servicio}</strong>?
                    {serviceToDelete?.estatus
                        ? ' Primero se desactivará para liberar el cupo del plan y luego se eliminará.'
                        : ''}
                </p>
                {isDeletingService ? (
                    <p className="mt-2 text-sm text-gray-500">
                        Procesando eliminación...
                    </p>
                ) : null}
            </ConfirmDialog>

            {/* Drawer para editar servicio */}
            <EditServiceDrawer
                isOpen={isEditDrawerOpen}
                onClose={handleCloseEditDrawer}
                service={selectedService}
                onServiceUpdated={handleServiceUpdated}
            />

            <CreateServiceDrawer
                isOpen={isCreateServiceDrawerOpen}
                onClose={() => setIsCreateServiceDrawerOpen(false)}
                tallerUid={path}
                tallerName={(data as any)?.nombre ?? ''}
                onServiceCreated={handleServiceCreated}
            />

            {/* Modal para visualizar documentos */}
            {documentModalOpen && selectedDocument && (
                <div
                    className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50"
                    onClick={closeDocumentModal}
                >
                    <div
                        className="bg-white rounded-lg shadow-2xl max-w-6xl w-full mx-4 max-h-[90vh] overflow-hidden flex flex-col"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex justify-between items-center p-4 border-b">
                            <h2 className="text-xl font-semibold text-gray-800">
                                {selectedDocument.name}
                            </h2>
                            <div className="flex items-center gap-2">
                                {/* Controles de zoom */}
                                <div className="flex items-center gap-2 mr-4 border-r pr-4">
                                    <button
                                        onClick={handleZoomOut}
                                        disabled={zoomLevel <= 0.5}
                                        className="p-2 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                        title="Alejar (Ctrl + Rueda del mouse)"
                                    >
                                        <FaSearchMinus className="w-5 h-5" />
                                    </button>
                                    <span className="text-sm font-medium text-gray-700 min-w-[60px] text-center">
                                        {Math.round(zoomLevel * 100)}%
                                    </span>
                                    <button
                                        onClick={handleZoomIn}
                                        disabled={zoomLevel >= 3}
                                        className="p-2 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                        title="Acercar (Ctrl + Rueda del mouse)"
                                    >
                                        <FaSearchPlus className="w-5 h-5" />
                                    </button>
                                    <button
                                        onClick={handleZoomReset}
                                        className="p-2 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-md transition-colors"
                                        title="Restablecer zoom"
                                    >
                                        <FaExpand className="w-5 h-5" />
                                    </button>
                                </div>
                                {/* Controles de rotar/voltear (solo para imágenes) */}
                                {selectedDocument.type === 'image' && (
                                    <div className="flex items-center gap-2 mr-4 border-r pr-4">
                                        <button
                                            onClick={handleRotateLeft}
                                            className="p-2 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-md transition-colors"
                                            title="Rotar 90° a la izquierda"
                                        >
                                            <FaUndo className="w-5 h-5" />
                                        </button>
                                        <button
                                            onClick={handleRotateRight}
                                            className="p-2 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-md transition-colors"
                                            title="Rotar 90° a la derecha"
                                        >
                                            <FaRedo className="w-5 h-5" />
                                        </button>
                                        <button
                                            onClick={handleFlipHorizontal}
                                            className={`p-2 rounded-md transition-colors ${
                                                flipHorizontal
                                                    ? 'bg-gray-200 text-gray-800'
                                                    : 'text-gray-600 hover:text-gray-800 hover:bg-gray-100'
                                            }`}
                                            title="Voltear horizontal"
                                        >
                                            <FaArrowsAltH className="w-5 h-5" />
                                        </button>
                                        <button
                                            onClick={handleFlipVertical}
                                            className={`p-2 rounded-md transition-colors ${
                                                flipVertical
                                                    ? 'bg-gray-200 text-gray-800'
                                                    : 'text-gray-600 hover:text-gray-800 hover:bg-gray-100'
                                            }`}
                                            title="Voltear vertical"
                                        >
                                            <FaArrowsAltV className="w-5 h-5" />
                                        </button>
                                    </div>
                                )}
                                <button
                                    onClick={closeDocumentModal}
                                    className="text-gray-500 hover:text-gray-700 focus:outline-none transition-colors"
                                >
                                    <FaTimes className="w-6 h-6" />
                                </button>
                            </div>
                        </div>
                        <div
                            className="flex-1 overflow-hidden p-4 bg-gray-100 flex items-center justify-center relative"
                            onWheel={handleWheelZoom}
                        >
                            {selectedDocument.type === 'pdf' ? (
                                <div
                                    style={{
                                        transform: `scale(${zoomLevel})`,
                                        transformOrigin: 'center center',
                                        transition:
                                            zoomLevel === 1
                                                ? 'transform 0.2s ease-in-out'
                                                : 'none',
                                        width: `${100 / zoomLevel}%`,
                                        height: `${100 / zoomLevel}%`,
                                    }}
                                >
                                    <iframe
                                        src={selectedDocument.url}
                                        className="w-full h-full min-h-[600px] border-0"
                                        title={selectedDocument.name}
                                    />
                                </div>
                            ) : (
                                <img
                                    src={selectedDocument.url}
                                    alt={selectedDocument.name}
                                    style={{
                                        transform: `rotate(${imageRotation}deg) scaleX(${
                                            flipHorizontal ? -1 : 1
                                        }) scaleY(${
                                            flipVertical ? -1 : 1
                                        }) scale(${zoomLevel}) translate3d(${
                                            dragPosition.x / zoomLevel
                                        }px, ${
                                            dragPosition.y / zoomLevel
                                        }px, 0)`,
                                        transformOrigin: 'center center',
                                        transition: isDragging
                                            ? 'none'
                                            : zoomLevel === 1 &&
                                                dragPosition.x === 0 &&
                                                dragPosition.y === 0 &&
                                                imageRotation === 0 &&
                                                !flipHorizontal &&
                                                !flipVertical
                                              ? 'transform 0.2s ease-in-out'
                                              : 'none',
                                        maxWidth: '100%',
                                        maxHeight: '70vh',
                                        cursor:
                                            zoomLevel > 1
                                                ? isDragging
                                                    ? 'grabbing'
                                                    : 'grab'
                                                : 'default',
                                    }}
                                    className="object-contain rounded-lg shadow-lg select-none"
                                    onMouseDown={handleMouseDown}
                                    onMouseMove={handleMouseMove}
                                    onMouseUp={handleMouseUp}
                                    onMouseLeave={handleMouseUp}
                                    draggable={false}
                                    onError={(e) => {
                                        const imgElement =
                                            e.target as HTMLImageElement
                                        imgElement.style.display = 'none'
                                        const errorDiv =
                                            document.createElement('div')
                                        errorDiv.className =
                                            'text-center text-gray-500 p-8'
                                        errorDiv.innerHTML = `
                                            <FaFilePdf class="w-16 h-16 mx-auto mb-4 text-gray-400" />
                                            <p class="text-lg font-semibold">Error al cargar la imagen</p>
                                            <p class="text-sm">No se pudo mostrar el documento</p>
                                        `
                                        const parent = imgElement.parentElement
                                        if (parent) {
                                            parent.appendChild(errorDiv)
                                        }
                                    }}
                                />
                            )}
                        </div>
                        <div className="p-4 border-t bg-gray-50 flex justify-end">
                            <a
                                href={selectedDocument.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
                            >
                                Abrir en una nueva pestaña
                            </a>
                        </div>
                    </div>
                </div>
            )}
        </Container>
    )
}

// Al pasar de un negocio a otro («Anterior» / «Siguiente») la ruta es la
// misma; la clave por id vuelve a montar el perfil y recarga sus datos.
const ProfileGaragePorId = () => {
    const { id } = useParams()
    return <ProfileGarage key={id} />
}

export { ProfileGarage }

export default ProfileGaragePorId
