import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import {
  AlertCircle,
  KeyRound,
  Eye,
  History,
  Pencil,
  ShieldCheck,
  Trash2,
  ArrowLeftRight,
  Building2,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShoppingCart,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { cerrarSesion, puedeEn, useSesion } from "@/lib/auth";
import type { NegocioGuardado, Usuario } from "@/lib/auth";
import { ApiError } from "@/lib/api";
import { admiteEdicion } from "@/lib/edicion";
import { textoSobre } from "@/lib/colores";
import { ConfigCampos } from "@/components/gestor/ConfigCampos";
import { ConfigModulos } from "@/components/gestor/ConfigModulos";
import { PanelAccion, nombreDeFila } from "@/components/gestor/AccionesFila";
import type { AccionEnFila, TipoAccion } from "@/components/gestor/AccionesFila";
import { AgregarRegistro, BotonAgregar } from "@/components/gestor/AgregarRegistro";
import { BarraFiltros, tieneFiltros } from "@/components/gestor/BarraFiltros";
import { BotonIcono, EtiquetaMovimiento, IconoModulo } from "@/components/gestor/comunes";
import {
  cargarTabla,
  hayConsulta,
  sinConsulta,
  formatearCelda,
  listarCampos,
  listarModulos,
  mensajeDeError,
} from "@/lib/gestor";
import type {
  CacheProductos,
  Campo,
  ColumnaTabla,
  Consulta,
  FilaTabla,
  Modulo,
  TablaDatos,
} from "@/lib/gestor";

// El Dashboard trae la librería de gráficos (pesada): se descarga aparte, solo cuando se abre.
const Dashboard = lazy(() =>
  import("@/components/gestor/Dashboard").then((m) => ({ default: m.Dashboard })),
);

export const Route = createFileRoute("/panel")({
  head: () => ({
    meta: [{ title: "CuadraStock — Mi sistema" }],
  }),
  component: Panel,
});

/* ============================================================
   Presentación de cada módulo
   ============================================================ */

function descripcionDe(modulo: Modulo): string {
  switch (modulo.predefinido) {
    case "productos":
      return "Catálogo de productos con su precio y stock disponible.";
    case "ventas":
      return "Registro de cada venta realizada en el negocio.";
    case "movimientos":
      return "Historial de entradas, salidas y ajustes de stock.";
    case "personal":
      return "Empleados que tienen acceso a este sistema.";
    default:
      return "Registros de este módulo.";
  }
}

/* ============================================================
   Tabla
   ============================================================ */

const esNumerica = (c: ColumnaTabla) => c.tipo === "numero" || c.tipo === "dinero";

function Celda({ columna, fila }: { columna: ColumnaTabla; fila: FilaTabla }) {
  const valor = fila.celdas[columna.clave];

    if (columna.tipo === "imagen") {
      if (typeof valor !== "string" || !valor) {
        return <span className="text-muted-foreground">—</span>;
      }
      // En la tabla se usa la versión liviana (400 px) si el backend la envía.
      const miniatura = fila.celdas["miniatura"];
      const src = typeof miniatura === "string" && miniatura ? miniatura : valor;
      return (
        <a href={valor} target="_blank" rel="noreferrer" title="Ver imagen completa">
          <img
            src={src}
            alt=""
            loading="lazy"
            className="size-17 rounded-lg border border-border object-cover transition-transform hover:scale-105"
          />
        </a>
      );
    }

  if (columna.tipo === "movimiento") {
    return typeof valor === "string" ? <EtiquetaMovimiento tipo={valor} /> : <>—</>;
  }

  const texto = formatearCelda(columna.tipo, valor);
  // Un producto con el stock en el mínimo (o por debajo) se marca en rojo.
  if (columna.clave === "stock" && fila.alerta) {
    return (
      <span className="font-semibold text-destructive" title="Stock bajo">
        {texto}
      </span>
    );
  }
  return <>{texto}</>;
}

interface AccionesTabla {
  editar: boolean;
  eliminar: boolean;
  /** Solo en Personal: cambiar contraseña y editar permisos. */
  empleado: boolean;
  /** Ventas: ver las líneas de la venta. */
  detalle: boolean;
  /** Productos: ver su historial de movimientos. */
  historial: boolean;
  /** Productos: registrar un movimiento desde la fila. */
  movimiento: boolean;
  etiqueta: (fila: FilaTabla) => string;
  onAccion: (tipo: TipoAccion, fila: FilaTabla) => void;
}

function TablaRegistros({ tabla, acciones }: { tabla: TablaDatos; acciones?: AccionesTabla }) {
  const hayAcciones =
    !!acciones &&
    (acciones.editar ||
      acciones.eliminar ||
      acciones.detalle ||
      acciones.historial ||
      acciones.movimiento);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-max border-collapse text-sm">
        <thead>
          <tr className="bg-principal text-principal-fg">
            {tabla.columnas.map((c) => (
              <th
                key={c.clave}
                scope="col"
                className={cn(
                  "px-4 py-3 text-xs font-semibold uppercase tracking-wide",
                  esNumerica(c) ? "text-right" : "text-left",
                )}
              >
                {c.titulo}
              </th>
            ))}
            {hayAcciones && (
              <th scope="col" className="px-4 py-3 text-right">
                <span className="sr-only">Acciones</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {tabla.filas.map((fila) => (
            <tr
              key={fila.id}
              className="border-b border-border/70 last:border-0 odd:bg-[color-mix(in_srgb,var(--negocio-sec)_9%,transparent)] hover:bg-[color-mix(in_srgb,var(--negocio-sec)_18%,transparent)]"
            >
              {tabla.columnas.map((c) => (
                <td
                  key={c.clave}
                  className={cn(
                    "px-4 py-3 text-foreground",
                    esNumerica(c) ? "text-right tabular-nums" : "text-left",
                  )}
                >
                  <Celda columna={c} fila={fila} />
                </td>
              ))}
              {hayAcciones && acciones && (
                <td className="px-4 py-2">
                  <div className="flex items-center justify-end gap-1.5">
                    {acciones.detalle && (
                      <BotonIcono
                        titulo={`Ver detalle de ${acciones.etiqueta(fila)}`}
                        onClick={() => acciones.onAccion("detalle", fila)}
                      >
                        <Eye className="size-4" />
                      </BotonIcono>
                    )}
                    {acciones.movimiento && (
                      <BotonIcono
                        titulo={`Registrar movimiento de ${acciones.etiqueta(fila)}`}
                        onClick={() => acciones.onAccion("movimiento", fila)}
                      >
                        <ArrowLeftRight className="size-4" />
                      </BotonIcono>
                    )}
                    {acciones.historial && (
                      <BotonIcono
                        titulo={`Historial de ${acciones.etiqueta(fila)}`}
                        onClick={() => acciones.onAccion("historial", fila)}
                      >
                        <History className="size-4" />
                      </BotonIcono>
                    )}
                    {acciones.editar && (
                      <BotonIcono
                        titulo={`Editar ${acciones.etiqueta(fila)}`}
                        onClick={() => acciones.onAccion("editar", fila)}
                      >
                        <Pencil className="size-4" />
                      </BotonIcono>
                    )}
                    {acciones.editar && acciones.empleado && (
                      <BotonIcono
                        titulo={`Cambiar contraseña de ${acciones.etiqueta(fila)}`}
                        onClick={() => acciones.onAccion("clave", fila)}
                      >
                        <KeyRound className="size-4" />
                      </BotonIcono>
                    )}
                    {acciones.editar && acciones.empleado && (
                      <BotonIcono
                        titulo={`Permisos de ${acciones.etiqueta(fila)}`}
                        onClick={() => acciones.onAccion("permisos", fila)}
                      >
                        <ShieldCheck className="size-4" />
                      </BotonIcono>
                    )}
                    {acciones.eliminar && (
                      <BotonIcono
                        titulo={`Eliminar ${acciones.etiqueta(fila)}`}
                        peligro
                        onClick={() => acciones.onAccion("eliminar", fila)}
                      >
                        <Trash2 className="size-4" />
                      </BotonIcono>
                    )}
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EsqueletoTabla() {
  return (
    <div className="space-y-3 p-4" aria-busy="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="h-9 animate-pulse rounded-lg bg-muted/70" />
      ))}
    </div>
  );
}

/* ============================================================
   Vista de un módulo
   ============================================================ */

function VistaModulo({
  modulo,
  negocio,
  modulos,
  permisos,
  moverStock,
  onSesionVencida,
}: {
  modulo: Modulo;
  modulos: Modulo[];
  negocio: NegocioGuardado;
  permisos: { crear: boolean; editar: boolean; eliminar: boolean };
  /** Puede registrar movimientos (botón en cada producto). */
  moverStock: boolean;
  onSesionVencida: () => void;
}) {
  const [campos, setCampos] = useState<Campo[] | null>(null);
  const [tabla, setTabla] = useState<TablaDatos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pagina, setPagina] = useState(0);
  const [intento, setIntento] = useState(0);
  // Sube al guardar un registro nuevo para volver a pedir la tabla.
  const [recarga, setRecarga] = useState(0);
  // Acción abierta sobre una fila (editar, eliminar…) y mensaje del último cambio.
  const [accion, setAccion] = useState<AccionEnFila | null>(null);
  // Fechas, stock bajo o filtro por campo.
  const [extra, setExtra] = useState<Consulta>(sinConsulta);
  const [aviso, setAviso] = useState<string | null>(null);
  const [agregando, setAgregando] = useState(false);
  // Lista completa de productos para buscar sin pedirla en cada letra.
  const cacheProductos = useRef<CacheProductos>({});

  const manejarError = (e: unknown) => {
    if (e instanceof ApiError && e.status === 401) onSesionVencida();
    else setError(mensajeDeError(e));
  };

  // Primero los campos (definen las columnas) y, con ellos, la página de datos.
  useEffect(() => {
    let vigente = true;
    setError(null);
    setCampos(null);
    setTabla(null);
    listarCampos(modulo.id)
      .then((c) => vigente && setCampos(c))
      .catch((e: unknown) => vigente && manejarError(e));
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modulo.id, intento]);

  useEffect(() => {
    if (!campos) return;
    let vigente = true;
    setError(null);
    cargarTabla(modulo, campos, pagina, extra, cacheProductos.current)
      .then((t) => vigente && setTabla(t))
      .catch((e: unknown) => vigente && manejarError(e));
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campos, pagina, modulo, recarga, extra]);

  /** true si el error era de sesión vencida (ya se atendió). */
  const sesionVencida = (e: unknown) => {
    if (e instanceof ApiError && e.status === 401) {
      onSesionVencida();
      return true;
    }
    return false;
  };

  const terminarAgregar = (mensaje: string | null) => {
    setAgregando(false);
    setAviso(mensaje);
    if (mensaje) {
      cacheProductos.current = {};
      setPagina(0);
      setRecarga((n) => n + 1);
    }
  };

  const botonAgregar =
    permisos.crear && !accion && !agregando ? (
      <BotonAgregar
        onClick={() => {
          setAviso(null);
          setAgregando(true);
        }}
      />
    ) : null;

  const terminarAccion = (mensaje: string) => {
    const tipo = accion?.tipo;
    setAccion(null);
    setAviso(mensaje);
    cacheProductos.current = {};
    if (tipo === "editar" || tipo === "movimiento") setRecarga((n) => n + 1);
    if (tipo === "eliminar") {
      // Si era la última fila de la página, se vuelve a la anterior.
      if (tabla !== null && tabla.filas.length === 1 && pagina > 0) setPagina(pagina - 1);
      else setRecarga((n) => n + 1);
    }
  };

  const puedeEditar = permisos.editar && admiteEdicion(modulo);
  const puedeEliminar = permisos.eliminar && admiteEdicion(modulo);

  const cambiarConsulta = (nueva: Consulta) => {
    setAccion(null);
    setAgregando(false);
    setAviso(null);
    setPagina(0);
    // Al buscar letra por letra se deja la tabla anterior hasta que llegue la nueva.
    const soloTexto =
      (nueva.stockBajo ?? false) === (extra.stockBajo ?? false) &&
      !nueva.desde &&
      !nueva.hasta &&
      !nueva.filtro;
    if (!soloTexto) {
      setTabla(null);
      cacheProductos.current = {};
    }
    setExtra(nueva);
  };

  const cambiarPagina = (nueva: number) => {
    setTabla(null);
    setPagina(nueva);
  };

  return (
    <div className="px-4 py-5 sm:px-6">
      <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
        {negocio.nombre} <span className="mx-1">›</span>{" "}
        <span className="text-foreground">{modulo.nombre}</span>
      </p>

      <div className="mt-3 flex items-center gap-3">
        <span
          className="grid size-12 shrink-0 place-items-center rounded-2xl shadow-sm"
          style={{
            backgroundColor: negocio.colorSecundario,
            color: textoSobre(negocio.colorSecundario),
          }}
        >
          <IconoModulo modulo={modulo} className="size-7" />
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight text-foreground">
            {modulo.nombre}
          </h1>
          <p className="text-sm text-muted-foreground">{descripcionDe(modulo)}</p>
        </div>
      </div>

      <section className="mt-4 overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        {campos !== null &&
          (tieneFiltros(modulo, campos) ? (
            <BarraFiltros
              modulo={modulo}
              campos={campos}
              consulta={extra}
              onCambiar={cambiarConsulta}
              accion={botonAgregar}
            />
          ) : (
            botonAgregar && (
              <div className="flex justify-end border-b border-border px-4 py-3">
                {botonAgregar}
              </div>
            )
          ))}

        {aviso && !accion && !agregando && (
          <p
            role="status"
            className="border-b border-border bg-primary/5 px-4 py-2.5 text-sm font-medium text-primary"
          >
            {aviso}
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="m-4 flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
          >
            <AlertCircle className="size-4 shrink-0" />
            <span className="flex-1">{error}</span>
            <button
              type="button"
              onClick={() => {
                setPagina(0);
                setIntento((n) => n + 1);
              }}
              className="font-semibold underline underline-offset-2"
            >
              Reintentar
            </button>
          </div>
        )}

        {!error && tabla === null && <EsqueletoTabla />}

        {tabla !== null && tabla.filas.length === 0 && (
          <div className="px-6 py-14 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
              <Inbox className="size-6" />
            </span>
            <p className="mt-4 font-semibold text-foreground">
              {hayConsulta(extra) ? "No hay registros que coincidan" : "Todavía no hay registros"}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {hayConsulta(extra)
                ? "Prueba con otro filtro o quítalo para ver todo."
                : `Cuando haya datos en ${modulo.nombre}, aparecerán aquí.`}
            </p>
          </div>
        )}

        {tabla !== null && tabla.filas.length > 0 && (
          <>
            <TablaRegistros
              tabla={tabla}
              acciones={{
                editar: puedeEditar,
                eliminar: puedeEliminar,
                empleado: modulo.predefinido === "personal",
                detalle: modulo.predefinido === "ventas",
                historial:
                  modulo.predefinido === "productos" &&
                  modulos.some((m) => m.predefinido === "movimientos"),
                movimiento: modulo.predefinido === "productos" && moverStock,
                etiqueta: (f) => nombreDeFila(modulo, campos ?? [], f),
                onAccion: (tipo, fila) => {
                  setAviso(null);
                  setAccion({ tipo, fila });
                },
              }}
            />
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
              <span>
                {tabla.total} {tabla.total === 1 ? "registro" : "registros"}
              </span>
              {tabla.paginas > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => cambiarPagina(pagina - 1)}
                    disabled={pagina === 0}
                    aria-label="Página anterior"
                    className="grid size-8 place-items-center rounded-lg border border-border bg-card text-foreground transition-colors hover:border-primary/40 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <span>
                    Página {pagina + 1} de {tabla.paginas}
                  </span>
                  <button
                    type="button"
                    onClick={() => cambiarPagina(pagina + 1)}
                    disabled={pagina + 1 >= tabla.paginas}
                    aria-label="Página siguiente"
                    className="grid size-8 place-items-center rounded-lg border border-border bg-card text-foreground transition-colors hover:border-primary/40 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {tabla !== null && campos !== null && accion && (
          <PanelAccion
            key={`${accion.tipo}-${accion.fila.id}`}
            accion={accion}
            modulo={modulo}
            modulos={modulos.filter((m) => m.predefinido !== "personal")}
            campos={campos}
            onListo={terminarAccion}
            onCancelar={() => setAccion(null)}
            onSesionVencida={sesionVencida}
          />
        )}

        {tabla !== null && campos !== null && permisos.crear && !accion && agregando && (
          <AgregarRegistro
            modulo={modulo}
            modulos={modulos}
            campos={campos}
            onTerminar={terminarAgregar}
            onSesionVencida={sesionVencida}
          />
        )}
      </section>
    </div>
  );
}

/* ============================================================
   Barra lateral
   ============================================================ */

function BarraLateral({
  usuario,
  negocio,
  modulos,
  seleccionado,
  onElegir,
  onConfigurar,
  onDashboard,
  seccion,
  onSalir,
}: {
  usuario: Usuario;
  negocio: NegocioGuardado;
  modulos: Modulo[] | null;
  seleccionado: number | null;
  onElegir: (id: number) => void;
  onConfigurar: () => void;
  onDashboard: () => void;
  /** Qué parte del gestor está abierta (para marcarla en el menú). */
  seccion: "dashboard" | "datos" | "configurar";
  onSalir: () => void;
}) {
  const texto = textoSobre(negocio.colorPrimario);
  const textoActivo = textoSobre(negocio.colorSecundario);
  const esDueno = usuario.tipo === "DUENO";
  const configurando = seccion === "configurar";
  const enDashboard = seccion === "dashboard";

  return (
    <div
      className="flex h-full flex-col"
      style={{ backgroundColor: negocio.colorPrimario, color: texto }}
    >
      <div className="px-5 pb-4 pt-5">
        <div className="flex items-center gap-3">
          {negocio.logoUrl ? (
            <img
              src={negocio.logoUrl}
              alt={`Logo de ${negocio.nombre}`}
              className="size-10 shrink-0 rounded-xl bg-white object-contain p-0.5"
            />
          ) : (
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/20">
              <Building2 className="size-5" />
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate font-bold leading-tight">{negocio.nombre}</p>
            {esDueno ? (
              <Link
                to="/sistemas"
                className="text-xs underline-offset-2 opacity-80 hover:underline hover:opacity-100"
              >
                Cambiar de sistema
              </Link>
            ) : (
              <p className="text-xs opacity-80">Gestor de inventario</p>
            )}
          </div>
        </div>
      </div>

      <div className="px-3 pt-2">
        <button
          type="button"
          onClick={onDashboard}
          aria-current={enDashboard ? "page" : undefined}
          className={cn(
            "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors",
            enDashboard ? "shadow-sm" : "opacity-85 hover:bg-white/10 hover:opacity-100",
          )}
          style={
            enDashboard
              ? { backgroundColor: negocio.colorSecundario, color: textoActivo }
              : undefined
          }
        >
          <LayoutDashboard className="size-[18px] shrink-0" />
          Dashboard
        </button>
      </div>

      <p className="px-5 pb-2 pt-3 text-[11px] font-semibold uppercase tracking-widest opacity-70">
        Módulos{modulos ? ` · ${modulos.length}` : ""}
      </p>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3" aria-label="Módulos">
        {modulos === null && (
          <div className="space-y-2 px-2" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-9 animate-pulse rounded-lg bg-white/15" />
            ))}
          </div>
        )}
        {modulos?.map((m) => {
          const activo = seccion === "datos" && m.id === seleccionado;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onElegir(m.id)}
              aria-current={activo ? "page" : undefined}
              className={cn(
                "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors",
                activo ? "shadow-sm" : "opacity-85 hover:bg-white/10 hover:opacity-100",
              )}
              style={
                activo
                  ? { backgroundColor: negocio.colorSecundario, color: textoActivo }
                  : undefined
              }
            >
              <IconoModulo modulo={m} className="size-[18px] shrink-0" />
              <span className="truncate">{m.nombre}</span>
            </button>
          );
        })}
      </nav>

      <div className="space-y-1 border-t border-white/15 px-3 py-4">
        <p className="truncate px-3 pb-2 text-xs opacity-70">{usuario.correo}</p>
        {esDueno && (
          <button
            type="button"
            onClick={onConfigurar}
            aria-current={configurando ? "page" : undefined}
            className={cn(
              "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors",
              configurando ? "shadow-sm" : "opacity-85 hover:bg-white/10 hover:opacity-100",
            )}
            style={
              configurando
                ? { backgroundColor: negocio.colorSecundario, color: textoActivo }
                : undefined
            }
          >
            <Settings className="size-[18px] shrink-0" />
            Configurar
          </button>
        )}
        <button
          type="button"
          onClick={onSalir}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium opacity-85 transition-colors hover:bg-white/10 hover:opacity-100"
        >
          <LogOut className="size-[18px] shrink-0" />
          Cerrar sesión
        </button>
      </div>
    </div>
  );
}

/* ============================================================
   Gestor
   ============================================================ */

type Vista =
  | { tipo: "dashboard" }
  | { tipo: "datos" }
  | { tipo: "modulos" }
  | { tipo: "campos"; modulo: Modulo };

function Gestor({ usuario, negocio }: { usuario: Usuario; negocio: NegocioGuardado }) {
  const navigate = useNavigate();
  const [modulos, setModulos] = useState<Modulo[] | null>(null);
  const [errorModulos, setErrorModulos] = useState<string | null>(null);
  const [seleccionado, setSeleccionado] = useState<number | null>(null);
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [intento, setIntento] = useState(0);
  // Al entrar se ve el Dashboard.
  const [vista, setVista] = useState<Vista>({ tipo: "dashboard" });

  const salir = () => {
    cerrarSesion();
    navigate({ to: "/login" });
  };

  useEffect(() => {
    let vigente = true;
    setErrorModulos(null);
    listarModulos()
      .then((lista) => {
        if (!vigente) return;
        setModulos(lista);
        // Si el módulo elegido ya no está en el menú (se ocultó o eliminó), pasa al primero.
        setSeleccionado((actual) =>
          actual !== null && lista.some((m) => m.id === actual) ? actual : (lista[0]?.id ?? null),
        );
      })
      .catch((e: unknown) => {
        if (!vigente) return;
        if (e instanceof ApiError && e.status === 401) {
          cerrarSesion();
          navigate({ to: "/login", replace: true });
        } else {
          setErrorModulos(mensajeDeError(e));
        }
      });
    return () => {
      vigente = false;
    };
  }, [intento, navigate]);

  const modulo = modulos?.find((m) => m.id === seleccionado) ?? null;
  const movimientos = modulos?.find((m) => m.predefinido === "movimientos") ?? null;

  const elegir = (id: number) => {
    setSeleccionado(id);
    setVista({ tipo: "datos" });
    setMenuAbierto(false);
  };

  const configurar = () => {
    setVista({ tipo: "modulos" });
    setMenuAbierto(false);
  };

  const barra = (
    <BarraLateral
      usuario={usuario}
      negocio={negocio}
      modulos={modulos}
      seleccionado={seleccionado}
      onElegir={elegir}
      onConfigurar={configurar}
      onDashboard={() => {
        setVista({ tipo: "dashboard" });
        setMenuAbierto(false);
      }}
      seccion={
        vista.tipo === "dashboard" ? "dashboard" : vista.tipo === "datos" ? "datos" : "configurar"
      }
      onSalir={salir}
    />
  );

  const coloresNegocio = {
    "--negocio-principal": negocio.colorPrimario,
    "--negocio-principal-fg": textoSobre(negocio.colorPrimario),
    "--negocio-sec": negocio.colorSecundario,
    "--negocio-sec-fg": textoSobre(negocio.colorSecundario),
  } as CSSProperties;

  // Las ventanas (modales) se dibujan fuera de este contenedor: se copian los colores en <html>.
  useEffect(() => {
    const raiz = document.documentElement.style;
    const valores = coloresNegocio as Record<string, string>;
    for (const [k, v] of Object.entries(valores)) raiz.setProperty(k, v);
    return () => {
      for (const k of Object.keys(valores)) raiz.removeProperty(k);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [negocio.colorPrimario, negocio.colorSecundario]);

  return (
    <div className="min-h-screen bg-background" style={coloresNegocio}>
      {/* Barra superior solo en pantallas chicas */}
      <header
        className="sticky top-0 z-30 flex h-14 items-center gap-3 px-4 lg:hidden"
        style={{
          backgroundColor: negocio.colorPrimario,
          color: textoSobre(negocio.colorPrimario),
        }}
      >
        <button
          type="button"
          onClick={() => setMenuAbierto(true)}
          aria-label="Abrir menú"
          className="grid size-9 place-items-center rounded-lg hover:bg-white/15"
        >
          <Menu className="size-5" />
        </button>
        <span className="truncate font-bold">{negocio.nombre}</span>
      </header>

      {/* Barra fija en pantallas grandes */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 lg:block">{barra}</aside>

      {/* Cajón en pantallas chicas */}
      {menuAbierto && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setMenuAbierto(false)}
            className="absolute inset-0 bg-black/50"
          />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85%] shadow-xl">
            {barra}
            <button
              type="button"
              onClick={() => setMenuAbierto(false)}
              aria-label="Cerrar menú"
              className="absolute right-3 top-3 grid size-8 place-items-center rounded-lg hover:bg-white/15"
              style={{ color: textoSobre(negocio.colorPrimario) }}
            >
              <X className="size-4" />
            </button>
          </aside>
        </div>
      )}

      <main className="lg:pl-64">
        {errorModulos && (
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
            <div
              role="alert"
              className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
            >
              <AlertCircle className="size-4 shrink-0" />
              <span className="flex-1">{errorModulos}</span>
              <button
                type="button"
                onClick={() => setIntento((n) => n + 1)}
                className="font-semibold underline underline-offset-2"
              >
                Reintentar
              </button>
            </div>
          </div>
        )}

        {vista.tipo === "datos" && !errorModulos && modulos !== null && modulos.length === 0 && (
          <div className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6">
            <p className="font-semibold text-foreground">No tienes módulos disponibles</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Pídele al dueño del negocio que te dé acceso a algún módulo.
            </p>
          </div>
        )}

        {vista.tipo === "dashboard" && !errorModulos && modulos !== null && (
          <Suspense
            fallback={<p className="px-6 py-10 text-sm text-muted-foreground">Cargando…</p>}
          >
            <Dashboard negocio={negocio} modulos={modulos} onSesionVencida={salir} />
          </Suspense>
        )}

        {vista.tipo === "modulos" && (
          <ConfigModulos
            negocio={negocio}
            onAbrirCampos={(m) => setVista({ tipo: "campos", modulo: m })}
            onCambio={() => setIntento((n) => n + 1)}
            onSesionVencida={salir}
          />
        )}

        {vista.tipo === "campos" && (
          <ConfigCampos
            key={vista.modulo.id}
            modulo={vista.modulo}
            negocio={negocio}
            onVolver={() => setVista({ tipo: "modulos" })}
            onSesionVencida={salir}
          />
        )}

        {vista.tipo === "datos" && modulo && (
          <VistaModulo
            key={modulo.id}
            modulo={modulo}
            modulos={modulos ?? []}
            negocio={negocio}
            // Personal solo lo gestiona el dueño; en el resto manda el permiso de cada módulo.
            permisos={{
              crear:
                modulo.predefinido === "personal"
                  ? usuario.tipo === "DUENO"
                  : puedeEn(usuario, modulo.id, "crear"),
              editar:
                modulo.predefinido === "personal"
                  ? usuario.tipo === "DUENO"
                  : puedeEn(usuario, modulo.id, "editar"),
              eliminar:
                modulo.predefinido === "personal"
                  ? usuario.tipo === "DUENO"
                  : puedeEn(usuario, modulo.id, "eliminar"),
            }}
            moverStock={!!movimientos && puedeEn(usuario, movimientos.id, "crear")}
            onSesionVencida={salir}
          />
        )}
      </main>
    </div>
  );
}

/* ============================================================
   Ruta
   ============================================================ */

function Panel() {
  const navigate = useNavigate();
  const { cargando, usuario } = useSesion();

  useEffect(() => {
    if (cargando) return;
    if (!usuario) navigate({ to: "/login", replace: true });
    else if (!usuario.negocio) navigate({ to: "/sistemas", replace: true });
  }, [cargando, usuario, navigate]);

  if (cargando || !usuario || !usuario.negocio) {
    return <div className="min-h-screen bg-background" aria-busy="true" />;
  }

  return <Gestor usuario={usuario} negocio={usuario.negocio} />;
}
