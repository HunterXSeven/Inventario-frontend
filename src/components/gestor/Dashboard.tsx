import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  Banknote,
  CircleCheck,
  LayoutDashboard,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipProps } from "recharts";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api";
import type { NegocioGuardado } from "@/lib/auth";
import { textoSobre } from "@/lib/colores";
import { CajaRegistradora } from "@/components/gestor/comunes";
import { cargarDashboard } from "@/lib/dashboard";
import type { Barra, DatosDashboard } from "@/lib/dashboard";
import { formatearHora, mensajeDeError } from "@/lib/gestor";
import type { Modulo } from "@/lib/gestor";

const soles = new Intl.NumberFormat("es-PE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const aSoles = (n: number) => `S/ ${soles.format(n)}`;

/** Eje en soles con números redondos y cortos: S/ 0, S/ 500, S/ 1.5k… */
function ejeSoles(n: number): string {
  if (n >= 1000) return `S/ ${(n / 1000).toLocaleString("es-PE", { maximumFractionDigits: 1 })}k`;
  return `S/ ${n.toLocaleString("es-PE", { maximumFractionDigits: 0 })}`;
}

/** Marcas del eje: de 0 al primer número "redondo" (1, 2, 2.5 o 5 × 10ⁿ) que cubre el máximo. */
function marcasEje(maximo: number, partes = 4): number[] {
  if (maximo <= 0) return [0, 25, 50, 75, 100];
  const crudo = maximo / partes;
  const potencia = 10 ** Math.floor(Math.log10(crudo));
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * potencia).find((x) => x >= crudo) ?? 10 * potencia;
  return Array.from({ length: partes + 1 }, (_, i) => Math.round(i * paso * 100) / 100);
}

export function Dashboard({
  negocio,
  modulos,
  onSesionVencida,
}: {
  negocio: NegocioGuardado;
  /** Módulos que el usuario ve en su menú: definen qué partes se muestran. */
  modulos: Modulo[];
  onSesionVencida: () => void;
}) {
  const [datos, setDatos] = useState<DatosDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vigente = true;
    setError(null);
    setDatos(null);
    cargarDashboard(modulos)
      .then((d) => vigente && setDatos(d))
      .catch((e: unknown) => {
        if (!vigente) return;
        if (e instanceof ApiError && e.status === 401) onSesionVencida();
        else setError(mensajeDeError(e));
      });
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intento, modulos]);

  const nada = datos && !datos.ventas && datos.stockBajo === null && datos.movimientosHoy === null;

  return (
    <div className="px-4 py-5 sm:px-6">
      <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
        {negocio.nombre} <span className="mx-1">›</span>{" "}
        <span className="text-foreground">Dashboard</span>
      </p>
      <div className="mt-3 flex items-center gap-3">
        <span
          className="grid size-12 shrink-0 place-items-center rounded-2xl shadow-sm"
          style={{
            backgroundColor: negocio.colorSecundario,
            color: textoSobre(negocio.colorSecundario),
          }}
        >
          <LayoutDashboard className="size-7" />
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight text-foreground">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Cómo va el negocio hoy y en las últimas semanas.
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <button
            type="button"
            onClick={() => setIntento((n) => n + 1)}
            className="font-semibold underline underline-offset-2"
          >
            Reintentar
          </button>
        </div>
      )}

      {!datos && !error && <Esqueleto />}

      {nada && (
        <p className="mt-8 rounded-2xl border border-border bg-card px-6 py-12 text-center text-sm text-muted-foreground">
          Aún no tienes acceso a Ventas, Productos ni Movimientos. Cuando el dueño te dé permiso,
          aquí verás el resumen del negocio.
        </p>
      )}

      {datos && !nada && (
        <>
          <section
            aria-label="Resumen de hoy"
            className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"
          >
            <Tarjeta
              titulo="Ventas hoy"
              valor={datos.ventas ? String(datos.ventas.hoy.length) : "—"}
              icono={<CajaRegistradora className="size-6" />}
            />
            <Tarjeta
              titulo="Total vendido hoy"
              valor={datos.ventas ? aSoles(datos.ventas.totalHoy) : "—"}
              icono={<Banknote className="size-6" />}
            />
            <Tarjeta
              titulo="Alertas de stock"
              valor={datos.stockBajo ? String(datos.stockBajo.length) : "—"}
              icono={<AlertTriangle className="size-6" />}
              alerta={!!datos.stockBajo && datos.stockBajo.length > 0}
              nota={
                datos.stockBajo
                  ? datos.stockBajo.length > 0
                    ? "Productos en el mínimo o por debajo"
                    : "Stock en orden"
                  : undefined
              }
            />
            <Tarjeta
              titulo="Movimientos hoy"
              valor={datos.movimientosHoy !== null ? String(datos.movimientosHoy) : "—"}
              icono={<ArrowLeftRight className="size-6" />}
            />
          </section>

          {datos.ventas && (
            <section aria-label="Ventas en el tiempo" className="mt-5 grid gap-4 lg:grid-cols-2">
              <GraficoVentas
                titulo="Ventas de los últimos 7 días"
                barras={datos.ventas.porDia}
                resaltarUltima
              />
              <GraficoVentas
                titulo="Ventas por semana"
                subtitulo="Últimas 8 semanas, de lunes a domingo"
                barras={datos.ventas.porSemana}
                resaltarUltima
              />
            </section>
          )}

          <section className="mt-5 grid gap-4 lg:grid-cols-2">
            {datos.ventas && (
              <Panel titulo="Ventas de hoy" icono={<CajaRegistradora className="size-4" />}>
                {datos.ventas.hoy.length === 0 ? (
                  <Vacio>Todavía no hay ventas hoy.</Vacio>
                ) : (
                  <TablaSimple
                    columnas={["N°", "Cliente", "Hora", "Total"]}
                    derecha={[3]}
                    filas={datos.ventas.hoy
                      .slice(0, 8)
                      .map((v) => [
                        v.numero,
                        v.cliente || "Clientes varios",
                        formatearHora(v.hora),
                        aSoles(v.total),
                      ])}
                    pie={
                      datos.ventas.hoy.length > 8
                        ? `y ${datos.ventas.hoy.length - 8} más. Míralas todas en Ventas.`
                        : undefined
                    }
                  />
                )}
              </Panel>
            )}
            {datos.stockBajo && (
              <Panel titulo="Productos con stock bajo" icono={<AlertTriangle className="size-4" />}>
                {datos.stockBajo.length === 0 ? (
                  <Vacio>
                    <CircleCheck className="mx-auto mb-2 size-6 text-success" />
                    Stock en orden
                  </Vacio>
                ) : (
                  <TablaSimple
                    columnas={["Producto", "Stock", "Mínimo"]}
                    derecha={[1, 2]}
                    rojo={1}
                    filas={datos.stockBajo
                      .slice(0, 8)
                      .map((p) => [p.nombre, String(p.stock), String(p.minimo)])}
                    pie={
                      datos.stockBajo.length > 8
                        ? `y ${datos.stockBajo.length - 8} más. Usa “Solo stock bajo” en Productos.`
                        : undefined
                    }
                  />
                )}
              </Panel>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------
   Piezas
   ------------------------------------------------------------ */

function Tarjeta({
  titulo,
  valor,
  icono,
  alerta = false,
  nota,
}: {
  titulo: string;
  valor: string;
  icono: ReactNode;
  alerta?: boolean;
  nota?: string | undefined;
}) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4">
      <span
        className={cn(
          "hidden size-12 shrink-0 place-items-center rounded-xl sm:grid",
          alerta ? "bg-destructive/10 text-destructive" : "bg-sec/15 text-foreground",
        )}
      >
        {icono}
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {titulo}
        </p>
        <p className="truncate text-xl font-bold tabular-nums text-foreground sm:text-2xl">
          {valor}
        </p>
        {nota && (
          <p className={cn("text-xs", alerta ? "text-destructive" : "text-muted-foreground")}>
            {nota}
          </p>
        )}
      </div>
    </div>
  );
}

function Panel({
  titulo,
  icono,
  derecha,
  children,
}: {
  titulo: string;
  icono?: ReactNode;
  derecha?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        {icono && <span className="text-muted-foreground">{icono}</span>}
        <h2 className="flex-1 text-sm font-semibold uppercase tracking-wide text-foreground">
          {titulo}
        </h2>
        {derecha}
      </div>
      {children}
    </div>
  );
}

function Vacio({ children }: { children: ReactNode }) {
  return <div className="px-4 py-10 text-center text-sm text-muted-foreground">{children}</div>;
}

function TablaSimple({
  columnas,
  filas,
  derecha = [],
  rojo,
  pie,
}: {
  columnas: string[];
  filas: string[][];
  /** Índices de columnas numéricas (alineadas a la derecha). */
  derecha?: number[];
  /** Columna que se pinta en rojo (el stock bajo). */
  rojo?: number;
  pie?: string | undefined;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-principal text-principal-fg">
            {columnas.map((c, i) => (
              <th
                key={c}
                scope="col"
                className={cn(
                  "px-4 py-2.5 text-xs font-semibold uppercase tracking-wide",
                  derecha.includes(i) ? "text-right" : "text-left",
                )}
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={i} className="border-b border-border/70 last:border-0">
              {f.map((celda, j) => (
                <td
                  key={j}
                  className={cn(
                    "whitespace-nowrap px-4 py-2.5",
                    derecha.includes(j) ? "text-right tabular-nums" : "text-left",
                    j === rojo ? "font-semibold text-destructive" : "text-foreground",
                  )}
                >
                  {celda}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {pie && (
        <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">{pie}</p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------
   Gráfico de barras (una sola serie: el total vendido)
   ------------------------------------------------------------ */

function GraficoVentas({
  titulo,
  subtitulo,
  barras,
  resaltarUltima = false,
}: {
  titulo: string;
  subtitulo?: string;
  barras: Barra[];
  resaltarUltima?: boolean;
}) {
  const total = barras.reduce((s, b) => s + b.total, 0);
  const cantidad = barras.reduce((s, b) => s + b.cantidad, 0);
  const vacio = cantidad === 0;
  const marcas = marcasEje(Math.max(...barras.map((b) => b.total), 0));

  return (
    <Panel
      titulo={titulo}
      derecha={
        <span className="text-right text-xs text-muted-foreground">
          <span className="block text-base font-bold tabular-nums text-foreground">
            {aSoles(total)}
          </span>
          {cantidad} {cantidad === 1 ? "venta" : "ventas"}
        </span>
      }
    >
      {subtitulo && <p className="px-4 pt-3 text-xs text-muted-foreground">{subtitulo}</p>}
      <div className="relative h-64 px-2 pb-3 pt-4">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={barras} margin={{ top: 4, right: 12, bottom: 0, left: 4 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeWidth={1} />
            <XAxis
              dataKey="etiqueta"
              tickLine={false}
              axisLine={{ stroke: "var(--border)" }}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              interval="preserveStartEnd"
              minTickGap={6}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={60}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              tickFormatter={ejeSoles}
              ticks={marcas}
              domain={[0, marcas[marcas.length - 1] ?? 100]}
              interval={0}
            />
            <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.6 }} content={<TooltipVentas />} />
            <Bar
              dataKey="total"
              name="Total vendido"
              maxBarSize={24}
              radius={[4, 4, 0, 0]}
              fill="var(--color-principal)"
              isAnimationActive={false}
              shape={(props: unknown) => {
                const p = props as {
                  x: number;
                  y: number;
                  width: number;
                  height: number;
                  index: number;
                };
                const ultima = resaltarUltima && p.index === barras.length - 1;
                if (!p.height) return <g />;
                const r = Math.min(4, p.width / 2, p.height);
                const { x, y, width: w, height: h } = p;
                // Extremo redondeado arriba, base recta sobre el eje.
                return (
                  <path
                    d={`M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`}
                    fill="var(--color-principal)"
                    opacity={resaltarUltima && !ultima ? 0.55 : 1}
                  />
                );
              }}
            />
          </BarChart>
        </ResponsiveContainer>
        {vacio && (
          <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted-foreground">
            Sin ventas en este periodo
          </p>
        )}
      </div>
      {/* Lo mismo en texto, para lectores de pantalla. */}
      <table className="sr-only">
        <caption>{titulo}</caption>
        <thead>
          <tr>
            <th scope="col">Periodo</th>
            <th scope="col">Ventas</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {barras.map((b) => (
            <tr key={b.clave}>
              <th scope="row">{b.detalle}</th>
              <td>{b.cantidad}</td>
              <td>{aSoles(b.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function TooltipVentas({ active, payload }: TooltipProps<number, string>) {
  const b = payload?.[0]?.payload as Barra | undefined;
  if (!active || !b) return null;
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-md">
      <p className="font-semibold text-foreground">{b.detalle}</p>
      <p className="mt-1 flex items-center gap-2 text-muted-foreground">
        <span className="size-2.5 rounded-sm bg-principal" aria-hidden="true" />
        Total vendido:{" "}
        <span className="font-semibold tabular-nums text-foreground">{aSoles(b.total)}</span>
      </p>
      <p className="text-muted-foreground">
        {b.cantidad} {b.cantidad === 1 ? "venta" : "ventas"}
      </p>
    </div>
  );
}

function Esqueleto() {
  return (
    <div className="mt-5 space-y-4" aria-busy="true" aria-label="Cargando dashboard">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-2xl bg-muted/70" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="h-72 animate-pulse rounded-2xl bg-muted/70" />
        ))}
      </div>
    </div>
  );
}
