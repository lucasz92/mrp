"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Boxes,
  ChevronDown,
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
  const [expandedGroups, setExpandedGroups] = React.useState<Record<string, boolean>>(
    () => Object.fromEntries(NAV_GROUPS.map((group) => [group.code, true]))
  );

  const currentItem = getNavItemByPath(pathname);
  const compactSidebar = collapsed && !mobileOpen;
  const visibleGroups = NAV_GROUPS;

  // Preferencias visuales locales: no se mezclan con datos de Supabase.
  React.useEffect(() => {
    try {
      const savedCollapsed = window.localStorage.getItem("mrp.sidebar.collapsed.v1");
      if (savedCollapsed === "true" || savedCollapsed === "false") {
        setCollapsed(savedCollapsed === "true");
      }

      const savedGroups = window.localStorage.getItem("mrp.sidebar.groups.v1");
      if (savedGroups) {
        const parsed: unknown = JSON.parse(savedGroups);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          setExpandedGroups((current) => ({
            ...current,
            ...Object.fromEntries(
              Object.entries(parsed).filter((entry): entry is [string, boolean] =>
                typeof entry[1] === "boolean"
              )
            ),
          }));
        }
      }
    } catch {
      // Si el navegador bloquea el almacenamiento, la navegación sigue funcionando.
    }
  }, []);

  React.useEffect(() => {
    try {
      window.localStorage.setItem("mrp.sidebar.collapsed.v1", String(collapsed));
    } catch {
      // La preferencia es opcional.
    }
  }, [collapsed]);

  React.useEffect(() => {
    try {
      window.localStorage.setItem(
        "mrp.sidebar.groups.v1",
        JSON.stringify(expandedGroups)
      );
    } catch {
      // La preferencia es opcional.
    }
  }, [expandedGroups]);

  React.useEffect(() => {
    const activeGroup = NAV_GROUPS.find((group) =>
      group.items.some((item) => item.id === currentItem.id)
    );
    if (activeGroup) {
      setExpandedGroups((current) =>
        current[activeGroup.code]
          ? current
          : { ...current, [activeGroup.code]: true }
      );
    }
  }, [currentItem.id]);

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

      const key = e.key.toLowerCase();
      if (key === "/" && !isInput) {
        e.preventDefault();
        setPaletteOpen(true);
        return;
      }

      if (isInput) return;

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
      <div className="flex h-full flex-col border-r border-[#dce4dc] bg-[#f8faf7] text-[#435047]">
      {/* Marca */}
      <button
        type="button"
        onClick={() => setPaletteOpen(true)}
        title="Cambiar o buscar módulo"
        className={cn("mrp-sidebar-control flex h-[52px] shrink-0 items-center gap-2 border-b border-[#e2e9e2] text-left transition-colors hover:bg-[#eff4ef]", compactSidebar ? "justify-center px-2" : "px-3")}
      >
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-brand text-[11px] font-bold text-[#153d21] shadow-[0_1px_2px_rgba(20,70,32,.18)]">M</div>
        {!compactSidebar && <><span className="min-w-0 flex-1 truncate text-[12px] font-semibold tracking-[-0.01em] text-[#28362c]">Gestión de materiales</span><ChevronDown className="h-3 w-3 shrink-0 text-[#758278]" /></>}
      </button>

      {/* Navegación por grupos */}
      <nav
        aria-label="Navegación principal"
        className="mrp-sidebar-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3 pt-2"
      >
        {visibleGroups.map((group) => {
          const groupExpanded = expandedGroups[group.code] !== false;
          return (
            <div key={group.code} className="mb-2">
            <button
              type="button"
              onClick={() =>
                setExpandedGroups((current) => ({
                  ...current,
                  [group.code]: !groupExpanded,
                }))
              }
              aria-expanded={groupExpanded}
              title={compactSidebar ? group.label : undefined}
              className={cn(
                "group/section flex min-h-[31px] w-full items-center gap-2 rounded-md px-2 text-left text-[11px] font-semibold tracking-[0.015em] text-[#657269] transition-colors hover:bg-[#eff4ef] hover:text-[#29372d]",
                group.index > 1 && "mt-2 pt-2",
                compactSidebar && "justify-center px-0"
              )}
            >
              {compactSidebar ? (
                <span aria-hidden="true" className="h-1 w-1 rounded-full bg-[#829087]" />
              ) : (
                <>
                  <span className="truncate">{group.label}</span>
                  {groupExpanded ? (
                    <ChevronDown className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover/section:opacity-100" />
                  ) : (
                    <ChevronRight className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover/section:opacity-100" />
                  )}
                </>
              )}
            </button>
            <ul className={cn("space-y-0.5 overflow-hidden transition-[max-height,opacity] duration-200", groupExpanded ? "max-h-[640px] opacity-100" : "max-h-0 opacity-0")}>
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
                        "mrp-nav-link group flex min-h-8 items-center gap-2.5 rounded-md px-2 text-[12px] font-medium transition-colors duration-150",
                        compactSidebar && "justify-center px-0",
                        isActive
                          ? "bg-[#e8f1e8] text-[#205b31]"
                          : "text-[#526057] hover:bg-[#eff4ef] hover:text-[#24352a]"
                      )}
                    >
                      <NavIcon
                        name={item.icon}
                        className={cn(
                          "h-[15px] w-[15px] shrink-0",
                          isActive
                            ? "text-brand-strong"
                            : "text-[#7b897e] group-hover:text-[#425348]"
                        )}
                      />
                      {!compactSidebar && (
                        <>
                          <span className="flex-1 truncate">{item.shortLabel}</span>
                        </>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
            </div>
          );
        })}
      </nav>

      {/* Pie de barra lateral */}
      <div className="border-t border-[#e2e9e2] p-3">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className={cn(
          "mrp-sidebar-control hidden lg:flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-xs font-medium text-[#647168] hover:bg-[#eff4ef] hover:text-[#28372d] cursor-pointer transition-colors",
            compactSidebar && "justify-center px-0"
          )}
          title={collapsed ? "Expandir menú" : "Contraer menú"}
        >
          {compactSidebar ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <>
              <PanelLeftClose className="h-4 w-4" />
              <span>Contraer menú</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Sidebar desktop */}
      <aside
        className={cn(
          "hidden lg:block sticky top-0 h-screen shrink-0 transition-[width] duration-200",
          collapsed ? "w-[60px]" : "w-[210px]"
        )}
      >
        {sidebarContent}
      </aside>

      {/* Drawer móvil */}
      {mobileOpen && (
        <div className="mrp-overlay-enter fixed inset-0 z-50 lg:hidden flex">
            <div className="mrp-drawer-enter relative h-full w-[280px] max-w-[88vw] shadow-xl">
            {sidebarContent}
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Cerrar menú"
              className="absolute right-3 top-4 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#69776d] hover:bg-[#e7eee7] hover:text-[#24352a]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div
            className="flex-1 bg-[#19231d]/45 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Área principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Barra superior */}
        <header className="sticky top-0 z-20 flex h-[58px] items-center gap-3 border-b border-border/80 bg-[#f8faf7]/95 px-4 backdrop-blur-xl lg:px-7">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Abrir menú"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-secondary lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          {/* Breadcrumb */}
          <div className="flex items-center gap-2 font-sans text-[12px] font-medium text-muted-foreground min-w-0">
            <ChevronRight className="hidden sm:inline h-3 w-3 shrink-0" />
            <span className="hidden sm:inline truncate text-[#68766c]">{currentItem.group}</span>
            <ChevronRight className="hidden sm:inline h-3.5 w-3.5 shrink-0 text-[#aeb5bd]" />
            <span className="text-foreground font-semibold truncate">
              {currentItem.label}
            </span>
          </div>

          <div className="flex-1" />

          {/* Trigger paleta de comandos */}
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="hidden md:flex items-center gap-2.5 min-w-[220px] rounded-lg border border-[#dce4dc] bg-[#f1f5f0] px-3 py-2 text-xs text-muted-foreground hover:border-[#b8c9b9] hover:bg-card transition-all cursor-pointer"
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
              "hidden sm:inline-flex items-center gap-2 rounded-full border px-2.5 py-1.5 text-[11px] font-medium",
              supabaseConfigured
                ? "border-[#b8d9bd] bg-[#e7f2e8] text-[#205b31]"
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
              <div className="hidden xl:flex items-center gap-2 text-xs text-muted-foreground border border-border bg-card px-2.5 py-1.5 rounded-lg">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-brand-strong"><User className="h-3.5 w-3.5" /></span>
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
        <main className="mx-auto w-full max-w-[1680px] flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-9 lg:py-8 lg:pb-12">
          {children}
        </main>

        {/* Barra inferior mobile-first con Escáner como herramienta principal */}
        <nav
          aria-label="Navegación móvil"
          className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-[#f8faf7]/95 shadow-[0_-8px_28px_rgba(27,52,32,0.08)] backdrop-blur-xl lg:hidden pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-5 items-end h-16 px-1">
            <Link
              href="/"
              className={cn(
                "flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-semibold",
                pathname === "/"
                  ? "text-brand-strong"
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
                  ? "text-brand-strong"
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
                  "flex h-14 w-14 -mt-6 flex-col items-center justify-center rounded-full border-2 border-[#f8faf7] bg-brand text-white shadow-[0_4px_12px_rgba(36,124,62,.28)] transition-colors hover:bg-brand-strong",
                  pathname === "/escanear" && "ring-2 ring-brand-strong ring-offset-2"
                )}
              >
                <ScanBarcode className="h-6 w-6" />
              </Link>
              <span className="mt-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#455349]">
                Escanear
              </span>
            </div>

            <Link
              href="/inventario"
              className={cn(
                "flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-semibold",
                pathname.startsWith("/inventario")
                  ? "text-brand-strong"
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
