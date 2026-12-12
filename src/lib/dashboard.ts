import { api, ApiError } from "@/lib/api";
import type { Modulo } from "@/lib/gestor";

/**
 * Datos del Dashboard. El backend no tiene un endpoint de estadísticas, así que
 * se calculan aquí con los listados que ya existen:
 *
 * - GET /ventas?desde&hasta      → ventas de hoy, por día (7 días) y por semana (8 semanas)
 * - GET /movimientos             → cuántos movimientos hubo hoy (solo se lee el total)
 * - GET /productos/stockbajo     → alertas de stock
 *
 * Cada parte solo se pide si el usuario ve ese módulo en su menú; si no, queda en null.
 */

export const SEMANAS = 8;
export const DIAS = 7;

export interface VentaResumen {
  id: number;
  numero: string;
  cliente: string | null;
  vendedor: string;
  total: number;
  fecha: string;
  hora: string;
}

export interface Barra {
  /** Fecha del día, o del lunes de la semana (yyyy-MM-dd). */
  clave: string;
  etiqueta: string;
  /** Texto largo para el tooltip ("lunes 7 de diciembre"). */
  detalle: string;
  total: number;
  cantidad: number;
}

export interface ResumenVentas {
  hoy: VentaResumen[];
  totalHoy: number;
  porDia: Barra[];
  porSemana: Barra[];
}

export interface ProductoBajo {
  id: number;
  nombre: string;
  stock: number;
  minimo: number;
}

export interface DatosDashboard {
  ventas: ResumenVentas | null;
  stockBajo: ProductoBajo[] | null;
  movimientosHoy: number | null;
}

/* ------------------------------------------------------------
   Fechas (siempre en la hora local del navegador)
   ------------------------------------------------------------ */

const dosCifras = (n: number) => String(n).padStart(2, "0");

export const aTexto = (d: Date) =>
  `${d.getFullYear()}-${dosCifras(d.getMonth() + 1)}-${dosCifras(d.getDate())}`;

/** "2026-12-07" → Date a medianoche local (sin pasar por UTC). */
export function deTexto(f: string): Date {
  const [a, m, d] = f.split("-").map(Number);
  return new Date(a ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export function sumarDias(f: string, n: number): string {
  const d = deTexto(f);
  d.setDate(d.getDate() + n);
  return aTexto(d);
}

/** Lunes de la semana de esa fecha. */
export function lunesDe(f: string): string {
  const dia = deTexto(f).getDay(); // 0 = domingo
  return sumarDias(f, -((dia + 6) % 7));
}

const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const largo = new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long" });
const corto = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short" });

/* ------------------------------------------------------------
   Cálculos (sin red: se prueban aparte)
   ------------------------------------------------------------ */

/** Total y cantidad de ventas por día, para los `dias` días que terminan en `hoy`. */
export function agruparPorDia(ventas: VentaResumen[], hoy: string, dias = DIAS): Barra[] {
  const barras: Barra[] = [];
  for (let i = dias - 1; i >= 0; i--) {
    const f = sumarDias(hoy, -i);
    const d = deTexto(f);
    const delDia = ventas.filter((v) => v.fecha.slice(0, 10) === f);
    barras.push({
      clave: f,
      etiqueta: i === 0 ? "Hoy" : `${DIAS_CORTOS[d.getDay()]} ${d.getDate()}`,
      detalle: mayuscula(largo.format(d)),
      total: redondear(delDia.reduce((s, v) => s + v.total, 0)),
      cantidad: delDia.length,
    });
  }
  return barras;
}

/** Total y cantidad de ventas por semana (de lunes a domingo); la última es la actual. */
export function agruparPorSemana(ventas: VentaResumen[], hoy: string, semanas = SEMANAS): Barra[] {
  const actual = lunesDe(hoy);
  const barras: Barra[] = [];
  for (let i = semanas - 1; i >= 0; i--) {
    const inicio = sumarDias(actual, -7 * i);
    const fin = sumarDias(inicio, 6);
    const deLaSemana = ventas.filter((v) => {
      const f = v.fecha.slice(0, 10);
      return f >= inicio && f <= fin;
    });
    barras.push({
      clave: inicio,
      etiqueta: i === 0 ? "Esta sem." : corto.format(deTexto(inicio)).replace(".", ""),
      detalle: `Semana del ${corto.format(deTexto(inicio))} al ${corto.format(deTexto(fin))}`,
      total: redondear(deLaSemana.reduce((s, v) => s + v.total, 0)),
      cantidad: deLaSemana.length,
    });
  }
  return barras;
}

const redondear = (n: number) => Math.round(n * 100) / 100;
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/* ------------------------------------------------------------
   Carga
   ------------------------------------------------------------ */

interface PaginaApi<T> {
  contenido: T[];
  paginas: number;
  total: number;
}

interface VentaApi {
  idventa: number;
  personal: string | null;
  cliente: string | null;
  total: number;
  fecha: string;
  hora: string;
}

interface ProductoApi {
  idproducto: number;
  nombreproducto: string;
  stock: number | null;
  stockminimo: number | null;
}

/** Todas las ventas entre dos fechas (el backend entrega como máximo 100 por página). */
async function ventasEntre(desde: string, hasta: string): Promise<VentaResumen[]> {
  const lista: VentaResumen[] = [];
  let pagina = 0;
  let paginas = 1;
  while (pagina < paginas && pagina < 30) {
    const p = await api<PaginaApi<VentaApi>>(
      `/ventas?pagina=${pagina}&tamano=100&desde=${desde}&hasta=${hasta}`,
    );
    for (const v of p.contenido) {
      lista.push({
        id: v.idventa,
        numero: `V-${String(v.idventa).padStart(4, "0")}`,
        cliente: v.cliente,
        vendedor: v.personal ?? "Administrador",
        total: Number(v.total) || 0,
        fecha: v.fecha,
        hora: v.hora,
      });
    }
    paginas = p.paginas;
    pagina += 1;
  }
  return lista;
}

async function cargarVentas(hoy: string): Promise<ResumenVentas> {
  // Desde el lunes de hace 7 semanas: cubre las 8 semanas y los últimos 7 días.
  const desde = sumarDias(lunesDe(hoy), -7 * (SEMANAS - 1));
  const ventas = await ventasEntre(desde, hoy);
  const deHoy = ventas
    .filter((v) => v.fecha.slice(0, 10) === hoy)
    .sort((a, b) => b.hora.localeCompare(a.hora) || b.id - a.id);
  return {
    hoy: deHoy,
    totalHoy: redondear(deHoy.reduce((s, v) => s + v.total, 0)),
    porDia: agruparPorDia(ventas, hoy),
    porSemana: agruparPorSemana(ventas, hoy),
  };
}

async function cargarStockBajo(): Promise<ProductoBajo[]> {
  const lista = await api<ProductoApi[]>("/productos/stockbajo");
  return lista
    .map((p) => ({
      id: p.idproducto,
      nombre: p.nombreproducto,
      stock: p.stock ?? 0,
      minimo: p.stockminimo ?? 0,
    }))
    .sort((a, b) => a.stock - a.minimo - (b.stock - b.minimo));
}

async function contarMovimientosHoy(hoy: string): Promise<number> {
  const p = await api<PaginaApi<unknown>>(
    `/movimientos?pagina=0&tamano=1&desde=${hoy}&hasta=${hoy}`,
  );
  return p.total;
}

/** Si el usuario no ve el módulo, esa parte no se pide. Un 403 también la deja en null. */
async function siPuede<T>(ve: boolean, cargar: () => Promise<T>): Promise<T | null> {
  if (!ve) return null;
  try {
    return await cargar();
  } catch (e) {
    if (e instanceof ApiError && e.status === 403) return null;
    throw e;
  }
}

export async function cargarDashboard(
  modulos: Modulo[],
  hoy: string = aTexto(new Date()),
): Promise<DatosDashboard> {
  const ve = (p: Modulo["predefinido"]) => modulos.some((m) => m.predefinido === p);
  const [ventas, stockBajo, movimientosHoy] = await Promise.all([
    siPuede(ve("ventas"), () => cargarVentas(hoy)),
    siPuede(ve("productos"), cargarStockBajo),
    siPuede(ve("movimientos"), () => contarMovimientosHoy(hoy)),
  ]);
  return { ventas, stockBajo, movimientosHoy };
}
