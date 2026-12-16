import type { ReactNode } from 'react'
import { HiOutlineRefresh } from 'react-icons/hi'

type EncabezadoAppProps = {
    titulo: string
    subtitulo?: ReactNode
    /** Si se pasa, muestra el botón de actualizar datos. */
    onActualizar?: () => void
    /** Botones extra a la derecha (pensados para fondo azul marino). */
    acciones?: ReactNode
    className?: string
}

/**
 * Cabecera de pantalla con la línea de la app móvil: banda azul marino,
 * título en amarillo y subtítulo claro. La misma de «Negocios».
 * Usa `sv-sin-raya` para que el título no lleve la raya amarilla global.
 */
const EncabezadoApp = ({
    titulo,
    subtitulo,
    onActualizar,
    acciones,
    className = '',
}: EncabezadoAppProps) => (
    <div
        className={`mb-4 overflow-hidden rounded-3xl bg-[#151D61] px-5 py-5 text-white shadow-sm sm:px-7 ${className}`}
    >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
                <h1 className="sv-sin-raya text-3xl font-extrabold leading-tight text-[#FCC800] sm:text-4xl">
                    {titulo}
                </h1>
                {subtitulo ? (
                    <p className="mt-1 max-w-3xl text-sm text-[#C5C8DA] sm:text-base">
                        {subtitulo}
                    </p>
                ) : null}
            </div>
            {onActualizar || acciones ? (
                <div className="flex flex-wrap items-center gap-2">
                    {onActualizar ? (
                        <button
                            type="button"
                            title="Actualizar datos desde el servidor"
                            aria-label="Actualizar datos desde el servidor"
                            onClick={onActualizar}
                            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/25 text-white transition hover:bg-white/10"
                        >
                            <HiOutlineRefresh className="h-5 w-5" />
                        </button>
                    ) : null}
                    {acciones}
                </div>
            ) : null}
        </div>
    </div>
)

export default EncabezadoApp
