import { NextResponse } from "next/server";
import { sanitizeAuthRedirectPath } from "@/lib/auth/redirect";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createRouteClient } from "@/lib/supabase/route";

export async function GET(request: Request) {
  const { origin, searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const next = sanitizeAuthRedirectPath(searchParams.get("next"));

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(`${origin}/login?erro=supabase-env`);
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/login?erro=oauth-codigo`);
  }

  const { supabase, applyCookies } = await createRouteClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    console.error("oauth exchange failed", { reason: error.message });
    const reason = getOauthErrorReason(error.message);
    return applyCookies(NextResponse.redirect(`${origin}/login?erro=${reason}`));
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return applyCookies(NextResponse.redirect(`${origin}/login?erro=oauth-sessao`));
  }

  const business = await getBusinessForUser(user.id);

  if (!business) {
    return applyCookies(NextResponse.redirect(`${origin}/onboarding`));
  }

  return applyCookies(NextResponse.redirect(`${origin}${next}`));
}

async function getBusinessForUser(userId: string) {
  const admin = createAdminClient();
  const { data: membership, error } = await admin
    .from("business_members")
    .select("business_id")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("oauth membership lookup failed", { code: error.code, message: error.message });
  }

  return membership?.business_id ?? null;
}

function getOauthErrorReason(message: string) {
  const normalized = message.toLowerCase();

  if (normalized.includes("redirect") || normalized.includes("callback")) {
    return "oauth-redirect";
  }

  if (normalized.includes("provider") || normalized.includes("google")) {
    return "oauth-provider";
  }

  return "oauth";
}
