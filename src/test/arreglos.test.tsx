import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { cerrarSesion } from "@/lib/auth";
import { aTexto, agruparPorDia, agruparPorSemana, lunesDe, sumarDias } from "@/lib/dashboard";
import type { VentaResumen } from "@/lib/dashboard";
import { nombreDeCampo } from "@/lib/gestor";
import { abrir, abrirPanel } from "@/test/ayudas";

/* ------------------------------------------------------------
   Backend simulado
   ------------------------------------------------------------ */

const HOY = aTexto(new Date());

const sistema = {
  idsistema: 7,
  nombrenegocio: "Bodega",
  colorprincipal: "#1e3a8a",
  colorsecundario: "#f59e0b",
  logourl: null,
};

const modulo = (idmodulo: number, nombremodulo: string, predefinido: string | null) => ({
  idmodulo,
  nombremodulo,
  predefinido,
  ocultable: false,
  visible: true,
});

const todos = [
  modulo(1, "Productos", "productos"),
  modulo(2, "Ventas", "ventas"),
  modulo(3, "Movimientos", "movimientos"),
];

const campos = [
  { idcampo: 1, nombrecampo: "Nombre", tipocampo: "texto", columna: "nombreProducto", orden: 1 },
  { idcampo: 2, nombrecampo: "Precio", tipocampo: "decimal", columna: "precio", orden: 2 },
  { idcampo: 3, nombrecampo: "Stock", tipocampo: "numero", columna: "stock", orden: 3 },
  { idcampo: 4, nombrecampo: "Código QR", tipocampo: "texto", columna: "codigoQR", orden: 4 },
];

const pagina = (contenido: unknown[], total = contenido.length) => ({
  contenido,
  pagina: 0,
  tamano: 20,
  total,
  paginas: 1,
});

const cemento = {
  idproducto: 1,
  nombreproducto: "Cemento",
  precio: 10,
  stock: 2,
  stockminimo: 5,
  codigoqr: "7750001",
};
const pintura = {
  ...cemento,
  idproducto: 2,
  nombreproducto: "Pintura",
  stock: 30,
  codigoqr: "7750002",
};
const clavos = { ...cemento, idproducto: 3, nombreproducto: "Clavos", stock: 50, codigoqr: null };

function simular(
  opciones: {
    modulos?: unknown[];
    usuario?: Record<string, unknown>;
    extra?: Record<string, unknown>;
  } = {},
) {
  const llamadas: { clave: string; cuerpo: unknown }[] = [];
  const desde = sumarDias(lunesDe(HOY), -49);
  const respuestas: Record<string, unknown> = {
    "GET /auth/yo": opciones.usuario ?? {
      correo: "m@correo.com",
      tipo: "DUENO",
      idsistema: 7,
      permisos: [],
    },
    "GET /sistemas/actual": sistema,
    "GET /modulos": opciones.modulos ?? todos,
    "GET /modulos/1/campos": campos,
    "GET /modulos/2/campos": [],
    "GET /modulos/3/campos": [],
    "GET /productos?pagina=0&tamano=20": pagina([cemento, pintura, clavos]),
    "GET /productos?pagina=0&tamano=100": pagina([cemento, pintura, clavos]),
    "GET /productos/stockbajo": [cemento],
    [`GET /ventas?pagina=0&tamano=100&desde=${desde}&hasta=${HOY}`]: pagina([
      { idventa: 7, personal: "Rosa", cliente: null, total: 4.6, fecha: HOY, hora: "16:38:08" },
      { idventa: 8, personal: null, cliente: "Ana", total: 20, fecha: HOY, hora: "17:02:00" },
      {
        idventa: 3,
        personal: null,
        cliente: null,
        total: 100,
        fecha: sumarDias(HOY, -3),
        hora: "09:00:00",
      },
    ]),
    [`GET /movimientos?pagina=0&tamano=1&desde=${HOY}&hasta=${HOY}`]: pagina([{}], 3),
    "POST /movimientos": null,
    ...opciones.extra,
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const clave = `${init.method} ${url.replace("http://localhost:9090", "")}`;
      llamadas.push({ clave, cuerpo: init.body ? JSON.parse(String(init.body)) : null });
      if (!(clave in respuestas))
        return new Response(JSON.stringify({ mensaje: `Sin simular: ${clave}` }), { status: 404 });
      const r = respuestas[clave];
      return new Response(r === null ? null : JSON.stringify(r), { status: 200 });
    }),
  );
  return llamadas;
}

beforeEach(() => {
  window.localStorage.clear();
  cerrarSesion();
  window.localStorage.setItem("cuadrastock:token", "T");
  vi.unstubAllGlobals();
});

/* ------------------------------------------------------------
   Dashboard
   ------------------------------------------------------------ */

describe("Dashboard: cálculos", () => {
  const venta = (fecha: string, total: number): VentaResumen => ({
    id: 1,
    numero: "V-0001",
    cliente: null,
    vendedor: "Administrador",
    total,
    fecha,
    hora: "10:00:00",
  });

  it("agrupa por día los últimos 7 días, terminando en hoy", () => {
    // 2026-12-12 es sábado
    const barras = agruparPorDia(
      [
        venta("2026-12-12", 10),
        venta("2026-12-12", 5.5),
        venta("2026-12-06", 3),
        venta("2026-12-05", 99),
      ],
      "2026-12-12",
    );
    expect(barras.map((b) => b.clave)).toEqual([
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
    ]);
    expect(barras[0]).toMatchObject({ total: 3, cantidad: 1, etiqueta: "dom 6" });
    expect(barras[6]).toMatchObject({ total: 15.5, cantidad: 2, etiqueta: "Hoy" });
  });

  it("agrupa por semana de lunes a domingo, la última es la actual", () => {
    expect(lunesDe("2026-12-12")).toBe("2026-12-07");
    expect(lunesDe("2026-12-07")).toBe("2026-12-07");
    expect(lunesDe("2026-12-06")).toBe("2026-11-30");
    const barras = agruparPorSemana(
      [
        venta("2026-12-07", 10),
        venta("2026-12-13", 1),
        venta("2026-12-06", 4),
        venta("2026-10-01", 50),
      ],
      "2026-12-12",
    );
    expect(barras).toHaveLength(8);
    expect(barras[7]).toMatchObject({ clave: "2026-12-07", total: 11, cantidad: 2 });
    expect(barras[6]).toMatchObject({ clave: "2026-11-30", total: 4, cantidad: 1 });
    expect(barras[0]?.clave).toBe("2026-10-19");
  });
});

describe("Dashboard en el panel", () => {
  it("es lo primero que se ve: tarjetas, ventas de hoy y stock bajo", async () => {
    simular();
    abrir("/panel");

    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    const resumen = await screen.findByRole("region", { name: "Resumen de hoy" });
    await waitFor(() => expect(within(resumen).getByText("S/ 24.60")).toBeInTheDocument());
    expect(within(resumen).getByText("2")).toBeInTheDocument(); // ventas hoy
    expect(within(resumen).getByText("3")).toBeInTheDocument(); // movimientos hoy
    expect(within(resumen).getByText("1")).toBeInTheDocument(); // alertas de stock

    expect(screen.getByText("V-0008")).toBeInTheDocument();
    expect(screen.getByText("Clientes varios")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Ventas por semana" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Ventas de los últimos 7 días" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dashboard" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("solo pide lo que el usuario puede ver", async () => {
    const llamadas = simular({
      modulos: [todos[0]],
      usuario: {
        correo: "e@correo.com",
        tipo: "PERSONAL",
        idsistema: 7,
        permisos: [{ idmodulo: 1, ver: true, crear: false, editar: false, eliminar: false }],
      },
    });
    abrir("/panel");

    await screen.findByText("Productos con stock bajo");
    expect(screen.queryByText("Ventas de hoy")).not.toBeInTheDocument();
    expect(llamadas.some((l) => l.clave.includes("/ventas"))).toBe(false);
    expect(llamadas.some((l) => l.clave.includes("/movimientos"))).toBe(false);
  });
});

/* ------------------------------------------------------------
   Productos: buscador, código de barras y registrar movimiento
   ------------------------------------------------------------ */

describe("Productos", () => {
  it("busca por nombre mientras se escribe, sin pedir la lista en cada letra", async () => {
    const llamadas = simular();
    await abrirPanel();
    await screen.findByText("Pintura");

    const buscador = screen.getByRole("searchbox", { name: "Buscar producto" });
    fireEvent.change(buscador, { target: { value: "pi" } });
    await waitFor(() => expect(screen.queryByText("Cemento")).not.toBeInTheDocument());
    expect(screen.getByText("Pintura")).toBeInTheDocument();

    fireEvent.change(buscador, { target: { value: "pin" } });
    await waitFor(() => expect(screen.getByText("1 registro")).toBeInTheDocument());

    // también encuentra por código de barras
    fireEvent.change(buscador, { target: { value: "7750001" } });
    expect(await screen.findByText("Cemento")).toBeInTheDocument();
    expect(screen.queryByText("Pintura")).not.toBeInTheDocument();

    expect(llamadas.filter((l) => l.clave === "GET /productos?pagina=0&tamano=100")).toHaveLength(
      1,
    );

    fireEvent.change(buscador, { target: { value: "" } });
    expect(await screen.findByText("Clavos")).toBeInTheDocument();
  });

  it("muestra el campo Código QR como Código de barras", async () => {
    simular();
    await abrirPanel();
    expect(
      await screen.findByRole("columnheader", { name: "Código de barras" }),
    ).toBeInTheDocument();
    expect(nombreDeCampo("codigoQR", "Código QR")).toBe("Código de barras");
    expect(nombreDeCampo("codigoQR", "SKU")).toBe("SKU"); // si el dueño lo renombró, se respeta
    expect(nombreDeCampo("lote", "Código QR")).toBe("Código QR");
  });

  it("registra un movimiento desde la fila del producto", async () => {
    const llamadas = simular();
    await abrirPanel();

    fireEvent.click(await screen.findByRole("button", { name: "Registrar movimiento de Cemento" }));
    const ventana = await screen.findByRole("dialog");
    expect(within(ventana).getByText("Cemento")).toBeInTheDocument();
    expect(within(ventana).queryByLabelText("Producto")).not.toBeInTheDocument();
    fireEvent.change(within(ventana).getByLabelText("Cantidad"), { target: { value: "4" } });
    fireEvent.click(within(ventana).getByRole("button", { name: "Guardar" }));

    expect(await screen.findByText("Movimiento de Cemento registrado.")).toBeInTheDocument();
    expect(llamadas.find((l) => l.clave === "POST /movimientos")?.cuerpo).toEqual({
      idproducto: 1,
      tipo: "Entrada",
      cantidad: 4,
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("sin permiso de registrar en Movimientos, no aparece el botón", async () => {
    simular({
      usuario: {
        correo: "e@correo.com",
        tipo: "PERSONAL",
        idsistema: 7,
        permisos: [
          { idmodulo: 1, ver: true, crear: false, editar: false, eliminar: false },
          { idmodulo: 3, ver: true, crear: false, editar: false, eliminar: false },
        ],
      },
    });
    await abrirPanel();
    await screen.findByText("Cemento");
    expect(
      screen.queryByRole("button", { name: "Registrar movimiento de Cemento" }),
    ).not.toBeInTheDocument();
  });
});
