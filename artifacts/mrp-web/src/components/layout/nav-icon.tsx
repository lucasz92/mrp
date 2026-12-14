import {
  ArrowLeftRight,
  Boxes,
  Calculator,
  Factory,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  Network,
  PackagePlus,
  ShoppingCart,
  SlidersHorizontal,
  Warehouse,
  Wrench,
} from "lucide-react";
import type { NavItem } from "@/lib/navigation";

const ICONS: Record<NavItem["icon"], React.ComponentType<{ className?: string }>> = {
  "layout-dashboard": LayoutDashboard,
  boxes: Boxes,
  network: Network,
  wrench: Wrench,
  warehouse: Warehouse,
  "arrow-left-right": ArrowLeftRight,
  "shopping-cart": ShoppingCart,
  "package-plus": PackagePlus,
  factory: Factory,
  calculator: Calculator,
  "sliders-horizontal": SlidersHorizontal,
  "file-spreadsheet": FileSpreadsheet,
  history: History,
};

export function NavIcon({
  name,
  className = "h-4 w-4 shrink-0",
}: {
  name: NavItem["icon"];
  className?: string;
}) {
  const Icon = ICONS[name];
  return <Icon className={className} aria-hidden="true" />;
}
