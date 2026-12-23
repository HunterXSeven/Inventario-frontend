import { useState } from "react";
import { Download } from "lucide-react";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api";
import { exportarModulo } from "@/lib/excel";
import { mensajeDeError } from "@/lib/gestor";
import type { Modulo } from "@/lib/gestor";
import { AlertaError, claseInput } from "@/components/gestor/comunes";
import { Ventana } from "@/components/gestor/Ventana";

const hoyTexto = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * Ventas y movimientos se exportan por rango de fechas (el backend siempre pide uno).
 * Por defecto: desde el primer día del mes hasta hoy.
 */
export function ExportarPorFechas({
  modulo,
  onListo,
  onCerrar,
  onSesionVencida,
}: {
  modulo: Modulo;
  onListo: (mensaje: string) => void;
  onCerrar: () => void;
  onSesionVencida: () => void;
}) {
  const hoy = hoyTexto();
  const [desde, setDesde] = useState(`${hoy.slice(0, 8)}01`);
  const [hasta, setHasta] = useState(hoy);
  const [exportando, setExportando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exportar = async () => {
    if (!desde || !hasta || desde > hasta) {
      setError("Elige un rango válido: «Desde» no puede ser posterior a «Hasta».");
      return;
    }
    setExportando(true);
    setError(null);
    try {
      const n = await exportarModulo(modulo, { desde, hasta });
      onListo(`Se exportaron ${n} ${n === 1 ? "fila" : "filas"} de ${modulo.nombre}.`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onSesionVencida();
      else setError(mensajeDeError(e));
    } finally {
      setExportando(false);
    }
  };

  return (
    <Ventana
      titulo={`Exportar ${modulo.nombre}`}
      ancho="sm"
      ocupado={exportando}
      onCerrar={onCerrar}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium text-foreground">
            Desde
            <input
              type="date"
              aria-label="Desde"
              value={desde}
              max={hoy}
              onChange={(e) => setDesde(e.target.value)}
              className={cn(claseInput, "mt-1")}
            />
          </label>
          <label className="block text-sm font-medium text-foreground">
            Hasta
            <input
              type="date"
              aria-label="Hasta"
              value={hasta}
              max={hoy}
              onChange={(e) => setHasta(e.target.value)}
              className={cn(claseInput, "mt-1")}
            />
          </label>
        </div>
        {error && <AlertaError mensaje={error} />}
        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={onCerrar}
            disabled={exportando}
            className="rounded-full border border-border bg-card px-6 py-2.5 text-sm font-semibold text-foreground disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void exportar()}
            disabled={exportando}
            className="inline-flex items-center gap-2 rounded-full bg-sec px-6 py-2.5 text-sm font-semibold text-sec-fg shadow-sm disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Download className="size-4" />
            {exportando ? "Exportando…" : "Exportar"}
          </button>
        </div>
      </div>
    </Ventana>
  );
}
