import { HiOutlineX } from 'react-icons/hi'

/** Aviso «Solo … de {negocio}» con la × para quitarlo (pestañas de Actividad). */
const FiltroNegocio = ({
    texto,
    nombre,
    onQuitar,
}: {
    /** Lo que va antes del nombre, p. ej. «Solo las reseñas de». */
    texto: string
    nombre: string
    onQuitar: () => void
}) => (
    <div className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#151D61]/10 px-3 py-1.5 text-sm text-[#151D61]">
        <span>
            {texto} <strong>{nombre || 'este negocio'}</strong>
        </span>
        <button
            type="button"
            title="Ver los de todos los negocios"
            aria-label="Quitar el filtro por negocio"
            className="rounded-full p-0.5 hover:bg-[#151D61]/15"
            onClick={onQuitar}
        >
            <HiOutlineX className="h-4 w-4" />
        </button>
    </div>
)

export default FiltroNegocio
