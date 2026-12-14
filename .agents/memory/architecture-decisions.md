---
name: Definitive Architecture Decisions
description: User-confirmed tech stack, scope boundaries, mobile-first requirement, and incremental Excel import rules
---

- **Persistence**: Supabase (PostgreSQL + Storage) is the **only** persistent source of truth, connected via `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Never use Replit's built-in PostgreSQL or `localStorage` as the main database.
- **Auth**: Clerk will be integrated for login in a later stage (load `clerk-auth` skill when implementing it). Until then, do not hard-block app routes behind Supabase Auth login.
- **Stack**: Next.js App Router, React, TypeScript, Tailwind CSS, shadcn/ui, Lucide React, Vercel deployment, GitHub versioning (`artifacts/mrp-web`).
- **Scope**: Specialized in Materials, Warehouse/Locations, Purchasing, Quality Inspection, Internal Requests, and Production/MRP (ERPNext-inspired concepts). Explicitly **no** accounting, HR, or sales modules.
- **Responsive**: **Mobile-first** AND desktop (shop-floor QR/barcode scanning from phone, quick warehouse operations).
- **Excel Imports**: Always incremental — never delete absent records, empty cells preserve previous values, explicit `0` updates to `0`, detect duplicates, and always show a preview before applying.
- **Data policy**: Never invent fake/real-looking data.
- **Workflow**: Work stage-by-stage, verifying each stage before proceeding.

**Why:** Explicitly confirmed by the user as mandatory architectural and product requirements.
**How to apply:** Enforce across every stage, migration, API/server action, and UI component in `artifacts/mrp-web`.
