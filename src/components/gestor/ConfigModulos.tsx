import { useCallback, useEffect, useState } from "react";
import { Eye, EyeOff, FileDown, FileUp, Pencil, Plus, Settings, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api";
import type { NegocioGuardado } from "@/lib/auth";
import { textoSobre } from "@/lib/colores";
import {
  cambiarVisibilidadModulo,
  crearModulo,
  eliminarModulo,
  listarModulosConfig,
  renombrarModulo,
} from "@/lib/configuracion";
import { disponibilidadImportar, exportarModulo } from "@/lib/excel";
import type { Disponibilidad } from "@/lib/excel";
import { mensajeDeError } from "@/lib/gestor";
import type { Modulo } from "@/lib/gestor";
import { AlertaError, BotonIcono, IconoModulo, claseInput } from "@/components/gestor/comunes";
import { Ventana, VentanaConfirmar } from "@/components/gestor/Ventana";
import { ExportarPorFechas } from "@/components/gestor/ExportarExcel";
import { ImportarExcel } from "@/components/gestor/ImportarExcel";

/**
 * Configurar → lista de módulos.
 * Ojo tachado = ocultar/mostrar, tacho = eliminar, engranaje = campos del módulo,
 * y al final importar (solo módulos personalizados vacíos) y exportar a Excel.
 */
export function ConfigModulos({
  negocio,
  onAbrirCampos,
  onCambio,
  onSesionVencida,
}: {
  negocio: NegocioGuardado;
  onAbrirCampos: (modulo: Modulo) => void;
  /** Avisa que cambió el menú (se creó, ocultó o eliminó un módulo). */
  onCambio: () => void;
  onSesionVencida: () => void;
}) {
  const [modulos, setModulos] = useState<Modulo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [nombre, setNombre] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [ocupadoId, setOcupadoId] = useState<number | null>(null);
  const [confirmandoId, setConfirmandoId] = useState<number | null>(null);
  const [renombrandoId, setRenombrandoId] = useState<number | null>(null);
  const [nuevoNombre, setNuevoNombre] = useState("");
  // Excel
  const [importables, setImportables] = useState<Record<number, Disponibilidad>>({});
  const [importandoId, setImportandoId] = useState<number | null>(null);
  const [exportandoFechasId, setExportandoFechasId] = useState<number | null>(null);
  const [exportandoId, setExportandoId] = useState<number | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const manejarError = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) onSesionVencida();
      else setError(mensajeDeError(e));
    },
    [onSesionVencida],
  );

  const cargar = useCallback(async () => {
    try {
      const lista = await listarModulosConfig();
      setModulos(lista);
      // ¿Se puede importar? Solo en módulos personalizados completamente vacíos (lo decide el backend).
      const personalizados = lista.filter((m) => m.predefinido === null);
      const respuestas = await Promise.all(
        personalizados.map((m) =>
          disponibilidadImportar(m.id).then(
            (d) => [m.id, d] as const,
            () => [m.id, { disponible: false, motivo: "No se pudo revisar este módulo" }] as const,
          ),
        ),
      );
      setImportables(Object.fromEntries(respuestas));
    } catch (e) {
      manejarError(e);
    }
  }, [manejarError]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (guardando) return;
    if (!nombre.trim()) {
      setError("Escribe el nombre del módulo.");
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      await crearModulo(nombre);
      setNombre("");
      setCreando(false);
      await cargar();
      onCambio();
    } catch (err) {
      manejarError(err);
    } finally {
      setGuardando(false);
    }
  };

  /** Ejecuta una acción sobre un módulo, y luego recarga la lista y el menú. */
  const accion = async (m: Modulo, hacer: () => Promise<void>) => {
    if (ocupadoId !== null) return;
    setOcupadoId(m.id);
    setError(null);
    try {
      await hacer();
      setConfirmandoId(null);
      await cargar();
      onCambio();
    } catch (err) {
      manejarError(err);
    } finally {
      setOcupadoId(null);
    }
  };

  /** Productos, personal y módulos personalizados se exportan completos; ventas y movimientos piden fechas. */
  const exportar = async (m: Modulo) => {
    setAviso(null);
    setError(null);
    if (m.predefinido === "ventas" || m.predefinido === "movimientos") {
      setExportandoFechasId(m.id);
      return;
    }
    if (exportandoId !== null) return;
    setExportandoId(m.id);
    try {
      const n = await exportarModulo(m);
      setAviso(`Se exportaron ${n} ${n === 1 ? "fila" : "filas"} de ${m.nombre}.`);
    } catch (e) {
      manejarError(e);
    } finally {
      setExportandoId(null);
    }
  };

  const tituloImportar = (m: Modulo): string => {
    if (m.predefinido !== null) return "Solo se puede importar en módulos personalizados";
    const d = importables[m.id];
    if (!d) return "Revisando si se puede importar…";
    return d.disponible ? `Importar Excel en ${m.nombre}` : (d.motivo ?? "No se puede importar");
  };

  const importando = modulos?.find((m) => m.id === importandoId) ?? null;
  const exportandoFechas = modulos?.find((m) => m.id === exportandoFechasId) ?? null;
  const renombrando = modulos?.find((m) => m.id === renombrandoId) ?? null;
  const confirmando = modulos?.find((m) => m.id === confirmandoId) ?? null;
  const hayVentana = creando || renombrando !== null || confirmando !== null;

  const guardarNombre = (m: Modulo) => {
    if (!nuevoNombre.trim()) {
      setError("Escribe el nombre del módulo.");
      return;
    }
    void accion(m, async () => {
      await renombrarModulo(m.id, nuevoNombre);
      setRenombrandoId(null);
    });
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
            {negocio.nombre} <span className="mx-1">›</span>{" "}
            <span className="text-foreground">Configurar</span>
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-foreground">Módulos</h1>
          <p className="mt-1 text-muted-foreground">
            Oculta los que no uses, crea los tuyos y define los campos de cada uno.
          </p>
        </div>
        {!creando && (
          <button
            type="button"
            onClick={() => {
              setCreando(true);
              setError(null);
            }}
            className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
            style={{
              backgroundColor: negocio.colorSecundario,
              color: textoSobre(negocio.colorSecundario),
            }}
          >
            <Plus className="size-4" />
            Nuevo
          </button>
        )}
      </div>

      {error && !hayVentana && (
        <div className="mt-6">
          <AlertaError mensaje={error} onCerrar={() => setError(null)} />
        </div>
      )}

      {aviso && (
        <p
          role="status"
          className="mt-6 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm font-medium text-primary"
        >
          {aviso}
        </p>
      )}

      {importando && (
        <ImportarExcel
          modulo={importando}
          onCerrar={() => setImportandoId(null)}
          onSesionVencida={onSesionVencida}
          onListo={(mensaje) => {
            setImportandoId(null);
            setAviso(mensaje);
            void cargar();
            onCambio();
          }}
        />
      )}

      {exportandoFechas && (
        <ExportarPorFechas
          modulo={exportandoFechas}
          onCerrar={() => setExportandoFechasId(null)}
          onSesionVencida={onSesionVencida}
          onListo={(mensaje) => {
            setExportandoFechasId(null);
            setAviso(mensaje);
          }}
        />
      )}

      {creando && (
        <Ventana
          titulo="Nuevo módulo"
          ancho="sm"
          ocupado={guardando}
          onCerrar={() => {
            setCreando(false);
            setNombre("");
            setError(null);
          }}
        >
          <FormNombre
            id="nombre-modulo"
            valor={nombre}
            onCambio={setNombre}
            guardando={guardando}
            error={error}
            onGuardar={(e) => void crear(e)}
            onCancelar={() => {
              setCreando(false);
              setNombre("");
              setError(null);
            }}
          />
        </Ventana>
      )}

      {renombrando && (
        <Ventana
          titulo={`Renombrar ${renombrando.nombre}`}
          ancho="sm"
          ocupado={ocupadoId === renombrando.id}
          onCerrar={() => {
            setRenombrandoId(null);
            setError(null);
          }}
        >
          <FormNombre
            id="renombrar-modulo"
            valor={nuevoNombre}
            onCambio={setNuevoNombre}
            guardando={ocupadoId === renombrando.id}
            error={error}
            onGuardar={(e) => {
              e.preventDefault();
              guardarNombre(renombrando);
            }}
            onCancelar={() => {
              setRenombrandoId(null);
              setError(null);
            }}
          />
        </Ventana>
      )}

      {confirmando && (
        <VentanaConfirmar
          titulo={`Eliminar ${confirmando.nombre}`}
          ocupado={ocupadoId === confirmando.id}
          error={error ? <AlertaError mensaje={error} /> : null}
          onConfirmar={() => void accion(confirmando, () => eliminarModulo(confirmando.id))}
          onCerrar={() => {
            setConfirmandoId(null);
            setError(null);
          }}
        >
          ¿Eliminar el módulo <span className="font-semibold">{confirmando.nombre}</span> y todos
          sus registros? Esta acción no se puede deshacer.
        </VentanaConfirmar>
      )}

      <section className="mt-6 overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        {modulos === null && !error && (
          <div className="space-y-3 p-4" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded-lg bg-muted/70" />
            ))}
          </div>
        )}

        <ul>
          {modulos?.map((m) => {
            const esSistema = m.predefinido !== null;
            const ocupado = ocupadoId === m.id;
            return (
              <li
                key={m.id}
                className={cn(
                  "flex flex-wrap items-center gap-3 border-b border-border/70 px-4 py-3 last:border-0",
                  !m.visible && "bg-muted/40",
                )}
              >
                <span
                  className={cn(
                    "grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-foreground",
                    !m.visible && "opacity-50",
                  )}
                >
                  <IconoModulo modulo={m} className="size-5" />
                </span>

                <div className={cn("min-w-0 flex-1", !m.visible && "opacity-60")}>
                  <p className="truncate font-semibold text-foreground">{m.nombre}</p>
                  <p className="text-xs text-muted-foreground">
                    {esSistema ? "Predefinido" : "Personalizado"}
                    {!m.visible && " · Oculto"}
                  </p>
                </div>

                <div className="flex basis-full flex-wrap items-center justify-end gap-2 sm:basis-auto">
                  <BotonIcono
                    titulo={`Renombrar ${m.nombre}`}
                    disabled={ocupado}
                    onClick={() => {
                      setError(null);
                      setNuevoNombre(m.nombre);
                      setRenombrandoId(m.id);
                    }}
                  >
                    <Pencil className="size-4" />
                  </BotonIcono>
                  <BotonIcono
                    titulo={
                      !m.ocultable
                        ? "Este módulo no se puede ocultar"
                        : m.visible
                          ? "Ocultar módulo"
                          : "Mostrar módulo"
                    }
                    disabled={!m.ocultable || ocupado}
                    onClick={() => void accion(m, () => cambiarVisibilidadModulo(m.id, !m.visible))}
                  >
                    {m.visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </BotonIcono>
                  <BotonIcono
                    titulo={
                      esSistema ? "Los módulos predefinidos no se eliminan" : "Eliminar módulo"
                    }
                    disabled={esSistema || ocupado}
                    peligro
                    onClick={() => setConfirmandoId(m.id)}
                  >
                    <Trash2 className="size-4" />
                  </BotonIcono>
                  <BotonIcono
                    titulo={`Campos de ${m.nombre}`}
                    disabled={ocupado}
                    onClick={() => onAbrirCampos(m)}
                  >
                    <Settings className="size-4" />
                  </BotonIcono>
                  <BotonIcono
                    titulo={tituloImportar(m)}
                    disabled={!importables[m.id]?.disponible || ocupado}
                    onClick={() => {
                      setAviso(null);
                      setImportandoId(m.id);
                    }}
                  >
                    <FileUp className="size-4" />
                  </BotonIcono>
                  <BotonIcono
                    titulo={exportandoId === m.id ? "Exportando…" : `Exportar ${m.nombre} a Excel`}
                    disabled={exportandoId !== null || ocupado}
                    onClick={() => void exportar(m)}
                  >
                    <FileDown className={cn("size-4", exportandoId === m.id && "animate-pulse")} />
                  </BotonIcono>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/** Formulario de un solo campo: el nombre de un módulo (nuevo o renombrado). */
function FormNombre({
  id,
  valor,
  onCambio,
  guardando,
  error,
  onGuardar,
  onCancelar,
}: {
  id: string;
  valor: string;
  onCambio: (v: string) => void;
  guardando: boolean;
  error: string | null;
  onGuardar: (e: React.FormEvent) => void;
  onCancelar: () => void;
}) {
  return (
    <form onSubmit={onGuardar} noValidate className="space-y-4">
      <label htmlFor={id} className="block text-sm font-medium text-foreground">
        Nombre del módulo
        <input
          id={id}
          autoFocus
          value={valor}
          maxLength={50}
          placeholder="Ej. Clientes"
          onChange={(e) => onCambio(e.target.value)}
          className={cn(claseInput, "mt-1")}
        />
      </label>
      {error && <AlertaError mensaje={error} />}
      <div className="flex flex-wrap justify-end gap-3">
        <button
          type="button"
          onClick={onCancelar}
          disabled={guardando}
          className="rounded-full border border-border bg-card px-6 py-2.5 text-sm font-semibold text-foreground disabled:opacity-60"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={guardando}
          className="rounded-full bg-sec px-6 py-2.5 text-sm font-semibold text-sec-fg disabled:opacity-60"
        >
          {guardando ? "Guardando…" : "Guardar"}
        </button>
      </div>
    </form>
  );
}
