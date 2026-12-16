import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv, isSupabaseConfigured } from "./config";

function copyCookies(source: NextResponse, destination: NextResponse) {
  for (const cookie of source.cookies.getAll()) {
    destination.cookies.set(cookie);
  }
  return destination;
}

export async function updateSession(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isPublicRoute =
    pathname === "/login" ||
    pathname === "/reset-password" ||
    pathname.startsWith("/auth/callback");
  const isApiRoute =
    pathname.startsWith("/api/") || pathname.startsWith("/mrp-api/");

  if (!isSupabaseConfigured()) {
    if (isPublicRoute) return NextResponse.next({ request });
    if (isApiRoute) {
      return NextResponse.json(
        { error: "Supabase no está configurado." },
        { status: 503 }
      );
    }

    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "?error=configuration";
    return NextResponse.redirect(loginUrl);
  }

  let supabaseResponse = NextResponse.next({ request });
  const { url, anonKey } = getSupabaseEnv();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: Array<{
          name: string;
          value: string;
          options?: CookieOptions;
        }>
      ) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let activeProfile = false;
  if (user) {
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("active")
      .eq("id", user.id)
      .maybeSingle();

    activeProfile = !error && profile?.active === true;
  }

  if (isPublicRoute) {
    if (pathname === "/login" && activeProfile) {
      const dashboardUrl = request.nextUrl.clone();
      dashboardUrl.pathname = "/";
      dashboardUrl.search = "";
      return copyCookies(
        supabaseResponse,
        NextResponse.redirect(dashboardUrl)
      );
    }
    return supabaseResponse;
  }

  if (!user || !activeProfile) {
    if (isApiRoute) {
      return copyCookies(
        supabaseResponse,
        NextResponse.json(
          { error: "Se requiere una sesión activa." },
          { status: user ? 403 : 401 }
        )
      );
    }

    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = `?next=${encodeURIComponent(`${pathname}${search}`)}`;
    if (user) loginUrl.search += "&error=profile";
    return copyCookies(
      supabaseResponse,
      NextResponse.redirect(loginUrl)
    );
  }

  return supabaseResponse;
}
