import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { canAccess, type RoleCode } from "@/lib/permissions";

// Catatan Next.js 16: file ini dinamai `proxy.ts` dan fungsinya `proxy`.
// Pada Next.js 15 gunakan `middleware.ts` seperti di bawah.

const PUBLIC_PATHS = ["/login"];

export async function middleware(request: NextRequest) {
  // Pesan jelas bila .env.local belum diisi (daripada stack trace Supabase yang membingungkan)
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return new NextResponse(
      "Konfigurasi belum lengkap.\n\nIsi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY " +
        "(serta SUPABASE_SERVICE_ROLE_KEY) di web/.env.local, lalu restart server (npm run dev).\n" +
        "Contoh: salin web/.env.example menjadi web/.env.local.",
      { status: 500, headers: { "content-type": "text/plain; charset=utf-8" } }
    );
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Redirect harus membawa cookie sesi yang baru disegarkan
  const redirectTo = (path: string, search?: Record<string, string>) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = "";
    Object.entries(search ?? {}).forEach(([k, v]) => url.searchParams.set(k, v));
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  };

  // getUser() memvalidasi token ke server Auth (jangan pakai getSession() untuk otorisasi)
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));

  if (!user) {
    if (isPublic) return response;
    return redirectTo("/login", { next: pathname });
  }

  if (pathname === "/login") return redirectTo("/dashboard");
  if (isPublic) return response;

  // Pengguna harus punya profil aktif; peran menentukan akses route
  const { data: profile } = await supabase
    .from("profiles")
    .select("role_code, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    return redirectTo("/login", { error: "nonaktif" });
  }

  if (!canAccess(pathname, profile.role_code as RoleCode)) {
    return redirectTo("/forbidden");
  }

  return response;
}

export const config = {
  matcher: [
    // Semua route kecuali aset statis
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
