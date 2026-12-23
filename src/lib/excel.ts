import { api } from "@/lib/api";
import { cargarTabla, listarCampos } from "@/lib/gestor";
import type { ColumnaTabla, Consulta, FilaTabla, Modulo } from "@/lib/gestor";

/**
 * Excel: exportar cualquier módulo (en el navegador) e importar un módulo
 * personalizado nuevo (lo hace el backend: POST /modulos/{id}/importar).
 */

/* ------------------------------------------------------------
   Exportar
   ------------------------------------------------------------ */

/** El backend entrega como máximo 100 filas por página. */
const POR_PAGINA = 100;
/** Tope de seguridad: 200 páginas = 20 000 filas. */
const MAX_PAGINAS = 200;

/** Celda de write-excel-file: valor con su tipo y formato. */
type CeldaExcel = {
  value: string | number | Date;
  type?: typeof String | typeof Number | typeof Date;
  format?: string;
  fontWeight?: "bold";
} | null;

/** Todas las filas del módulo (todas las páginas), con sus columnas. */
export async function filasParaExportar(
  modulo: Modulo,
  consulta: Consulta = {},
): Promise<{ columnas: ColumnaTabla[]; filas: FilaTabla[] }> {
  const campos = await listarCampos(modulo.id);
  const primera = await cargarTabla(modulo, campos, 0, consulta, {}, POR_PAGINA);
  const filas = [...primera.filas];
  for (let p = 1; p < primera.paginas && p < MAX_PAGINAS; p++) {
    const t = await cargarTabla(modulo, campos, p, consulta, {}, POR_PAGINA);
    filas.push(...t.filas);
  }
  return { columnas: primera.columnas, filas };
}

/** "2026-12-22" (+ "14:30:00") → Date en UTC, para que Excel muestre ese mismo día y hora. */
function aFecha(fecha: unknown, hora?: unknown): Date | null {
  if (typeof fecha !== "string") return null;
  const f = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(fecha);
  if (!f) return null;
  const h = typeof hora === "string" ? /^(\d{2}):(\d{2})(?::(\d{2}))?/.exec(hora) : null;
  return new Date(
    Date.UTC(
      Number(f[1]),
      Number(f[2]) - 1,
      Number(f[3]),
      Number(h?.[1] ?? f[4] ?? 0),
      Number(h?.[2] ?? f[5] ?? 0),
      Number(h?.[3] ?? f[6] ?? 0),
    ),
  );
}

/** Convierte una celda de la tabla en una celda de Excel con el tipo correcto. */
export function aCeldaExcel(columna: ColumnaTabla, valor: unknown): CeldaExcel {
  if (valor === null || valor === undefined || valor === "") return null;
  switch (columna.tipo) {
    case "numero":
    case "dinero": {
      const n = Number(valor);
      if (Number.isNaN(n)) return { value: String(valor), type: String };
      return columna.tipo === "dinero"
        ? { value: n, type: Number, format: "#,##0.00" }
        : { value: n, type: Number };
    }
    case "fecha": {
      const conHora = typeof valor === "string" && valor.length > 10;
      const d = aFecha(valor);
      return d
        ? { value: d, type: Date, format: conHora ? "dd/mm/yyyy hh:mm" : "dd/mm/yyyy" }
        : { value: String(valor), type: String };
    }
    case "fechahora": {
      const { fecha, hora } =
        typeof valor === "object" && valor !== null && "fecha" in valor
          ? (valor as { fecha: unknown; hora: unknown })
          : { fecha: valor, hora: undefined };
      const d = aFecha(fecha, hora);
      return d ? { value: d, type: Date, format: "dd/mm/yyyy hh:mm" } : null;
    }
    default:
      // Texto, imagen (su URL) y tipo de movimiento. "@" = texto: Excel no lo convierte en número
      // (así un código de barras como 0077500001 conserva sus ceros).
      return { value: String(valor), type: String, format: "@" };
  }
}

/** Filas listas para write-excel-file: encabezados en negrita y luego los datos. */
export function datosExcel(columnas: ColumnaTabla[], filas: FilaTabla[]): CeldaExcel[][] {
  return [
    columnas.map((c) => ({ value: c.titulo, type: String, fontWeight: "bold" as const })),
    ...filas.map((f) => columnas.map((c) => aCeldaExcel(c, f.celdas[c.clave]))),
  ];
}

/** Nombre de archivo seguro: "Productos_2026-12-22.xlsx". */
export function nombreArchivo(modulo: string, hoy: Date = new Date()): string {
  const limpio =
    modulo
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9 _-]/g, "")
      .trim()
      .replace(/\s+/g, "_") || "Modulo";
  const d = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;
  return `${limpio}_${d}.xlsx`;
}

/**
 * Descarga el módulo como .xlsx. Devuelve cuántas filas se exportaron.
 * La librería se carga solo aquí, para no hacer más pesado el panel.
 */
export async function exportarModulo(modulo: Modulo, consulta: Consulta = {}): Promise<number> {
  const { columnas, filas } = await filasParaExportar(modulo, consulta);
  const { default: writeExcelFile } = await import("write-excel-file/universal-single-thread");
  const anchos = columnas.map((c) => ({
    width:
      c.tipo === "fechahora"
        ? 17
        : c.tipo === "fecha"
          ? 12
          : Math.min(40, Math.max(10, c.titulo.length + 2)),
  }));
  const blob = await writeExcelFile(datosExcel(columnas, filas) as never, {
    columns: anchos,
    stickyRowsCount: 1,
    sheet: modulo.nombre.slice(0, 31).replace(/[\\/?*[\]:]/g, " ") || "Hoja1",
  }).toBlob();
  descargar(blob, nombreArchivo(modulo.nombre));
  return filas.length;
}

function descargar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ------------------------------------------------------------
   Importar (backend)
   ------------------------------------------------------------ */

export type TipoImportado = "texto" | "numero" | "decimal" | "fecha";

export interface Disponibilidad {
  disponible: boolean;
  motivo: string | null;
}

export interface ResultadoImportacion {
  importado: boolean;
  hoja: string;
  filaCabecera: number;
  columnas: { nombre: string; tipo: TipoImportado; filtrable: boolean }[];
  registros: number;
  advertencias: string[];
  muestra: string[][];
}

export async function disponibilidadImportar(idmodulo: number): Promise<Disponibilidad> {
  return api<Disponibilidad>(`/modulos/${idmodulo}/importar`);
}

/**
 * Sube el Excel. vistaPrevia = true: solo revisa y muestra lo que se importaría, sin guardar.
 * tipos: columnas cuyo tipo se cambió a mano ({ "Código": "texto" }).
 */
export async function importarExcel(
  idmodulo: number,
  archivo: File,
  opciones: {
    vistaPrevia: boolean;
    filaCabecera?: number | null;
    tipos?: Record<string, TipoImportado>;
  },
): Promise<ResultadoImportacion> {
  const datos = new FormData();
  datos.append("archivo", archivo);
  datos.append("vistaPrevia", String(opciones.vistaPrevia));
  if (opciones.filaCabecera) datos.append("filaCabecera", String(opciones.filaCabecera));
  const tipos = Object.entries(opciones.tipos ?? {})
    .map(([nombre, tipo]) => `${nombre}=${tipo}`)
    .join(";");
  if (tipos) datos.append("tipos", tipos);
  return api<ResultadoImportacion>(`/modulos/${idmodulo}/importar`, {
    metodo: "POST",
    cuerpo: datos,
  });
}
