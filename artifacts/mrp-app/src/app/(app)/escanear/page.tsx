import { CodeScanner } from "@/components/scanner/code-scanner";

export const dynamic = "force-dynamic";

export default function ScannerPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <div className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#1C9B68] mb-1">
          01 · Operación en planta y depósito
        </div>
        <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-foreground uppercase">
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
