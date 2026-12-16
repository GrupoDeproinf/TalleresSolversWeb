export type Vista = 'tarjetas' | 'tabla'

type SelectorVistaProps = {
    vista: Vista
    onCambio: (v: Vista) => void
    className?: string
}

/** Interruptor «Lista | Tabla» de las pantallas con tarjetas (como Negocios). */
const SelectorVista = ({ vista, onCambio, className = '' }: SelectorVistaProps) => (
    <div
        className={`inline-flex h-10 shrink-0 rounded-full bg-[#F5F6FA] p-1 ${className}`}
        role="group"
        aria-label="Vista"
    >
        {(['tarjetas', 'tabla'] as const).map((v) => (
            <button
                key={v}
                type="button"
                aria-pressed={vista === v}
                onClick={() => onCambio(v)}
                className={`rounded-full px-4 text-sm font-semibold transition ${
                    vista === v
                        ? 'bg-white text-[#151D61] shadow-sm'
                        : 'text-[#5B6078] hover:text-[#151D61]'
                }`}
            >
                {v === 'tarjetas' ? 'Lista' : 'Tabla'}
            </button>
        ))}
    </div>
)

export default SelectorVista
