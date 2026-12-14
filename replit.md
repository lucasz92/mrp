# Gestión de Materiales Integral (MRP)

Aplicación web profesional en Next.js (App Router) + Supabase (PostgreSQL + Auth) para la gestión integral de materiales, inventario, ubicaciones, estructuras BOM, puestos de trabajo, compras, recepciones y planificación de producción (MRP).

## Run & Operate

- `PORT=3000 pnpm --filter @workspace/mrp-web run dev` — servidor de desarrollo Next.js (workflow `Start application`)
- `pnpm --filter @workspace/mrp-web run build` — build de producción Next.js (listo para Vercel)
- `pnpm run typecheck` — validación de tipos en todo el monorepo
- Variables requeridas en Supabase:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`

## Stack

- Next.js 15 (App Router), React 19, TypeScript 5.9
- Tailwind CSS v4, shadcn/ui, Lucide React
- Supabase (PostgreSQL + Auth + RLS) via `@supabase/ssr` y `@supabase/supabase-js`
- Preparado para despliegue en Vercel (`artifacts/mrp-web/vercel.json`)

## Where things live

- `artifacts/mrp-web/src/app/` — rutas App Router (`(app)` shell autenticado, `(auth)/login`, `auth/callback`)
- `artifacts/mrp-web/src/lib/supabase/` — clientes Supabase (`client.ts`, `server.ts`, `middleware.ts`, `config.ts`)
- `artifacts/mrp-web/src/lib/navigation.ts` — definición única de los 13 módulos, rutas y atajos (`Ctrl+K`, `G + letra`)
- `artifacts/mrp-web/src/types/database.ts` — tipos TypeScript compartidos para todas las entidades
- `artifacts/mrp-web/supabase/migrations/0001_initial_schema.sql` — esquema relacional completo en PostgreSQL con RLS

## Architecture decisions

- Maestro único de materiales (`public.materials`) compartido por los 13 módulos; sin duplicación ni `localStorage` como base definitiva.
- Importaciones Excel incrementales: sin borrar registros ausentes, celdas vacías conservan el valor previo, ceros explícitos actualizan a cero y vista previa obligatoria antes de confirmar.
- Diseño industrial limpio: fondo gris muy claro (`#f5f6f8`), superficies blancas (`#ffffff`), acento rojo sólido (`#c8322c`), negro carbón (`#14171a` / `#202428`), tipografía Segoe UI, sin degradados ni efectos exagerados.
- Desarrollo incremental por etapas (Etapa 1: base, layout, Supabase Auth, SQL inicial y Dashboard).
