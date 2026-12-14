---
name: Definitive Architecture Decisions
description: Mandatory stack, v2 Supabase schema, Supabase Auth + strict RLS, and MRP/Excel rules confirmed by the user.
---

- **Database, Auth & Storage (100% Supabase — NO Clerk)**:
  - Supabase PostgreSQL is the ONLY persistent database. Never use Replit built-in PostgreSQL or `localStorage` as main DB.
  - Authentication is exclusively **Supabase Auth** (`profiles.id` references `auth.users(id)`), with strict role-based RLS and **zero anonymous (`anon`) access** to operational tables or Storage (`material-assets` is private).
  - **Why:** User explicitly rejected Clerk and requested strict role-based RLS from day 1.
- **Inventory & Purchases v2**:
  - `materials.stock` does not exist. All stock lives in `inventory_balances` (material + location + optional lot + `stock_status` in `disponible` / `cuarentena` / `rechazado`) and is mutated ONLY through transactional PostgreSQL RPCs (`rpc_record_stock_movement`, `rpc_transfer_stock`, `rpc_record_qc_decision`).
  - Purchases and receipts use header + items (`purchase_orders` + `purchase_order_items`, `purchase_receipts` + `purchase_receipt_items`).
  - Supports optional lot tracking (`material_lots`), multilevel BOM (`bom_versions` for machines or subassemblies), and purchase/stock/consumption unit conversion factors.
  - MRP (`rpc_run_mrp`) uses cumulative allocation (never double-counts stock or incoming POs) and separates `produccion` demand from `reposicion_minmax`.
- **Frontend & Deployment**:
  - Next.js 15 App Router, React 19, TypeScript, Tailwind CSS v4, shadcn/ui, Lucide React in `artifacts/mrp-app`.
  - GitHub remote: `https://github.com/lucasz92/mrp`, deployed on Vercel (Root Directory `artifacts/mrp-app`).
  - Mobile-first + desktop UX with QR/barcode scanner (`/escanear`) as primary mobile tool.
- **Excel Imports**:
  - Always incremental, never delete absent records, empty cells preserve existing values, explicit `0` updates to `0`, detect duplicates, mandatory preview, controlled rollback via compensating stock movements.
