"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Boxes,
  ChevronRight,
  Database,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ScanBarcode,
  Search,
  User,
  Warehouse,
  X,
} from "lucide-react";
import { NAV_GROUPS, NAV_ITEMS, getNavItemByPath } from "@/lib/navigation";
import { NavIcon } from "./nav-icon";
import { CommandPalette } from "./command-palette";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";

interface AppShellProps {
  children: React.ReactNode;
  userEmail: string | null;
  supabaseConfigured: boolean;
}

export function AppShell({
  children,
  userEmail,
  supabaseConfigured,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);

  const currentItem = getNavItemByPath(pathname);

  // Atajos de teclado: Ctrl+K para paleta y G + letra para navegación rápida
  React.useEffect(() => {
    let gPrefix = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }

      if (isInput) return;

      const key = e.key.toLowerCase();
      if (gPrefix) {
        gPrefix = false;
        if (timer) clearTimeout(timer);
        const match = NAV_ITEMS.find(
          (item) => item.shortcut?.toLowerCase() === `g ${key}`
        );
        if (match) {
          e.preventDefault();
          router.push(match.href);
        }
        return;
      }

      if (key === "g") {
        gPrefix = true;
        timer = setTimeout(() => {
          gPrefix = false;
        }, 900);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (timer) clearTimeout(timer);
    };
  }, [router]);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const handleSignOut = async () => {
    if (!supabaseConfigured) return;
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#14171a] text-[#a7aeb2]">
      {/* Marca */}
      <div className="flex h-16 items-center gap-3 border-b border-[#262b2f] px-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center bg-[#c8322c] font-mono text-base font-bold text-white">
          M
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <div className="font-mono text-sm font-bold tracking-[0.16em] text-white uppercase truncate">
              MRP INTEGRAL
            </div>
            <div className="text-[10px] uppercase tracking-[0.08em] text-[#7a838a] truncate">
              Materiales · Compras · Planta
            </div>
          </div>
        )}
      </div>

      {/* Línea de acento sólida roja */}
      <div className="h-[3px] w-full bg-[#c8322c]" />

      {/* Navegación por grupos */}
      <nav
        aria-label="Navegación principal"
        className="flex-1 overflow-y-auto px-2.5 py-2"
      >
        {NAV_GROUPS.map((group) => (
          <div key={group.code} className="mb-2">
            <div
              className={cn(
                "flex items-center gap-2 px-2 pb-1.5 pt-3 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6e777e]",
                collapsed && "justify-center px-0"
              )}
            >
              <span className="text-[#c8322c]">{group.code}</span>
              {!collapsed && (
                <>
                  <span className="truncate">{group.label}</span>
                  <span className="h-px flex-1 bg-[#262b2f]" />
                </>
              )}
            </div>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname === item.href ||
                      pathname.startsWith(item.href + "/");

                return (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      title={item.label}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 border-l-[3px] px-2.5 py-2 text-[13px] font-medium transition-colors",
                        collapsed && "justify-center px-0",
                        isActive
                          ? "border-l-[#c8322c] bg-[#252a2f] text-white font-semibold"
                          : "border-l-transparent text-[#a7aeb2] hover:bg-[#1d2125] hover:text-white"
                      )}
                    >
                      <NavIcon
                        name={item.icon}
                        className={cn(
                          "h-4 w-4 shrink-0",
                          isActive ? "text-[#c8322c]" : "text-[#8b949b]"
                        )}
                      />
                      {!collapsed && (
                        <>
                          <span className="flex-1 truncate">{item.shortLabel}</span>
                          {item.stage > 1 && (
                            <span className="font-mono text-[10px] text-[#6d767d]">
                              E{item.stage}
                            </span>
                          )}
                        </>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Pie de barra lateral */}
      <div className="border-t border-[#262b2f] p-2.5">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className={cn(
            "hidden lg:flex w-full items-center gap-3 rounded-sm px-2.5 py-2 text-xs text-[#8d969d] hover:bg-[#1d2125] hover:text-white cursor-pointer",
            collapsed && "justify-center px-0"
          )}
          title={collapsed ? "Expandir menú" : "Contraer menú"}
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <>
              <PanelLeftClose className="h-4 w-4" />
              <span>Contraer menú</span>
            </>
          )}
        </button>
        {!collapsed && (
          <div className="mt-2 px-2.5 text-[11px] leading-relaxed text-[#6b747b]">
            <span className="font-mono text-[#a7aeb2]">Ctrl+K</span> buscar ·{" "}
            <span className="font-mono text-[#a7aeb2]">G + letra</span> ir
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Sidebar desktop */}
      <aside
        className={cn(
          "hidden lg:block sticky top-0 h-screen shrink-0 transition-[width] duration-200",
          collapsed ? "w-16" : "w-[244px]"
        )}
      >
        {sidebarContent}
      </aside>

      {/* Drawer móvil */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="relative w-[260px] max-w-[85vw] h-full shadow-xl">
            {sidebarContent}
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Cerrar menú"
              className="absolute right-3 top-4 inline-flex h-8 w-8 items-center justify-center rounded-sm text-[#a7aeb2] hover:bg-[#252a2f] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div
            className="flex-1 bg-[#0f1214]/65"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Área principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Barra superior */}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-white px-4 lg:px-7">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Abrir menú"
            className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-border text-foreground hover:bg-secondary lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          {/* Breadcrumb */}
          <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground min-w-0">
            <span className="hidden sm:inline">0{currentItem.groupIndex}</span>
            <ChevronRight className="hidden sm:inline h-3 w-3 shrink-0" />
            <span className="hidden sm:inline truncate">{currentItem.group}</span>
            <ChevronRight className="hidden sm:inline h-3 w-3 shrink-0" />
            <span className="text-foreground font-bold truncate">
              {currentItem.label}
            </span>
          </div>

          <div className="flex-1" />

          {/* Trigger paleta de comandos */}
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="hidden md:flex items-center gap-2.5 min-w-[210px] rounded-sm border border-input bg-background px-3 py-1.5 text-xs text-muted-foreground hover:border-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span className="flex-1 text-left">Buscar módulo...</span>
            <kbd>Ctrl K</kbd>
          </button>

          {/* Acceso directo escáner en desktop */}
          <Button
            variant={pathname === "/escanear" ? "default" : "charcoal"}
            size="sm"
            asChild
            className="hidden sm:inline-flex"
          >
            <Link href="/escanear">
              <ScanBarcode className="h-3.5 w-3.5" />
              <span>Escanear</span>
            </Link>
          </Button>

          {/* Estado de Supabase */}
          <div
            className={cn(
              "hidden sm:inline-flex items-center gap-2 rounded-sm border px-2.5 py-1 text-[11.5px] font-semibold",
              supabaseConfigured
                ? "border-[#b7d8c5] bg-[#eaf4ee] text-[#1f5a3b]"
                : "border-[#e6cf84] bg-[#fbf3da] text-[#7a5600]"
            )}
          >
            <Database className="h-3.5 w-3.5 shrink-0" />
            <span>
              {supabaseConfigured ? "Supabase activo" : "Supabase sin configurar"}
            </span>
          </div>

          {/* Usuario / Sesión */}
          {userEmail ? (
            <div className="flex items-center gap-2">
              <div className="hidden xl:flex items-center gap-1.5 text-xs text-muted-foreground border border-border bg-secondary px-2.5 py-1 rounded-sm">
                <User className="h-3.5 w-3.5" />
                <span className="max-w-[160px] truncate">{userEmail}</span>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleSignOut}
                disabled={signingOut}
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Salir</span>
              </Button>
            </div>
          ) : (
            <Button variant="outline" size="sm" asChild>
              <Link href="/login">
                <LogIn className="h-3.5 w-3.5" />
                <span>Acceso</span>
              </Link>
            </Button>
          )}
        </header>

        {/* Contenido */}
        <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-5 pb-24 lg:px-7 lg:py-7 lg:pb-10">
          {children}
        </main>

        {/* Barra inferior mobile-first con Escáner como herramienta principal */}
        <nav
          aria-label="Navegación móvil"
          className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-white lg:hidden pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-5 items-end h-16 px-1">
            <Link
              href="/"
              className={cn(
                "flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-semibold",
                pathname === "/"
                  ? "text-[#c8322c]"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <LayoutDashboard className="h-5 w-5" />
              <span>Tablero</span>
            </Link>

            <Link
              href="/materiales"
              className={cn(
                "flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-semibold",
                pathname.startsWith("/materiales")
                  ? "text-[#c8322c]"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Boxes className="h-5 w-5" />
              <span>Materiales</span>
            </Link>

            <div className="flex flex-col items-center justify-end pb-1.5">
              <Link
                href="/escanear"
                aria-label="Escanear código QR o de barras"
                className={cn(
                  "flex h-14 w-14 -mt-6 flex-col items-center justify-center border-2 border-white bg-[#c8322c] text-white shadow-md transition-colors hover:bg-[#a32520]",
                  pathname === "/escanear" && "ring-2 ring-[#14171a]"
                )}
              >
                <ScanBarcode className="h-6 w-6" />
              </Link>
              <span className="mt-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#14171a]">
                Escanear
              </span>
            </div>

            <Link
              href="/inventario"
              className={cn(
                "flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-semibold",
                pathname.startsWith("/inventario")
                  ? "text-[#c8322c]"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Warehouse className="h-5 w-5" />
              <span>Depósito</span>
            </Link>

            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <Menu className="h-5 w-5" />
              <span>Menú</span>
            </button>
          </div>
        </nav>
      </div>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
