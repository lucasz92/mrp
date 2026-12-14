# Configuración y puesta en marcha

## Estado actual

La aplicación está en `artifacts/mrp-app` y usa Next.js 15, React 19, TypeScript,
Tailwind CSS 4 y Supabase Auth/PostgreSQL. Supabase es el almacenamiento previsto
para los datos operativos; no se usa `localStorage` como base de datos. No hay
credenciales ni un proyecto Supabase conectado desde este repositorio.

El dashboard y el escáner consultan Supabase; Materiales ya permite consultar,
crear y editar registros en el maestro compartido. Inventario, estructuras, MRP,
compras y los demás módulos todavía incluyen pantallas de alcance, no flujos
operativos completos.

## Variables de entorno

Desde la raíz del repositorio:

```sh
cp artifacts/mrp-app/.env.example artifacts/mrp-app/.env.local
```

Completar `artifacts/mrp-app/.env.local`:

| Variable | Uso |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Clave pública/publishable del proyecto (también se acepta la legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Solo servidor**; necesaria para que un administrador invite usuarios desde Configuración |

Obtener URL y claves en **Supabase → Project Settings → API**. La service role
key no debe tener prefijo `NEXT_PUBLIC_`, no debe enviarse al navegador ni
compartirse. No guardes `.env.local` en Git. En Vercel, configura las mismas
variables para cada entorno; `SUPABASE_SERVICE_ROLE_KEY` debe existir únicamente
como variable de servidor.

## Configuración manual obligatoria en Supabase

1. Crea un proyecto Supabase y configura la URL de la aplicación en
   **Authentication → URL Configuration → Site URL** y en las Redirect URLs.
   Incluye `http://localhost:3000/auth/callback` para desarrollo y el callback
   HTTPS de cada entorno desplegado.
2. En **Authentication → Providers → Email**, desactiva **Enable sign ups** antes
   de habilitar el acceso público a la aplicación. Mantén activada la verificación
   de correo y configura el proveedor de correo para invitaciones y recuperación.
3. En **SQL Editor**, ejecuta en orden:
   - `artifacts/mrp-app/supabase/migrations/0001_initial_schema.sql`
   - `artifacts/mrp-app/supabase/migrations/0002_auth_roles_material_audit.sql`
4. Copia las credenciales públicas a `.env.local`, reinicia Next.js y verifica el
   inicio de sesión.
5. Si usarás invitaciones desde la pantalla **Configuración**, agrega la
   service role key solo al entorno de servidor. Sin ella, las invitaciones
   permanecen deshabilitadas y se informa el motivo.

La segunda migración convierte los roles anteriores no administradores a
`consulta` para no conservar permisos concedidos bajo el antiguo registro
público. Un administrador deberá cambiar a `operador` los perfiles existentes
que realmente requieran escritura.

## Crear el primer administrador

No hay registro público y el trigger de Auth crea los perfiles nuevos como
`consulta`; ningún primer usuario recibe privilegios automáticamente.

1. Con los registros públicos ya desactivados, crea/invita el usuario inicial
   desde **Supabase → Authentication → Users → Add user**. Confirma su correo.
2. En **SQL Editor**, asigna admin a ese correo y verifica la fila devuelta:

   ```sql
   update public.profiles
   set role = 'admin', active = true
   where lower(email) = lower('admin@tu-empresa.example')
   returning id, email, role, active;
   ```

3. Inicia sesión con ese usuario. Desde **Configuración** se pueden invitar
   usuarios como `operador` o `consulta`, cambiar roles y desactivar perfiles.
   La API comprueba sesión, perfil activo, rol administrador y origen de la
   solicitud; la clave privilegiada nunca se entrega al navegador.

No uses el cliente del navegador ni una tabla propia para crear/guardar
contraseñas. La recuperación de contraseña envía un enlace de Supabase Auth y
permite establecer una nueva contraseña en `/reset-password`.

## Ejecutar y comprobar

Desde la raíz:

```sh
pnpm install
pnpm --filter @workspace/mrp-app run dev
```

Abrir `http://localhost:3000`. Las rutas de la aplicación y las API requieren
sesión y perfil activo; las consultas y mutaciones a tablas están sujetas a RLS.
El middleware renueva la sesión mediante cookies SSR de Supabase y el layout
vuelve a validar el usuario en servidor.

Comprobaciones disponibles:

```sh
pnpm --filter @workspace/mrp-app run typecheck
pnpm --filter @workspace/mrp-app run build
```

## Maestro e inventario

Materiales consulta la tabla `public.materials`, sus categorías, proveedores y
ubicaciones, y obtiene cantidades de `v_material_stock_summary`. El código es
único; el formulario permite crear y editar atributos del maestro. El stock
disponible es de solo lectura aquí: la migración existente guarda existencias en
`inventory_balances` y exige RPC transaccionales para movimientos.

Las pantallas de importación XLSX/CSV, historial reversible de importaciones y
los flujos de movimientos de inventario tienen alcance parcial. La pantalla
`/importar-exportar` implementa lectura XLSX/CSV, reconocimiento y asignación
de columnas, vista previa, detección de duplicados e aplicación transaccional
del maestro mediante `rpc_apply_materials_import`. Los cambios quedan registrados
en `import_batches` e `import_batch_items` y pueden revertirse mediante
`rpc_revert_materials_import`.

No importes stock editando `materials`: ese campo no existe en el esquema y el
saldo debe entrar mediante los movimientos de inventario. El RPC de movimiento
ya existe en la migración inicial, pero la interfaz administrativa de stock,
ubicaciones y compensaciones todavía está pendiente.
La migración del maestro no elimina datos previos y no se añadió ningún
mecanismo que borre `localStorage`.

## Despliegue

En Vercel, establece `artifacts/mrp-app` como Root Directory, añade las
variables indicadas, agrega la URL de producción a Supabase Auth Redirect URLs y
despliega. No se debe declarar la aplicación conectada hasta aplicar ambas
migraciones y probar autenticación/RLS contra el proyecto real.
