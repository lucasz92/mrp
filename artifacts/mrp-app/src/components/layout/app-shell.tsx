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
  const [sidebarQuery, setSidebarQuery] = React.useState("");
  const sidebarSearchRef = React.useRef<HTMLInputElement>(null);
  const [expandedGroups, setExpandedGroups] = React.useState<Record<string, boolean>>(
    () => Object.fromEntries(NAV_GROUPS.map((group) => [group.code, true]))
  );

  const currentItem = getNavItemByPath(pathname);
  const compactSidebar = collapsed && !mobileOpen;
  const visibleGroups = React.useMemo(() => {
    const query = sidebarQuery.trim().toLocaleLowerCase();
    if (!query) return NAV_GROUPS;
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        [item.label, item.shortLabel, item.description, group.label]
          .join(" ")
          .toLocaleLowerCase()
          .includes(query)
      ),
    })).filter((group) => group.items.length > 0);
  }, [sidebarQuery]);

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
        sidebarSearchRef.current?.focus();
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
    <div className="flex h-full flex-col bg-[#111416] text-[#a7aeb2]">
      {/* Marca */}
      <div className={cn("flex h-[68px] shrink-0 items-center gap-3 border-b border-white/[0.07]", compactSidebar ? "justify-center px-2" : "px-4")}>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#65e5a4] to-[#25b879] text-base font-bold text-[#073b27] shadow-[0_3px_12px_rgba(62,207,142,0.18)]">
          M
        </div>
        {!compactSidebar && (
          <div className="min-w-0">
            <div className="text-[13px] font-semibold tracking-[0.015em] text-white truncate">
              MRP <span className="text-[#62d99d]">Integral</span>
            </div>
            <div className="text-[10px] tracking-[0.02em] text-[#89938e] truncate">
              Operaciones y abastecimiento
            </div>
          </div>
        )}
      </div>

      <div className="h-px w-full shrink-0 bg-gradient-to-r from-[#3ecf8e]/70 via-[#5a8dee]/35 to-transparent" />

      <div className={cn("shrink-0 pt-3", compactSidebar ? "px-3" : "px-3")}>
        {compactSidebar ? (
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            title="Buscar módulos (Ctrl+K)"
            aria-label="Buscar módulos"
            className="flex h-10 w-full items-center justify-center rounded-lg border border-white/[0.08] text-[#9ba59f] transition-colors hover:border-white/[0.15] hover:bg-white/[0.06] hover:text-white"
          >
            <Search className="h-4 w-4" />
          </button>
        ) : (
          <label className="flex h-10 items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.035] px-3 text-[#8f9993] transition-colors focus-within:border-[#3ecf8e]/45 focus-within:bg-white/[0.055]">
            <Search className="h-4 w-4 shrink-0" />
            <input
              type="search"
              value={sidebarQuery}
              onChange={(event) => {
                const query = event.target.value;
                setSidebarQuery(query);
                if (query.trim()) {
                  setExpandedGroups((current) => ({
                    ...current,
                    ...Object.fromEntries(NAV_GROUPS.map((group) => [group.code, true])),
                  }));
                }
              }}
              ref={sidebarSearchRef}
              placeholder="Buscar en el menú"
              aria-label="Buscar módulos de navegación"
              className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-[#75807a]"
            />
            <kbd className="border-white/[0.12] bg-white/[0.05] text-[#aeb7b2]">/</kbd>
          </label>
        )}
      </div>

      {/* Navegación por grupos */}
      <nav
        aria-label="Navegación principal"
        className="mrp-sidebar-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 pt-1"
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
                "group/section flex w-full items-center gap-2 rounded-md px-2 pb-2 pt-4 text-left text-[10px] font-semibold uppercase tracking-[0.13em] text-[#79837e] transition-colors hover:text-[#c2cbc6]",
                compactSidebar && "justify-center px-0"
              )}
            >
              <span className="text-[#3ecf8e]">{group.code}</span>
              {!compactSidebar && (
                <>
                  <span className="truncate">{group.label}</span>
                  <span className="h-px flex-1 bg-white/[0.07]" />
                  {groupExpanded ? (
                    <ChevronDown className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover/section:opacity-100" />
                  ) : (
                    <ChevronRight className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover/section:opacity-100" />
                  )}
                </>
              )}
            </button>
            <ul className={cn("space-y-1 overflow-hidden transition-[max-height,opacity] duration-200", groupExpanded ? "max-h-[640px] opacity-100" : "max-h-0 opacity-0")}>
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
                        "group flex items-center gap-3 rounded-lg border border-transparent px-2.5 py-[9px] text-[13px] font-medium transition-all duration-150",
                        compactSidebar && "justify-center px-0",
                        isActive
                          ? "border-white/[0.08] bg-white/[0.075] text-white font-semibold shadow-[inset_2px_0_0_#3ecf8e]"
                          : "text-[#a7aeb2] hover:bg-white/[0.055] hover:text-white"
                      )}
                    >
                      <NavIcon
                        name={item.icon}
                        className={cn(
                          "h-4 w-4 shrink-0",
                          isActive
                            ? "text-[#62d99d]"
                            : "text-[#89938e] group-hover:text-[#c4cec9]"
                        )}
                      />
                      {!compactSidebar && (
                        <>
                          <span className="flex-1 truncate">{item.shortLabel}</span>
                          {item.stage > 1 && (
                            <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-medium text-[#87918c]">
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
          );
        })}
        {visibleGroups.length === 0 && (
          <div className="px-2 py-8 text-center text-xs text-[#87918c]">
            No se encontraron módulos.
          </div>
        )}
      </nav>

      {/* Pie de barra lateral */}
      <div className="border-t border-white/[0.07] p-3">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className={cn(
            "hidden lg:flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-xs text-[#8d969d] hover:bg-white/[0.055] hover:text-white cursor-pointer transition-colors",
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
        {!compactSidebar && (
          <div className="mt-2 px-2.5 text-[10px] leading-relaxed text-[#75807a]">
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
          collapsed ? "w-[72px]" : "w-[260px]"
        )}
      >
        {sidebarContent}
      </aside>

      {/* Drawer móvil */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="relative h-full w-[280px] max-w-[88vw] shadow-xl">
            {sidebarContent}
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Cerrar menú"
              className="absolute right-3 top-4 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#a7aeb2] hover:bg-[#252a2f] hover:text-white"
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
        <header className="sticky top-0 z-20 flex h-[62px] items-center gap-3 border-b border-border/80 bg-white/90 px-4 backdrop-blur-xl lg:px-8">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Abrir menú"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-white text-foreground hover:bg-secondary lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          {/* Breadcrumb */}
          <div className="flex items-center gap-2 font-sans text-[12px] font-medium text-muted-foreground min-w-0">
            <ChevronRight className="hidden sm:inline h-3 w-3 shrink-0" />
            <span className="hidden sm:inline truncate text-[#777f88]">{currentItem.group}</span>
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
            className="hidden md:flex items-center gap-2.5 min-w-[220px] rounded-lg border border-[#e6e9ed] bg-[#f7f8fa] px-3 py-2 text-xs text-muted-foreground hover:border-[#c5ccd3] hover:bg-white transition-all cursor-pointer"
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
              <div className="hidden xl:flex items-center gap-2 text-xs text-muted-foreground border border-border bg-white px-2.5 py-1.5 rounded-lg">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#eaf8f1] text-[#138355]"><User className="h-3.5 w-3.5" /></span>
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
          className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-white/95 shadow-[0_-8px_28px_rgba(20,30,40,0.055)] backdrop-blur-xl lg:hidden pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-5 items-end h-16 px-1">
            <Link
              href="/"
              className={cn(
                "flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-semibold",
                pathname === "/"
                  ? "text-[#1C9B68]"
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
                  ? "text-[#1C9B68]"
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
                  "flex h-14 w-14 -mt-6 flex-col items-center justify-center rounded-full border-2 border-white bg-[#1C9B68] text-white shadow-md transition-colors hover:bg-[#167d54]",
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
                  ? "text-[#1C9B68]"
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
