import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Ventana que aparece encima de la pantalla (modal).
 * Se cierra con la X, con Escape o con Cancelar, salvo mientras `ocupado`
 * (por ejemplo, mientras se guarda). Un clic fuera no la cierra.
 *
 * El encabezado usa el color principal del negocio: el gestor copia sus colores
 * en <html> para que también lleguen aquí (la ventana se dibuja fuera de él).
 */
const ANCHOS = {
  sm: "max-w-md",
  md: "max-w-xl",
  lg: "max-w-3xl",
  xl: "max-w-4xl",
} as const;

export function Ventana({
  titulo,
  descripcion,
  ancho = "md",
  ocupado = false,
  onCerrar,
  children,
}: {
  titulo: string;
  descripcion?: string;
  ancho?: keyof typeof ANCHOS;
  ocupado?: boolean;
  onCerrar: () => void;
  children: ReactNode;
}) {
  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(abierta) => {
        if (!abierta && !ocupado) onCerrar();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          className={cn(
            "fixed left-1/2 top-1/2 z-50 flex max-h-[92vh] w-[calc(100%-1.5rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl bg-card shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
            ANCHOS[ancho],
          )}
          // Un clic fuera no cierra: así no se pierde lo que se estaba escribiendo.
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          // Escape con una lista de sugerencias abierta solo cierra la lista.
          onEscapeKeyDown={(e) => {
            const t = e.target;
            if (t instanceof HTMLElement && t.getAttribute("aria-expanded") === "true")
              e.preventDefault();
            else if (ocupado) e.preventDefault();
          }}
          // Sin descripción, Radix pide declararlo explícitamente.
          {...(descripcion ? {} : { "aria-describedby": undefined })}
        >
          <div className="flex items-center gap-3 bg-principal px-5 py-4 text-principal-fg">
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="truncate text-lg font-semibold leading-tight">
                {titulo}
              </DialogPrimitive.Title>
              {descripcion && (
                <DialogPrimitive.Description className="mt-0.5 text-sm opacity-85">
                  {descripcion}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              disabled={ocupado}
              aria-label="Cerrar"
              className="grid size-8 shrink-0 place-items-center rounded-lg transition-colors hover:bg-white/15 disabled:opacity-50"
            >
              <X className="size-5" />
            </DialogPrimitive.Close>
          </div>
          <div className="overflow-y-auto px-5 py-5">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Ventana para confirmar una eliminación. */
export function VentanaConfirmar({
  titulo,
  children,
  ocupado,
  error,
  textoConfirmar = "Sí, eliminar",
  onConfirmar,
  onCerrar,
}: {
  titulo: string;
  children: ReactNode;
  ocupado: boolean;
  error?: ReactNode;
  textoConfirmar?: string;
  onConfirmar: () => void;
  onCerrar: () => void;
}) {
  return (
    <Ventana titulo={titulo} ancho="sm" ocupado={ocupado} onCerrar={onCerrar}>
      <div className="space-y-4">
        <div className="text-sm text-foreground">{children}</div>
        {error}
        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={onCerrar}
            disabled={ocupado}
            className="rounded-full border border-border bg-card px-6 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-primary/40 disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirmar}
            disabled={ocupado}
            className="rounded-full bg-destructive px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {ocupado ? "Eliminando…" : textoConfirmar}
          </button>
        </div>
      </div>
    </Ventana>
  );
}
