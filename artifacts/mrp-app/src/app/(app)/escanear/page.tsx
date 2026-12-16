import { CodeScanner } from "@/components/scanner/code-scanner";

export const dynamic = "force-dynamic";

export default function ScannerPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.11em] text-brand-strong">
          01 · Operación en planta y depósito
        </div>
        <h1 className="text-2xl font-semibold tracking-[-0.035em] text-foreground lg:text-3xl">
          Escanear código
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Consultá materiales, ubicaciones físicas y stock en segundos desde el
          celular o un lector de barras.
        </p>
      </div>

      <CodeScanner />
    </div>
  );
}
