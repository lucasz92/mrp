import { notFound } from "next/navigation";
import { NAV_ITEMS } from "@/lib/navigation";
import { StagePlaceholder } from "@/components/modules/stage-placeholder";

export default async function ModulePlaceholderPage({
  params,
}: {
  params: Promise<{ module: string }>;
}) {
  const { module } = await params;
  const item = NAV_ITEMS.find((nav) => nav.id === module && nav.href !== "/");

  if (!item) {
    notFound();
  }

  return <StagePlaceholder item={item} />;
}
