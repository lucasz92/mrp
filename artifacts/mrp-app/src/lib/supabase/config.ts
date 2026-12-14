function readPublicKey(): string | undefined {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = readPublicKey();
  if (!url || !key || url.includes("tu-proyecto.supabase.co")) return false;

  try {
    const parsedUrl = new URL(url);
    return (
      (parsedUrl.protocol === "https:" ||
        (parsedUrl.protocol === "http:" &&
          ["localhost", "127.0.0.1"].includes(parsedUrl.hostname))) &&
      parsedUrl.hostname.length > 0
    );
  } catch {
    return false;
  }
}

export function getSupabaseEnv(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = readPublicKey();
  if (!url || !anonKey) {
    throw new Error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL y/o NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY."
    );
  }
  return { url, anonKey };
}
