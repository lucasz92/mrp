import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  Calculator,
  ClipboardList,
  Factory,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  Network,
  PackagePlus,
  ScanBarcode,
  ShieldCheck,
  ShoppingCart,
  Settings,
  SlidersHorizontal,
  Store,
  Tags,
  Warehouse,
  Wrench,
  MapPin,
} from "lucide-react";
import type { NavItem } from "@/lib/navigation";

const ICONS: Record<
  NavItem["icon"],
  React.ComponentType<{ className?: string }>
> = {
  "layout-dashboard": LayoutDashboard,
  bell: Bell,
  boxes: Boxes,
  network: Network,
  wrench: Wrench,
  warehouse: Warehouse,
  "arrow-left-right": ArrowLeftRight,
  "clipboard-list": ClipboardList,
  "shopping-cart": ShoppingCart,
  "package-plus": PackagePlus,
  "scan-barcode": ScanBarcode,
  "shield-check": ShieldCheck,
  factory: Factory,
  calculator: Calculator,
  "sliders-horizontal": SlidersHorizontal,
  "bar-chart-3": BarChart3,
  "file-spreadsheet": FileSpreadsheet,
  history: History,
  settings: Settings,
  store: Store,
  tags: Tags,
  "map-pin": MapPin,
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
