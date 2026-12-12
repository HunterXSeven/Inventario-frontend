import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { Plus, ScanBarcode, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { AlertaError, claseInput } from "@/components/gestor/comunes";
import {
  Botones,
  Etiqueta,
  RejillaCampos,
  TablaPermisos,
  useEnvio,
} from "@/components/gestor/formularios";
import type { PropsForm } from "@/components/gestor/formularios";
import { EntradaContrasena, ReglasContrasena } from "@/components/gestor/EntradaContrasena";
import { Ventana } from "@/components/gestor/Ventana";
import { ApiError } from "@/lib/api";
import { mensajeDeError } from "@/lib/gestor";
import type { Campo, Modulo } from "@/lib/gestor";
import {
  TIPOS_MOVIMIENTO,
  aNumero,
  claveCampo,
  crearMovimiento,
  crearProducto,
  crearRegistro,
  crearVenta,
  buscarProductos,
  listarProductosParaElegir,
  porCodigo,
  sumarALinea,
  totalEstimado,
  validarMovimiento,
  validarProducto,
  validarRegistro,
  validarStock,
  validarVenta,
} from "@/lib/registros";
import {
  cambiarPermiso,
  crearPersonal,
  filasIniciales,
  guardarPermisos,
  validarPersonal,
} from "@/lib/personal";
import type { Accion, FilaPermiso } from "@/lib/personal";
import type {
  LineaVenta,
  OpcionProducto,
  TipoMovimiento,
  Valores,
  Validacion,
} from "@/lib/registros";

const soles = (n: number) => `S/ ${n.toFixed(2)}`;

/* ------------------------------------------------------------
   Botón "Agregar registro" (va en la barra de arriba) y formulario que abre
   ------------------------------------------------------------ */

export function BotonAgregar({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-full bg-principal px-4 py-2 text-sm font-semibold text-principal-fg shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
    >
      <Plus className="size-4" />
      Agregar registro
    </button>
  );
}

export function AgregarRegistro({
  modulo,
  modulos,
  campos,
  onTerminar,
  onSesionVencida,
}: {
  modulo: Modulo;
  /** Módulos del menú: Personal los usa para elegir los permisos. */
  modulos: Modulo[];
  campos: Campo[];
  /** Se llama al guardar (con el mensaje de éxito) o al cancelar (null). */
  onTerminar: (mensaje: string | null) => void;
  onSesionVencida: (e: unknown) => boolean;
}) {
  const terminar = onTerminar;
  const titulo =
    modulo.predefinido === "ventas"
      ? "Nueva venta"
      : modulo.predefinido === "movimientos"
        ? "Registrar movimiento"
        : `Nuevo registro en ${modulo.nombre}`;

  return (
    <Ventana
      titulo={titulo}
      ancho={
        modulo.predefinido === "ventas" || modulo.predefinido === "personal"
          ? "xl"
          : modulo.predefinido === "movimientos"
            ? "md"
            : "lg"
      }
      onCerrar={() => terminar(null)}
    >
      <div>
        {modulo.predefinido === "productos" ? (
          <FormProducto
            campos={campos}
            onListo={() => terminar("Producto agregado.")}
            onCancelar={() => terminar(null)}
            onSesionVencida={onSesionVencida}
          />
        ) : modulo.predefinido === "movimientos" ? (
          <FormMovimiento
            onListo={() => terminar("Movimiento registrado.")}
            onCancelar={() => terminar(null)}
            onSesionVencida={onSesionVencida}
          />
        ) : modulo.predefinido === "ventas" ? (
          <FormVenta
            clienteVisible={campos.some((c) => c.columna === "cliente")}
            onListo={() => terminar("Venta registrada.")}
            onCancelar={() => terminar(null)}
            onSesionVencida={onSesionVencida}
          />
        ) : modulo.predefinido === "personal" ? (
          <FormPersonal
            campos={campos}
            modulos={modulos}
            onListo={() => terminar("Empleado registrado.")}
            onCancelar={() => terminar(null)}
            onSesionVencida={onSesionVencida}
          />
        ) : (
          <FormPersonalizado
            modulo={modulo}
            campos={campos}
            onListo={() => terminar("Registro agregado.")}
            onCancelar={() => terminar(null)}
            onSesionVencida={onSesionVencida}
          />
        )}
      </div>
    </Ventana>
  );
}

/* ------------------------------------------------------------
   Productos
   ------------------------------------------------------------ */

function FormProducto({ campos, ...props }: PropsForm & { campos: Campo[] }) {
  const [valores, setValores] = useState<Valores>({});
  const [archivo, setArchivo] = useState<File | null>(null);
  const [quitar, setQuitar] = useState(false);
  const { error, enviando, enviar } = useEnvio(props);

  const alEnviar = (e: FormEvent) => {
    e.preventDefault();
    void enviar(validarProducto(campos, valores), () => crearProducto(campos, valores, archivo));
  };

  return (
    <form onSubmit={alEnviar} noValidate className="space-y-4">
      <RejillaCampos
        campos={campos}
        valores={valores}
        clave={claveCampo}
        onCambio={(k, v) => setValores((a) => ({ ...a, [k]: v }))}
        imagen={{ archivo, quitar, onArchivo: setArchivo, onQuitar: setQuitar }}
      />
      {error && <AlertaError mensaje={error} />}
      <Botones enviando={enviando} onCancelar={props.onCancelar} />
    </form>
  );
}

/* ------------------------------------------------------------
   Productos para elegir (compartido por movimientos y ventas)
   ------------------------------------------------------------ */

type Productos =
  | { estado: "cargando" }
  | { estado: "error"; mensaje: string }
  | { estado: "listo"; lista: OpcionProducto[] };

function useProductos(onSesionVencida: (e: unknown) => boolean): Productos {
  const [productos, setProductos] = useState<Productos>({ estado: "cargando" });
  useEffect(() => {
    let vigente = true;
    listarProductosParaElegir()
      .then((lista) => vigente && setProductos({ estado: "listo", lista }))
      .catch((e: unknown) => {
        if (!vigente || onSesionVencida(e)) return;
        setProductos({
          estado: "error",
          mensaje:
            e instanceof ApiError && e.status === 403
              ? "Para elegir productos necesitas también permiso de ver el módulo Productos. Pídeselo al dueño."
              : mensajeDeError(e),
        });
      });
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return productos;
}

function SinProductos({ productos }: { productos: Productos }) {
  if (productos.estado === "cargando")
    return <p className="text-sm text-muted-foreground">Cargando productos…</p>;
  if (productos.estado === "error") return <AlertaError mensaje={productos.mensaje} />;
  if (productos.lista.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        Primero agrega al menos un producto en el módulo Productos.
      </p>
    );
  return null;
}

function SelectorProducto({
  valor,
  lista,
  onCambio,
  etiqueta,
}: {
  valor: string;
  lista: OpcionProducto[];
  onCambio: (v: string) => void;
  etiqueta: string;
}) {
  return (
    <select
      aria-label={etiqueta}
      value={valor}
      onChange={(e) => onCambio(e.target.value)}
      className={claseInput}
    >
      <option value="">Elige un producto…</option>
      {lista.map((p) => (
        <option key={p.id} value={String(p.id)}>
          {p.nombre}
          {p.stock !== null ? ` (stock ${p.stock})` : ""}
        </option>
      ))}
    </select>
  );
}

/* ------------------------------------------------------------
   Movimientos
   ------------------------------------------------------------ */

/** Producto ya elegido (cuando se registra el movimiento desde la fila del producto). */
export interface ProductoFijo {
  id: string;
  nombre: string;
  stock: number | null;
}

export function FormMovimiento({ producto, ...props }: PropsForm & { producto?: ProductoFijo }) {
  return producto ? (
    <CamposMovimiento {...props} productos={{ estado: "listo", lista: [] }} fijo={producto} />
  ) : (
    <FormMovimientoConLista {...props} />
  );
}

function FormMovimientoConLista(props: PropsForm) {
  const productos = useProductos(props.onSesionVencida);
  return <CamposMovimiento {...props} productos={productos} />;
}

function CamposMovimiento({
  productos,
  fijo,
  ...props
}: PropsForm & { productos: Productos; fijo?: ProductoFijo }) {
  const [idproducto, setIdproducto] = useState(fijo?.id ?? "");
  const [tipo, setTipo] = useState<TipoMovimiento>("Entrada");
  const [cantidad, setCantidad] = useState("");
  const [motivo, setMotivo] = useState("");
  const { error, enviando, enviar } = useEnvio(props);

  const datos = { idproducto, tipo, cantidad, motivo };
  const alEnviar = (e: FormEvent) => {
    e.preventDefault();
    void enviar(validarMovimiento(datos), () => crearMovimiento(datos));
  };

  const hayProductos = !!fijo || (productos.estado === "listo" && productos.lista.length > 0);

  return (
    <form onSubmit={alEnviar} noValidate className="space-y-4">
      {fijo ? (
        <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-border bg-muted/40 px-4 py-3">
          <p className="font-semibold text-foreground">{fijo.nombre}</p>
          {fijo.stock !== null && (
            <p className="text-sm text-muted-foreground">
              Stock actual: <span className="font-semibold text-foreground">{fijo.stock}</span>
            </p>
          )}
        </div>
      ) : (
        <SinProductos productos={productos} />
      )}
      {hayProductos && (
        <div className="grid gap-4 sm:grid-cols-2">
          {!fijo && productos.estado === "listo" && (
            <div className="sm:col-span-2">
              <Etiqueta texto="Producto" obligatorio>
                <SelectorProducto
                  etiqueta="Producto"
                  valor={idproducto}
                  lista={productos.lista}
                  onCambio={setIdproducto}
                />
              </Etiqueta>
            </div>
          )}
          <Etiqueta texto="Tipo" obligatorio>
            <select
              aria-label="Tipo"
              value={tipo}
              onChange={(e) => setTipo(e.target.value as TipoMovimiento)}
              className={claseInput}
            >
              {TIPOS_MOVIMIENTO.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Etiqueta>
          <Etiqueta texto={tipo === "Ajuste" ? "Stock resultante" : "Cantidad"} obligatorio>
            <input
              type="number"
              min={0}
              step={1}
              aria-label={tipo === "Ajuste" ? "Stock resultante" : "Cantidad"}
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              className={claseInput}
            />
          </Etiqueta>
          <div className="sm:col-span-2">
            <Etiqueta texto="Motivo">
              <input
                type="text"
                aria-label="Motivo"
                maxLength={100}
                placeholder="Ej. Compra al proveedor"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                className={claseInput}
              />
            </Etiqueta>
          </div>
        </div>
      )}
      {hayProductos && tipo === "Ajuste" && (
        <p className="text-xs text-muted-foreground">
          En un ajuste indicas cuántas unidades quedan en total, no cuántas suman o restan.
        </p>
      )}
      {error && <AlertaError mensaje={error} />}
      <Botones enviando={enviando} onCancelar={props.onCancelar} />
    </form>
  );
}

/* ------------------------------------------------------------
   Ventas
   ------------------------------------------------------------ */

function FormVenta({ clienteVisible, ...props }: PropsForm & { clienteVisible: boolean }) {
  const productos = useProductos(props.onSesionVencida);
  const [cliente, setCliente] = useState("");
  const [lineas, setLineas] = useState<LineaVenta[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [cantidad, setCantidad] = useState("1");
  const [resaltado, setResaltado] = useState(0);
  const [abierta, setAbierta] = useState(false);
  const [avisoAgregar, setAvisoAgregar] = useState<string | null>(null);
  const buscador = useRef<HTMLInputElement>(null);
  const { error, enviando, enviar } = useEnvio(props);

  const lista = productos.estado === "listo" ? productos.lista : [];
  const sugerencias = buscarProductos(lista, busqueda);
  const mostrarSugerencias = abierta && sugerencias.length > 0;

  const productoDe = (l: LineaVenta) => lista.find((x) => String(x.id) === l.idproducto);

  /** Agrega el producto elegido (o el que corresponde a lo escrito) con la cantidad indicada. */
  const agregar = (elegido?: OpcionProducto) => {
    const p = elegido ?? porCodigo(lista, busqueda) ?? sugerencias[resaltado] ?? null;
    // Si no se puede agregar, se cierra la lista para que el aviso quede a la vista.
    setAbierta(false);
    if (!p) {
      setAvisoAgregar(
        busqueda.trim()
          ? "No encontramos un producto con ese nombre o código."
          : "Escribe el nombre o escanea el código de barras.",
      );
      return;
    }
    const n = aNumero(cantidad);
    if (n === null || !Number.isInteger(n) || n <= 0) {
      setAvisoAgregar("La cantidad debe ser un número entero mayor que cero.");
      return;
    }
    const yaPuesto = aNumero(lineas.find((l) => l.idproducto === String(p.id))?.cantidad) ?? 0;
    if (p.stock !== null && yaPuesto + n > p.stock) {
      setAvisoAgregar(
        p.stock === 0
          ? `${p.nombre} no tiene stock.`
          : `Solo hay ${p.stock} ${p.stock === 1 ? "unidad" : "unidades"} de ${p.nombre} en stock${yaPuesto ? ` (ya tienes ${yaPuesto} en la venta)` : ""}.`,
      );
      return;
    }
    setLineas((ls) => sumarALinea(ls, p.id, n));
    setBusqueda("");
    setCantidad("1");
    setResaltado(0);
    setAbierta(false);
    setAvisoAgregar(null);
    buscador.current?.focus();
  };

  const alTeclear = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && sugerencias.length > 0) {
      e.preventDefault();
      setAbierta(true);
      setResaltado((i) => (i + 1) % sugerencias.length);
    } else if (e.key === "ArrowUp" && sugerencias.length > 0) {
      e.preventDefault();
      setAbierta(true);
      setResaltado((i) => (i - 1 + sugerencias.length) % sugerencias.length);
    } else if (e.key === "Enter") {
      // Enter (o la lectora de códigos) agrega el producto; no envía la venta.
      e.preventDefault();
      agregar();
    } else if (e.key === "Escape" && mostrarSugerencias) {
      e.preventDefault();
      e.stopPropagation();
      setAbierta(false);
    }
  };

  const cambiarCantidad = (i: number, valor: string) =>
    setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, cantidad: valor } : l)));

  const alEnviar = (e: FormEvent) => {
    e.preventDefault();
    const v = validarVenta(cliente, lineas);
    void enviar(v.ok ? validarStock(lineas, lista) : v, () => crearVenta(cliente, lineas));
  };

  const hayProductos = productos.estado === "listo" && productos.lista.length > 0;
  const total = hayProductos ? totalEstimado(lineas, productos.lista) : 0;
  const idLista = "venta-sugerencias";

  return (
    <form onSubmit={alEnviar} noValidate className="space-y-5">
      <SinProductos productos={productos} />
      {hayProductos && (
        <>
          {clienteVisible && (
            <div className="max-w-sm">
              <Etiqueta texto="Cliente">
                <input
                  type="text"
                  aria-label="Cliente"
                  maxLength={100}
                  placeholder="Clientes varios"
                  value={cliente}
                  onChange={(e) => setCliente(e.target.value)}
                  className={claseInput}
                />
              </Etiqueta>
            </div>
          )}

          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Añadir productos
            </p>
            <div className="flex flex-wrap items-start gap-2">
              <div className="relative min-w-[14rem] flex-1">
                <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  ref={buscador}
                  type="text"
                  role="combobox"
                  aria-label="Buscar producto"
                  aria-autocomplete="list"
                  aria-expanded={mostrarSugerencias}
                  aria-controls={idLista}
                  aria-activedescendant={mostrarSugerencias ? `${idLista}-${resaltado}` : undefined}
                  autoComplete="off"
                  autoFocus
                  placeholder="Código de barras o nombre del producto…"
                  value={busqueda}
                  onChange={(e) => {
                    setBusqueda(e.target.value);
                    setResaltado(0);
                    setAbierta(true);
                    setAvisoAgregar(null);
                  }}
                  onFocus={() => setAbierta(true)}
                  onBlur={() => setAbierta(false)}
                  onKeyDown={alTeclear}
                  className={cn(claseInput, "pl-9")}
                />
                {mostrarSugerencias && (
                  <ul
                    id={idLista}
                    role="listbox"
                    aria-label="Productos encontrados"
                    className="absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-xl border border-border bg-card py-1 shadow-lg"
                  >
                    {sugerencias.map((p, i) => {
                      const sinStock = p.stock !== null && p.stock <= 0;
                      return (
                        <li
                          key={p.id}
                          id={`${idLista}-${i}`}
                          role="option"
                          aria-selected={i === resaltado}
                          // mousedown para que el input no pierda el foco antes de elegir.
                          onMouseDown={(e) => {
                            e.preventDefault();
                            agregar(p);
                          }}
                          onMouseEnter={() => setResaltado(i)}
                          className={cn(
                            "flex cursor-pointer items-center gap-3 px-3 py-2 text-sm",
                            i === resaltado && "bg-primary/10",
                          )}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium text-foreground">
                              {p.nombre}
                            </span>
                            {p.codigo && (
                              <span className="block truncate text-xs text-muted-foreground">
                                {p.codigo}
                              </span>
                            )}
                          </span>
                          <span
                            className={cn(
                              "shrink-0 text-xs",
                              sinStock ? "font-semibold text-destructive" : "text-muted-foreground",
                            )}
                          >
                            {p.stock === null ? "" : sinStock ? "Sin stock" : `Stock ${p.stock}`}
                          </span>
                          <span className="w-20 shrink-0 text-right font-semibold tabular-nums text-foreground">
                            {p.precio !== null ? soles(p.precio) : "—"}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              <input
                type="number"
                min={1}
                step={1}
                aria-label="Cantidad a agregar"
                value={cantidad}
                onChange={(e) => setCantidad(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    agregar();
                  }
                }}
                className={cn(claseInput, "w-20 text-center")}
              />
              <button
                type="button"
                onClick={() => agregar()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-principal px-4 py-2 text-sm font-semibold text-principal-fg shadow-sm transition-opacity hover:opacity-90"
              >
                <Plus className="size-4" />
                Agregar
              </button>
            </div>
            {avisoAgregar ? (
              <p role="alert" className="mt-1.5 text-xs font-medium text-destructive">
                {avisoAgregar}
              </p>
            ) : (
              <p className="mt-1.5 text-xs text-muted-foreground">
                Escanea el código de barras o escribe el nombre y pulsa Enter. Si vuelves a agregar
                un producto, se suma a su cantidad.
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">O elígelo de la lista:</span>
              <div className="min-w-[14rem] flex-1">
                <SelectorProducto
                  etiqueta="Elegir producto de la lista"
                  valor=""
                  lista={lista}
                  onCambio={(id) => {
                    const p = lista.find((x) => String(x.id) === id);
                    if (p) agregar(p);
                  }}
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[32rem] text-sm">
              <thead>
                <tr className="bg-principal text-left text-xs font-semibold uppercase tracking-wide text-principal-fg">
                  <th scope="col" className="px-4 py-2.5">
                    Producto
                  </th>
                  <th scope="col" className="w-28 px-4 py-2.5 text-center">
                    Cantidad
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    Precio U.
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    Subtotal
                  </th>
                  <th scope="col" className="w-12 px-2 py-2.5">
                    <span className="sr-only">Quitar</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lineas.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                      Todavía no agregas productos a la venta.
                    </td>
                  </tr>
                )}
                {lineas.map((l, i) => {
                  const p = productoDe(l);
                  const n = aNumero(l.cantidad);
                  const excede = !!p && p.stock !== null && n !== null && n > p.stock;
                  return (
                    <tr key={l.idproducto} className="border-t border-border/70">
                      <td className="px-4 py-2.5 font-medium text-foreground">
                        {p?.nombre ?? "—"}
                        {excede && (
                          <span className="block text-xs font-normal text-destructive">
                            Solo hay {p.stock} en stock
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2">
                        <input
                          type="number"
                          min={1}
                          step={1}
                          aria-label={`Cantidad de ${p?.nombre ?? "producto"}`}
                          value={l.cantidad}
                          onChange={(e) => cambiarCantidad(i, e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                          className={cn(
                            claseInput,
                            "w-20 py-1.5 text-center",
                            excede && "border-destructive",
                          )}
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                        {p && p.precio !== null ? soles(p.precio) : "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-foreground">
                        {p && p.precio !== null && n !== null && n > 0 ? soles(p.precio * n) : "—"}
                      </td>
                      <td className="px-2 py-2 text-center">
                        <button
                          type="button"
                          title="Quitar de la venta"
                          aria-label={`Quitar ${p?.nombre ?? "producto"}`}
                          onClick={() => setLineas((ls) => ls.filter((_, j) => j !== i))}
                          className="grid size-8 place-items-center rounded-lg text-destructive transition-colors hover:bg-destructive/10"
                        >
                          <X className="size-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="text-right text-lg text-muted-foreground">
            Total general:{" "}
            <span className="font-bold tabular-nums text-foreground">{soles(total)}</span>
          </p>
        </>
      )}
      {error && <AlertaError mensaje={error} />}
      <Botones
        enviando={enviando}
        onCancelar={props.onCancelar}
        texto="Registrar venta"
        deshabilitado={hayProductos && lineas.length === 0}
      />
    </form>
  );
}

/* ------------------------------------------------------------
   Módulos personalizados
   ------------------------------------------------------------ */

function FormPersonalizado({
  modulo,
  campos,
  ...props
}: PropsForm & { modulo: Modulo; campos: Campo[] }) {
  const [valores, setValores] = useState<Valores>({});
  const { error, enviando, enviar } = useEnvio(props);

  const alEnviar = (e: FormEvent) => {
    e.preventDefault();
    void enviar(validarRegistro(campos, valores), () => crearRegistro(modulo.id, campos, valores));
  };

  if (campos.length === 0) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Este módulo todavía no tiene campos. Agrégalos desde Configurar.
        </p>
        <button
          type="button"
          onClick={props.onCancelar}
          className="rounded-full border border-border bg-card px-6 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-primary/40"
        >
          Cerrar
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={alEnviar} noValidate className="space-y-4">
      <RejillaCampos
        campos={campos}
        valores={valores}
        clave={(c) => `c${c.id}`}
        onCambio={(k, v) => setValores((a) => ({ ...a, [k]: v }))}
      />
      {error && <AlertaError mensaje={error} />}
      <Botones enviando={enviando} onCancelar={props.onCancelar} />
    </form>
  );
}

/* ------------------------------------------------------------
   Personal: datos de la cuenta + permisos por módulo
   ------------------------------------------------------------ */

function FormPersonal({
  campos,
  modulos,
  ...props
}: PropsForm & { campos: Campo[]; modulos: Modulo[] }) {
  const [datos, setDatos] = useState({ nombre: "", dni: "", correo: "", contrasena: "" });
  const [confirmar, setConfirmar] = useState("");
  const [filas, setFilas] = useState<FilaPermiso[]>(() => filasIniciales(modulos));
  // Si el empleado se creó pero fallaron los permisos, un reintento no lo crea otra vez.
  const [creadoId, setCreadoId] = useState<number | null>(null);
  const { error, enviando, enviar } = useEnvio(props);

  const etiquetaDe = (columna: string, respaldo: string) =>
    campos.find((c) => c.columna === columna)?.nombre ?? respaldo;
  const dniVisible = campos.some((c) => c.columna === "dni");

  const cambiar = (idmodulo: number, accion: Accion, valor: boolean) =>
    setFilas((fs) =>
      fs.map((f) => (f.idmodulo === idmodulo ? cambiarPermiso(f, accion, valor) : f)),
    );

  const alEnviar = (e: FormEvent) => {
    e.preventDefault();
    void enviar(creadoId === null ? validarPersonal(datos, confirmar) : { ok: true }, async () => {
      let id = creadoId;
      if (id === null) {
        id = await crearPersonal(datos);
        setCreadoId(id);
      }
      try {
        await guardarPermisos(id, filas);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) throw err;
        throw new ApiError(
          0,
          `El empleado ya se registró, pero no pudimos guardar sus permisos: ${mensajeDeError(err)} Pulsa Guardar para reintentar.`,
        );
      }
    });
  };

  const bloqueado = creadoId !== null;

  return (
    <form onSubmit={alEnviar} noValidate className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Etiqueta texto={etiquetaDe("nombre", "Nombre")} obligatorio>
          <input
            type="text"
            aria-label={etiquetaDe("nombre", "Nombre")}
            value={datos.nombre}
            disabled={bloqueado}
            onChange={(e) => setDatos((d) => ({ ...d, nombre: e.target.value }))}
            className={claseInput}
          />
        </Etiqueta>
        {dniVisible && (
          <Etiqueta texto={etiquetaDe("dni", "DNI")}>
            <input
              type="text"
              aria-label={etiquetaDe("dni", "DNI")}
              inputMode="numeric"
              value={datos.dni}
              disabled={bloqueado}
              onChange={(e) => setDatos((d) => ({ ...d, dni: e.target.value }))}
              className={claseInput}
            />
          </Etiqueta>
        )}
        <Etiqueta texto={etiquetaDe("correo", "Correo")} obligatorio>
          <input
            type="email"
            aria-label={etiquetaDe("correo", "Correo")}
            autoComplete="off"
            value={datos.correo}
            disabled={bloqueado}
            onChange={(e) => setDatos((d) => ({ ...d, correo: e.target.value }))}
            className={claseInput}
          />
        </Etiqueta>
        <div>
          <Etiqueta texto="Contraseña" obligatorio>
            <EntradaContrasena
              etiqueta="Contraseña"
              valor={datos.contrasena}
              bloqueado={bloqueado}
              onCambio={(v) => setDatos((d) => ({ ...d, contrasena: v }))}
            />
          </Etiqueta>
          <ReglasContrasena contrasena={datos.contrasena} />
        </div>
        <Etiqueta texto="Confirmar contraseña" obligatorio>
          <EntradaContrasena
            etiqueta="Confirmar contraseña"
            valor={confirmar}
            bloqueado={bloqueado}
            placeholder="Repite la contraseña"
            onCambio={setConfirmar}
          />
        </Etiqueta>
      </div>

      <TablaPermisos filas={filas} onCambio={cambiar} />

      {error && <AlertaError mensaje={error} />}
      <Botones enviando={enviando} onCancelar={props.onCancelar} />
    </form>
  );
}
