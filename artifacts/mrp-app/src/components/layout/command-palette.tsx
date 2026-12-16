"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Search, ArrowRight } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { NAV_ITEMS } from "@/lib/navigation";
import { NavIcon } from "./nav-icon";
import { cn } from "@/lib/utils";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [selectedIndex, setSelectedIndex] = React.useState(0);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return NAV_ITEMS;
    return NAV_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
    );
  }, [query]);

  React.useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  const navigate = (href: string) => {
    onOpenChange(false);
    setQuery("");
    router.push(href);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filtered.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        (prev - 1 + Math.max(1, filtered.length)) % Math.max(1, filtered.length)
      );
    } else if (e.key === "Enter" && filtered[selectedIndex]) {
      e.preventDefault();
      navigate(filtered[selectedIndex].href);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="p-0 overflow-hidden">
        <DialogTitle className="sr-only">Buscar módulo o acción</DialogTitle>
        <div className="flex items-center gap-3 border-b border-border px-4 py-4 pr-12 bg-card">
          <Search className="h-4 w-4 text-brand-strong shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ir a un módulo (ej. Materiales, MRP, Compras, Excel)..."
            className="w-full bg-transparent text-[15px] text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        </div>
        <ul className="max-h-[52vh] overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <li className="py-8 text-center text-sm text-muted-foreground">
              No se encontraron módulos para &ldquo;{query}&rdquo;.
            </li>
          ) : (
            filtered.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => navigate(item.href)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[13.5px] transition-colors cursor-pointer",
                      active
                        ? "bg-brand-soft text-[#1f3525] ring-1 ring-inset ring-[#c8e1ca]"
                        : "text-foreground hover:bg-secondary"
                    )}
                  >
                    <NavIcon
                      name={item.icon}
                      className={cn(
                        "h-4 w-4 shrink-0",
                        active ? "text-brand-strong" : "text-muted-foreground"
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold truncate">{item.label}</div>
                      <div
                        className={cn(
                          "text-xs truncate",
                          active ? "text-[#5d6b63]" : "text-muted-foreground"
                        )}
                      >
                        {item.group} · Etapa {item.stage}
                      </div>
                    </div>
                    {item.shortcut && (
                      <span
                        className={cn(
                          "font-mono text-[11px] px-1.5 py-0.5 rounded-md border",
                          active
                            ? "border-[#c9dfcb] bg-card text-[#526056]"
                            : "border-border bg-secondary text-muted-foreground"
                        )}
                      >
                        {item.shortcut}
                      </span>
                    )}
                    <ArrowRight
                      className={cn(
                        "h-3.5 w-3.5 shrink-0",
                        active ? "text-brand-strong" : "text-muted-foreground/40"
                      )}
                    />
                  </button>
                </li>
              );
            })
          )}
        </ul>
        <div className="flex items-center justify-between gap-4 border-t border-border bg-[#f2f5f1] px-4 py-2.5 text-[11.5px] text-muted-foreground">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> navegar · <kbd>Enter</kbd> abrir ·{" "}
            <kbd>Esc</kbd> cerrar
          </span>
          <span className="font-mono uppercase tracking-wider">{NAV_ITEMS.length} módulos</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
