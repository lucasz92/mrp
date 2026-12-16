"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeftRight,
  Boxes,
  Camera,
  CameraOff,
  CheckCircle2,
  ClipboardList,
  Database,
  Flashlight,
  MapPin,
  PackagePlus,
  ScanBarcode,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/utils";

interface ScannedMaterial {
  id: string;
  code: string;
  description: string;
  unit: string;
  brand: string | null;
  manufacturer: string | null;
  stock: number;
  min_stock: number;
  max_stock: number;
  location_label: string | null;
  supplier_label: string | null;
  active: boolean;
}

interface ScannedLocation {
  id: string;
  code: string;
  name: string;
  sector: string | null;
  panol: string | null;
  row_code: string | null;
  column_code: string | null;
  level_code: string | null;
  position_code: string | null;
  location_type: string;
  max_capacity: number | null;
  capacity_unit: string | null;
  warehouse?: { code: string; name: string } | null;
}

type ScanResponse =
  | { kind: "material"; matchedBy: string; material: ScannedMaterial }
  | {
      kind: "location";
      location: ScannedLocation;
      items: Array<{
        quantity: number;
        material: { id: string; code: string; description: string; unit: string } | null;
      }>;
    }
  | { kind: "not_found"; code: string; message: string }
  | { kind: "schema_pending"; code: string; message: string }
  | { kind: "unconfigured"; code: string; message: string }
  | { kind: "error"; message: string };

interface RecentScan {
  code: string;
  kind: ScanResponse["kind"];
  label: string;
  time: string;
}

type BarcodeDetectorLike = {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
};

export function CodeScanner() {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const rafRef = React.useRef<number | null>(null);
  const lastDetectedRef = React.useRef<{ code: string; at: number }>({
    code: "",
    at: 0,
  });

  const [cameraActive, setCameraActive] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [detectorSupported, setDetectorSupported] = React.useState<boolean | null>(null);
  const [torchOn, setTorchOn] = React.useState(false);
  const [torchSupported, setTorchSupported] = React.useState(false);

  const [manualCode, setManualCode] = React.useState("");
  const [searching, setSearching] = React.useState(false);
  const [result, setResult] = React.useState<ScanResponse | null>(null);
  const [recent, setRecent] = React.useState<RecentScan[]>([]);

  React.useEffect(() => {
    setDetectorSupported(
      typeof window !== "undefined" && "BarcodeDetector" in window
    );
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lookupCode = React.useCallback(async (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    setSearching(true);
    setManualCode(code);
    try {
      const res = await fetch(`/mrp-api/scan?code=${encodeURIComponent(code)}`);
      const data = (await res.json()) as ScanResponse;
      setResult(data);

      const label =
        data.kind === "material"
          ? data.material.description
          : data.kind === "location"
            ? data.location.name
            : data.kind === "not_found"
              ? "Código no encontrado"
              : "Verificación";

      setRecent((prev) => [
        {
          code,
          kind: data.kind,
          label,
          time: new Date().toLocaleTimeString("es-AR", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
        ...prev.filter((item) => item.code !== code).slice(0, 7),
      ]);
    } catch {
      setResult({
        kind: "error",
        message: "No se pudo consultar el servidor. Verificá tu conexión.",
      });
    } finally {
      setSearching(false);
    }
  }, []);

  const stopCamera = React.useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        "Este navegador no permite acceso a la cámara. Usá el campo de código manual o un lector Bluetooth/USB."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      setCameraActive(true);

      const track = stream.getVideoTracks()[0];
      const capabilities =
        track && "getCapabilities" in track
          ? (track.getCapabilities() as { torch?: boolean })
          : null;
      setTorchSupported(Boolean(capabilities?.torch));

      requestAnimationFrame(async () => {
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        const Win = window as unknown as {
          BarcodeDetector?: new (opts: {
            formats: string[];
          }) => BarcodeDetectorLike;
        };

        if (!Win.BarcodeDetector) return;

        const detector = new Win.BarcodeDetector({
          formats: [
            "qr_code",
            "ean_13",
            "ean_8",
            "code_128",
            "code_39",
            "upc_a",
            "upc_e",
            "data_matrix",
          ],
        });

        const scanLoop = async () => {
          if (!videoRef.current || !streamRef.current) return;
          if (videoRef.current.readyState >= 2) {
            try {
              const codes = await detector.detect(videoRef.current);
              const hit = codes.find((c) => c.rawValue)?.rawValue?.trim();
              if (hit) {
                const now = Date.now();
                const sameRecent =
                  lastDetectedRef.current.code === hit &&
                  now - lastDetectedRef.current.at < 2500;
                if (!sameRecent) {
                  lastDetectedRef.current = { code: hit, at: now };
                  if (navigator.vibrate) navigator.vibrate(60);
                  void lookupCode(hit);
                }
              }
            } catch {
              // Ignorar frames transitorios
            }
          }
          rafRef.current = requestAnimationFrame(scanLoop);
        };

        rafRef.current = requestAnimationFrame(scanLoop);
      });
    } catch {
      setCameraError(
        "No se pudo activar la cámara. Revisá los permisos del navegador o ingresá el código manualmente."
      );
      stopCamera();
    }
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void lookupCode(manualCode);
  };

  return (
    <div className="space-y-5">
      {/* Visor principal de cámara — Mobile-first */}
      <Card className="overflow-hidden">
        <div className="relative bg-[#14171a] text-white">
          {cameraActive ? (
            <div className="relative aspect-[4/3] sm:aspect-[16/9] max-h-[380px] w-full overflow-hidden bg-black">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              {/* Marco de enfoque industrial sólido */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-8">
                <div className="relative h-44 w-64 max-w-full border border-white/30">
                  <span className="absolute -left-0.5 -top-0.5 h-6 w-6 border-l-4 border-t-4 border-[#1C9B68]" />
                  <span className="absolute -right-0.5 -top-0.5 h-6 w-6 border-r-4 border-t-4 border-[#1C9B68]" />
                  <span className="absolute -bottom-0.5 -left-0.5 h-6 w-6 border-b-4 border-l-4 border-[#1C9B68]" />
                  <span className="absolute -bottom-0.5 -right-0.5 h-6 w-6 border-b-4 border-r-4 border-[#1C9B68]" />
                  <span className="absolute left-2 right-2 top-1/2 h-[2px] -translate-y-1/2 bg-[#1C9B68]/85" />
                </div>
              </div>

              {/* Controles flotantes */}
              <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                <span className="bg-[#14171a]/90 px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-white">
                  {detectorSupported
                    ? "Apuntá al QR o código de barras"
                    : "Cámara activa · Ingresá el código abajo"}
                </span>
                <div className="flex items-center gap-2">
                  {torchSupported && (
                    <Button
                      type="button"
                      size="sm"
                      variant={torchOn ? "default" : "charcoal"}
                      onClick={toggleTorch}
                    >
                      <Flashlight className="h-4 w-4" />
                      <span className="sr-only">Linterna</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="charcoal"
                    onClick={stopCamera}
                  >
                    <CameraOff className="h-4 w-4" />
                    Detener
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-4 px-5 py-9 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#1C9B68] text-white">
                <ScanBarcode className="h-8 w-8" />
              </div>
              <div className="space-y-1 max-w-md">
                <h2 className="text-lg font-bold uppercase tracking-wide text-white">
                  Escáner de planta y depósito
                </h2>
                <p className="text-xs text-[#a7aeb2] leading-relaxed">
                  Leé códigos QR o de barras de materiales, códigos alternativos
                  y etiquetas de ubicación física para consultar stock o operar
                  al instante.
                </p>
              </div>
              <Button
                type="button"
                size="lg"
                onClick={startCamera}
                className="w-full sm:w-auto min-w-[220px] h-12 text-sm"
              >
                <Camera className="h-5 w-5" />
                Activar cámara
              </Button>
            </div>
          )}
        </div>

        {/* Entrada directa para teclado / pistola Bluetooth-USB */}
        <CardContent className="bg-white border-t border-border p-4">
          {cameraError && (
            <div className="mb-3 flex items-start gap-2 border-l-4 border-[#a67400] bg-[#fbf3da] px-3 py-2 text-xs text-[#6b4c00]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{cameraError}</span>
            </div>
          )}

          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Código de material, ubicación o lectura USB/Bluetooth..."
                className="h-11 pl-9 font-mono text-sm"
                autoComplete="off"
              />
            </div>
            <Button
              type="submit"
              variant="charcoal"
              className="h-11 px-4 shrink-0"
              disabled={searching || !manualCode.trim()}
            >
              {searching ? "Buscando..." : "Buscar"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Resultado del escaneo */}
      {result && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {result.kind === "material" && (
                <>
                  <Boxes className="h-4 w-4 text-[#1C9B68]" />
                  Material encontrado
                </>
              )}
              {result.kind === "location" && (
                <>
                  <MapPin className="h-4 w-4 text-[#1C9B68]" />
                  Ubicación encontrada
                </>
              )}
              {result.kind === "not_found" && (
                <>
                  <AlertCircle className="h-4 w-4 text-[#a67400]" />
                  Sin coincidencias
                </>
              )}
              {(result.kind === "schema_pending" ||
                result.kind === "unconfigured" ||
                result.kind === "error") && (
                <>
                  <Database className="h-4 w-4 text-[#1C9B68]" />
                  Estado de conexión
                </>
              )}
            </CardTitle>
            {result.kind === "material" && (
              <Badge variant="ok">Coincidencia: {result.matchedBy}</Badge>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {result.kind === "material" && (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-lg font-bold text-foreground">
                      {result.material.code}
                    </div>
                    <div className="text-sm font-medium text-foreground mt-0.5">
                      {result.material.description}
                    </div>
                    {(result.material.brand || result.material.manufacturer) && (
                      <div className="text-xs text-muted-foreground mt-1">
                        {[result.material.brand, result.material.manufacturer]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      Stock físico
                    </div>
                    <div className="font-mono text-2xl font-bold text-foreground">
                      {formatNumber(result.material.stock)}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        {result.material.unit}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 border border-border bg-background p-3 text-xs">
                  <div>
                    <span className="block font-mono text-[10px] uppercase text-muted-foreground">
                      Mínimo / Máximo
                    </span>
                    <strong className="font-mono text-foreground">
                      {formatNumber(result.material.min_stock)} /{" "}
                      {formatNumber(result.material.max_stock)}
                    </strong>
                  </div>
                  <div>
                    <span className="block font-mono text-[10px] uppercase text-muted-foreground">
                      Ubicación
                    </span>
                    <strong className="font-mono text-foreground">
                      {result.material.location_label || "Sin asignar"}
                    </strong>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <span className="block font-mono text-[10px] uppercase text-muted-foreground">
                      Proveedor
                    </span>
                    <strong className="text-foreground">
                      {result.material.supplier_label || "—"}
                    </strong>
                  </div>
                </div>

                {/* Acciones rápidas móviles */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <Button variant="default" size="sm" className="h-10" asChild>
                    <Link href="/movimientos">
                      <ArrowLeftRight className="h-4 w-4" />
                      Mover / Ajustar
                    </Link>
                  </Button>
                  <Button variant="outline" size="sm" className="h-10" asChild>
                    <Link href="/inventario">
                      <MapPin className="h-4 w-4" />
                      Ubicaciones
                    </Link>
                  </Button>
                  <Button variant="outline" size="sm" className="h-10" asChild>
                    <Link href="/recepciones">
                      <PackagePlus className="h-4 w-4" />
                      Recibir OC
                    </Link>
                  </Button>
                  <Button variant="outline" size="sm" className="h-10" asChild>
                    <Link href="/solicitudes">
                      <ClipboardList className="h-4 w-4" />
                      Solicitar
                    </Link>
                  </Button>
                </div>
              </>
            )}

            {result.kind === "location" && (
              <>
                <div>
                  <div className="font-mono text-lg font-bold text-foreground">
                    {result.location.code}
                  </div>
                  <div className="text-sm font-medium text-foreground">
                    {result.location.name}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                    {result.location.warehouse && (
                      <Badge variant="charcoal">
                        {result.location.warehouse.name}
                      </Badge>
                    )}
                    {[
                      result.location.sector && `Sector ${result.location.sector}`,
                      result.location.panol && `Pañol ${result.location.panol}`,
                      result.location.row_code && `Fila ${result.location.row_code}`,
                      result.location.column_code &&
                        `Col ${result.location.column_code}`,
                      result.location.level_code &&
                        `Nivel ${result.location.level_code}`,
                      result.location.position_code &&
                        `Pos ${result.location.position_code}`,
                    ]
                      .filter(Boolean)
                      .map((part) => (
                        <Badge key={String(part)} variant="default">
                          {part}
                        </Badge>
                      ))}
                  </div>
                </div>

                <div>
                  <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                    Contenido en esta ubicación ({result.items.length})
                  </div>
                  {result.items.length === 0 ? (
                    <div className="border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                      Posición libre (sin materiales con existencia).
                    </div>
                  ) : (
                    <ul className="divide-y divide-[#e9edf1] border border-border">
                      {result.items.map((item, i) => (
                        <li
                          key={item.material?.id ?? i}
                          className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-foreground">
                              {item.material?.code ?? "—"}
                            </div>
                            <div className="text-muted-foreground truncate">
                              {item.material?.description ?? ""}
                            </div>
                          </div>
                          <div className="font-mono font-bold text-foreground shrink-0">
                            {formatNumber(item.quantity)}{" "}
                            {item.material?.unit ?? ""}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}

            {(result.kind === "not_found" ||
              result.kind === "schema_pending" ||
              result.kind === "unconfigured" ||
              result.kind === "error") && (
              <div className="space-y-3">
                <p className="text-sm text-foreground">{result.message}</p>
                {result.kind === "not_found" && (
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/materiales">
                      <Boxes className="h-4 w-4" />
                      Ir al Maestro de materiales
                    </Link>
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Historial rápido de lecturas de la sesión */}
      {recent.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Últimas lecturas de esta sesión</CardTitle>
            <span className="font-mono text-[11px] text-muted-foreground">
              {recent.length}
            </span>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y divide-[#e9edf1]">
              {recent.map((item) => (
                <li key={item.code}>
                  <button
                    type="button"
                    onClick={() => void lookupCode(item.code)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-secondary cursor-pointer"
                  >
                    <div className="min-w-0 flex items-center gap-2.5">
                      {item.kind === "material" || item.kind === "location" ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1C9B68]" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0 text-[#a67400]" />
                      )}
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-bold text-foreground">
                          {item.code}
                        </div>
                        <div className="text-xs text-muted-foreground truncate">
                          {item.label}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-muted-foreground shrink-0">
                      {item.time}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
