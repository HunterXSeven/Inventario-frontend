import { useState } from "react";
import { AlertTriangle, FileSpreadsheet, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api";
import { importarExcel } from "@/lib/excel";
import type { ResultadoImportacion, TipoImportado } from "@/lib/excel";
import { mensajeDeError } from "@/lib/gestor";
import type { Modulo } from "@/lib/gestor";
import { claseInput } from "@/components/gestor/comunes";
import { Ventana } from "@/components/gestor/Ventana";

const TIPOS: { valor: TipoImportado; texto: string }[] = [
  { valor: "texto", texto: "Texto" },
  { valor: "numero", texto: "Número entero" },
  { valor: "decimal", texto: "Número decimal" },
  { valor: "fecha", texto: "Fecha" },
];

/**
 * Importar un Excel en un módulo personalizado vacío:
 * 1) elegir el archivo → 2) vista previa (tipos y fila de encabezados) → 3) importar.
 * El backend crea un campo por columna y un registro por fila (todo o nada).
 */
export function ImportarExcel({
  modulo,
  onListo,
  onCerrar,
  onSesionVencida,
}: {
  modulo: Modulo;
  /** Se importó: mensaje para mostrar en la lista. */
  onListo: (mensaje: string) => void;
  onCerrar: () => void;
  onSesionVencida: () => void;
}) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [filaCabecera, setFilaCabecera] = useState("");
  const [tipos, setTipos] = useState<Record<string, TipoImportado>>({});
  const [vista, setVista] = useState<ResultadoImportacion | null>(null);
  const [cargando, setCargando] = useState<"vista" | "importar" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fila = /^\d+$/.test(filaCabecera.trim()) ? Number(filaCabecera.trim()) : null;

  const pedir = async (vistaPrevia: boolean, nuevosTipos = tipos) => {
    if (!archivo || cargando) return;
    if (filaCabecera.trim() && (fila === null || fila < 1)) {
      setError("La fila de encabezados debe ser un número mayor que cero.");
      return;
    }
    setCargando(vistaPrevia ? "vista" : "importar");
    setError(null);
    try {
      const r = await importarExcel(modulo.id, archivo, {
        vistaPrevia,
        filaCabecera: fila,
        tipos: nuevosTipos,
      });
      if (vistaPrevia) {
        setVista(r);
      } else {
        onListo(
          `Se importaron ${r.registros} ${r.registros === 1 ? "registro" : "registros"} y ${r.columnas.length} ${r.columnas.length === 1 ? "campo" : "campos"} en ${modulo.nombre}.`,
        );
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onSesionVencida();
      else setError(mensajeDeError(e));
    } finally {
      setCargando(null);
    }
  };

  const cambiarTipo = (nombre: string, tipo: TipoImportado) => {
    const nuevos = { ...tipos, [nombre]: tipo };
    setTipos(nuevos);
    void pedir(true, nuevos);
  };

  return (
    <Ventana
      titulo={`Importar Excel en ${modulo.nombre}`}
      descripcion="Cada columna será un campo y cada fila, un registro."
      ancho="xl"
      ocupado={cargando === "importar"}
      onCerrar={onCerrar}
    >
      <div className="space-y-5">
        {/* Paso 1: archivo y fila de encabezados */}
        <div className="flex flex-wrap items-end gap-3">
          <label className="block min-w-[16rem] flex-1 text-sm font-medium text-foreground">
            Archivo Excel (.xlsx, máx. 5 MB)
            <input
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              aria-label="Archivo Excel"
              onChange={(e) => {
                setArchivo(e.target.files?.[0] ?? null);
                setVista(null);
                setTipos({});
                setError(null);
              }}
              className={cn(
                claseInput,
                "mt-1 file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1 file:text-sm file:font-medium",
              )}
            />
          </label>
          <label className="block w-44 text-sm font-medium text-foreground">
            Fila de encabezados
            <input
              type="number"
              min={1}
              inputMode="numeric"
              aria-label="Fila de encabezados"
              placeholder="Automática"
              value={filaCabecera}
              onChange={(e) => {
                setFilaCabecera(e.target.value);
                setTipos({}); // con otra fila de encabezados, los nombres de columna cambian
              }}
              className={cn(claseInput, "mt-1")}
            />
          </label>
          <button
            type="button"
            disabled={!archivo || cargando !== null}
            onClick={() => void pedir(true)}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-primary/40 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <FileSpreadsheet className="size-4" />
            {cargando === "vista"
              ? "Revisando…"
              : vista
                ? "Actualizar vista previa"
                : "Ver vista previa"}
          </button>
        </div>
        <p className="-mt-3 text-xs text-muted-foreground">
          Si el Excel tiene un título arriba, escribe en qué fila están los nombres de las columnas.
        </p>

        {error && (
          <div
            role="alert"
            className="whitespace-pre-line rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
          >
            {error}
          </div>
        )}

        {/* Paso 2: vista previa */}
        {vista && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Hoja <span className="font-semibold text-foreground">{vista.hoja}</span> · encabezados
              en la fila <span className="font-semibold text-foreground">{vista.filaCabecera}</span>{" "}
              · <span className="font-semibold text-foreground">{vista.registros}</span>{" "}
              {vista.registros === 1 ? "registro" : "registros"} para importar
            </p>

            {vista.advertencias.length > 0 && (
              <ul className="space-y-1 rounded-xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                {vista.advertencias.map((a) => (
                  <li key={a} className="flex gap-2">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    <span>{a}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-principal text-left text-principal-fg">
                    {vista.columnas.map((c) => (
                      <th key={c.nombre} scope="col" className="min-w-36 px-3 py-2 align-top">
                        <span className="block truncate font-semibold">{c.nombre}</span>
                        <select
                          aria-label={`Tipo de ${c.nombre}`}
                          value={c.tipo}
                          disabled={cargando !== null}
                          onChange={(e) => cambiarTipo(c.nombre, e.target.value as TipoImportado)}
                          className="mt-1 w-full rounded-md border border-white/30 bg-white/95 px-2 py-1 text-xs font-normal text-foreground"
                        >
                          {TIPOS.map((t) => (
                            <option key={t.valor} value={t.valor}>
                              {t.texto}
                            </option>
                          ))}
                        </select>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {vista.muestra.map((f, i) => (
                    <tr key={i} className="border-t border-border/70">
                      {f.map((v, j) => (
                        <td key={j} className="max-w-56 truncate px-3 py-2 text-foreground">
                          {v || <span className="text-muted-foreground">—</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {vista.muestra.length === 0 && (
                    <tr>
                      <td
                        colSpan={vista.columnas.length}
                        className="px-3 py-6 text-center text-muted-foreground"
                      >
                        El archivo solo tiene encabezados: se crearán los campos sin registros.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {vista.registros > vista.muestra.length && (
              <p className="text-xs text-muted-foreground">
                Se muestran las primeras {vista.muestra.length} filas.
              </p>
            )}
          </div>
        )}

        {/* Paso 3: importar */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onCerrar}
            disabled={cargando === "importar"}
            className="rounded-full border border-border bg-card px-6 py-2.5 text-sm font-semibold text-foreground disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!vista || cargando !== null}
            onClick={() => void pedir(false)}
            className="inline-flex items-center gap-2 rounded-full bg-sec px-6 py-2.5 text-sm font-semibold text-sec-fg shadow-sm disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Upload className="size-4" />
            {cargando === "importar"
              ? "Importando…"
              : vista
                ? `Importar ${vista.registros} ${vista.registros === 1 ? "registro" : "registros"}`
                : "Importar"}
          </button>
        </div>
      </div>
    </Ventana>
  );
}
