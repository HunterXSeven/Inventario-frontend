import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { cerrarSesion } from "@/lib/auth";
import { aCeldaExcel, nombreArchivo } from "@/lib/excel";
import { abrir } from "@/test/ayudas";

/* ------------------------------------------------------------
   La librería de Excel se reemplaza: así se revisa lo que se escribiría.
   ------------------------------------------------------------ */

const escrito = vi.hoisted(() => ({
  datos: null as unknown[][] | null,
  opciones: null as unknown,
}));
vi.mock("write-excel-file/universal-single-thread", () => ({
  default: (datos: unknown[][], opciones: unknown) => {
    escrito.datos = datos;
    escrito.opciones = opciones;
    return { toBlob: async () => new Blob(["xlsx"]) };
  },
}));

/* ------------------------------------------------------------
   Backend simulado
   ------------------------------------------------------------ */

const modulo = (idmodulo: number, nombremodulo: string, predefinido: string | null) => ({
  idmodulo,
  nombremodulo,
  predefinido,
  ocultable: predefinido === null,
  visible: true,
});

const modulos = [
  modulo(1, "Productos", "productos"),
  modulo(3, "Ventas", "ventas"),
  modulo(8, "Proveedores", null),
  modulo(9, "Clientes", null),
];

const camposProductos = [
  { idcampo: 1, nombrecampo: "Nombre", tipocampo: "texto", columna: "nombreProducto", orden: 1 },
  { idcampo: 2, nombrecampo: "Precio", tipocampo: "decimal", columna: "precio", orden: 2 },
  { idcampo: 3, nombrecampo: "Código QR", tipocampo: "texto", columna: "codigoQR", orden: 3 },
];

const pagina = (contenido: unknown[], numero: number, paginas: number) => ({
  contenido,
  pagina: numero,
  tamano: 100,
  total: contenido.length,
  paginas,
});

const vistaPrevia = {
  importado: false,
  hoja: "Hoja1",
  filaCabecera: 1,
  columnas: [
    { nombre: "Empresa", tipo: "texto", filtrable: false },
    { nombre: "RUC", tipo: "numero", filtrable: true },
  ],
  registros: 2,
  advertencias: ["La columna 'RUC' mezcla números y texto"],
  muestra: [
    ["Aceros SAC", "20370146994"],
    ["Sodimac", "20112273922"],
  ],
};

interface Llamada {
  clave: string;
  cuerpo: BodyInit | null | undefined;
}

function simular() {
  const llamadas: Llamada[] = [];
  const respuestas: Record<string, unknown> = {
    "GET /auth/yo": { correo: "m@correo.com", tipo: "DUENO", idsistema: 7, permisos: [] },
    "GET /sistemas/actual": {
      idsistema: 7,
      nombrenegocio: "Ferretería",
      colorprincipal: "#1e3a8a",
      colorsecundario: "#f59e0b",
      logourl: null,
    },
    "GET /modulos": modulos,
    "GET /modulos/configuracion": modulos,
    "GET /modulos/1/campos": camposProductos,
    "GET /modulos/8/importar": { disponible: true, motivo: null },
    "GET /modulos/9/importar": {
      disponible: false,
      motivo: "El módulo ya tiene campos: solo se puede importar en un módulo nuevo",
    },
    // Dos páginas de productos: la exportación debe pedir las dos.
    "GET /productos?pagina=0&tamano=100": pagina(
      [{ idproducto: 1, nombreproducto: "Martillo", precio: 28.5, codigoqr: "0077500001" }],
      0,
      2,
    ),
    "GET /productos?pagina=1&tamano=100": pagina(
      [{ idproducto: 2, nombreproducto: "Clavos", precio: 7.5, codigoqr: null }],
      1,
      2,
    ),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const clave = `${init.method} ${url.replace("http://localhost:9090", "")}`;
      llamadas.push({ clave, cuerpo: init.body });
      if (clave === "POST /modulos/8/importar") {
        const f = init.body as FormData;
        const r =
          f.get("vistaPrevia") === "true"
            ? {
                ...vistaPrevia,
                columnas: vistaPrevia.columnas.map((c) =>
                  c.nombre === "RUC" && String(f.get("tipos") ?? "").includes("RUC=texto")
                    ? { ...c, tipo: "texto", filtrable: false }
                    : c,
                ),
              }
            : { ...vistaPrevia, importado: true };
        return new Response(JSON.stringify(r), { status: 200 });
      }
      if (!(clave in respuestas))
        return new Response(JSON.stringify({ mensaje: `Sin simular: ${clave}` }), { status: 404 });
      return new Response(JSON.stringify(respuestas[clave]), { status: 200 });
    }),
  );
  return llamadas;
}

async function irAConfigurar() {
  abrir("/panel");
  fireEvent.click(await screen.findByRole("button", { name: /Configurar/ }));
  await screen.findByRole("heading", { name: "Módulos" });
}

beforeEach(() => {
  window.localStorage.clear();
  cerrarSesion();
  window.localStorage.setItem("cuadrastock:token", "T");
  vi.unstubAllGlobals();
  escrito.datos = null;
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  // jsdom no descarga archivos: el clic en el enlace de descarga no hace nada.
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

/* ------------------------------------------------------------
   Pruebas
   ------------------------------------------------------------ */

describe("Excel: conversión de celdas", () => {
  it("guarda números, dinero y fechas con su tipo, y el texto como texto", () => {
    expect(aCeldaExcel({ clave: "p", titulo: "Precio", tipo: "dinero" }, "28.50")).toEqual({
      value: 28.5,
      type: Number,
      format: "#,##0.00",
    });
    expect(aCeldaExcel({ clave: "s", titulo: "Stock", tipo: "numero" }, 5)).toEqual({
      value: 5,
      type: Number,
    });
    const fecha = aCeldaExcel({ clave: "f", titulo: "Vence", tipo: "fecha" }, "2027-03-20");
    expect(fecha?.value).toEqual(new Date(Date.UTC(2027, 2, 20)));
    expect(fecha?.format).toBe("dd/mm/yyyy");
    const fh = aCeldaExcel(
      { clave: "f", titulo: "Fecha", tipo: "fechahora" },
      { fecha: "2026-12-22", hora: "14:30:08" },
    );
    expect(fh?.value).toEqual(new Date(Date.UTC(2026, 11, 22, 14, 30, 8)));
    // Un código con ceros adelante queda como texto ("@"), no como número.
    expect(aCeldaExcel({ clave: "c", titulo: "Código", tipo: "texto" }, "0077500001")).toEqual({
      value: "0077500001",
      type: String,
      format: "@",
    });
    expect(aCeldaExcel({ clave: "c", titulo: "Código", tipo: "texto" }, null)).toBeNull();
  });

  it("arma un nombre de archivo sin tildes ni símbolos", () => {
    expect(nombreArchivo("Proveedores & Cía.", new Date(2026, 11, 22))).toBe(
      "Proveedores_Cia_2026-12-22.xlsx",
    );
  });
});

describe("Configurar → importar y exportar", () => {
  it("importar solo está habilitado en módulos personalizados vacíos", async () => {
    simular();
    await irAConfigurar();

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Importar Excel en Proveedores" })).toBeEnabled(),
    );
    const productos = screen
      .getByRole("button", { name: "Exportar Productos a Excel" })
      .closest("li") as HTMLElement;
    expect(
      within(productos).getByTitle("Solo se puede importar en módulos personalizados"),
    ).toBeDisabled();
    const clientes = screen
      .getByRole("button", { name: "Exportar Clientes a Excel" })
      .closest("li") as HTMLElement;
    expect(within(clientes).getByTitle(/ya tiene campos/)).toBeDisabled();
    // Exportar está en todos.
    expect(screen.getByRole("button", { name: "Exportar Productos a Excel" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Exportar Clientes a Excel" })).toBeEnabled();
  });

  it("importa con vista previa y permite cambiar el tipo de una columna", async () => {
    const llamadas = simular();
    await irAConfigurar();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Importar Excel en Proveedores" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Importar Excel en Proveedores" }));

    const ventana = await screen.findByRole("dialog");
    const archivo = new File(["x"], "proveedores.xlsx");
    fireEvent.change(within(ventana).getByLabelText("Archivo Excel"), {
      target: { files: [archivo] },
    });
    fireEvent.click(within(ventana).getByRole("button", { name: "Ver vista previa" }));

    expect(await within(ventana).findByText("Aceros SAC")).toBeInTheDocument();
    expect(within(ventana).getByText(/mezcla números y texto/)).toBeInTheDocument();

    // RUC: de número a texto → se vuelve a pedir la vista previa con ese tipo.
    fireEvent.change(within(ventana).getByLabelText("Tipo de RUC"), { target: { value: "texto" } });
    await waitFor(() => expect(within(ventana).getByLabelText("Tipo de RUC")).toHaveValue("texto"));

    fireEvent.click(within(ventana).getByRole("button", { name: "Importar 2 registros" }));
    expect(
      await screen.findByText("Se importaron 2 registros y 2 campos en Proveedores."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const envios = llamadas.filter((l) => l.clave === "POST /modulos/8/importar");
    expect(envios).toHaveLength(3); // vista previa, vista previa con el tipo, importar
    const final = envios[2]?.cuerpo as FormData;
    expect(final.get("vistaPrevia")).toBe("false");
    expect(final.get("tipos")).toBe("RUC=texto");
    expect(final.get("archivo")).toBeInstanceOf(File);
  });

  it("exporta todas las páginas de productos con sus encabezados", async () => {
    const llamadas = simular();
    await irAConfigurar();
    fireEvent.click(screen.getByRole("button", { name: "Exportar Productos a Excel" }));

    expect(await screen.findByText("Se exportaron 2 filas de Productos.")).toBeInTheDocument();
    expect(llamadas.some((l) => l.clave === "GET /productos?pagina=1&tamano=100")).toBe(true);
    const datos = escrito.datos as { value: unknown }[][];
    expect(datos.map((f) => f.map((c) => c?.value ?? null))).toEqual([
      ["Nombre", "Precio", "Código de barras"],
      ["Martillo", 28.5, "0077500001"],
      ["Clavos", 7.5, null],
    ]);
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it("ventas pide un rango de fechas antes de exportar", async () => {
    simular();
    await irAConfigurar();
    fireEvent.click(screen.getByRole("button", { name: "Exportar Ventas a Excel" }));
    const ventana = await screen.findByRole("dialog", { name: "Exportar Ventas" });
    expect(within(ventana).getByLabelText("Desde")).toBeInTheDocument();
    expect(within(ventana).getByLabelText("Hasta")).toBeInTheDocument();
  });
});
