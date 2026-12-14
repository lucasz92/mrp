# Gestión de Materiales Integral (MRP)

Aplicación web profesional **mobile-first y desktop** en Next.js (App Router) + Supabase (PostgreSQL, Auth y Storage) para la gestión integral de materiales, depósitos y ubicaciones jerárquicas, inventario, compras, recepciones, calidad, solicitudes internas y planificación de producción (MRP).

## Run & Operate

- `PORT=3000 pnpm --filter @workspace/mrp-web run dev` — servidor de desarrollo Next.js (workflow `Start application`)
- `pnpm --filter @workspace/mrp-web run build` — build de producción Next.js (preparado para Vercel)
- `pnpm run typecheck` — validación de tipos en todo el monorepo
- Variables requeridas de Supabase:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`

## Stack definitivo

- Next.js 15 (App Router), React 19, TypeScript 5.9
- Tailwind CSS v4, shadcn/ui, Lucide React
- Supabase: PostgreSQL (única fuente de datos persistente), Supabase Auth, Supabase Storage (`material-assets`)
- Despliegue: Vercel · Versionado: GitHub

## Where things live

- `artifacts/mrp-web/supabase/migrations/0001_initial_schema.sql` — esquema PostgreSQL definitivo (28+ tablas, vista `v_material_stock_summary`, bucket Storage `material-assets`, 11 reglas base de alertas, RLS e inmutabilidad de kardex/auditoría)
- `artifacts/mrp-web/src/app/` — rutas App Router
- `artifacts/mrp-web/src/lib/supabase/` — clientes SSR/Browser/Middleware
- `artifacts/mrp-web/src/lib/navigation.ts` — mapa de módulos, etapas y atajos
- `artifacts/mrp-web/src/types/database.ts` — tipos TypeScript alineados con Supabase

## Architecture decisions

- **Supabase es la única fuente persistente**: no usar PostgreSQL integrado de Replit ni `localStorage` como base definitiva.
- **Enfoque especializado inspirado en ERPNext**: solo materiales, depósito, compras, calidad, solicitudes internas y producción/MRP (sin contabilidad, RRHH ni ventas).
- **Mobile-first + desktop**: preparado para consulta y escaneo QR/código de barras desde celular en planta y depósito.
- **Reglas estrictas de importación Excel**: incremental, sin borrar ausentes, vacíos conservan valor, ceros explícitos actualizan a 0, detección de duplicados y vista previa obligatoria.
