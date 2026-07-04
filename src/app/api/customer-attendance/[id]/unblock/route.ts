import { NextResponse } from "next/server";
import { getCurrentBusiness, getCurrentUser } from "@/lib/auth/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();

  if (!user) {
    return NextResponse.json({ error: "Sessão obrigatória." }, { status: 401 });
  }

  const business = await getCurrentBusiness(user.id);

  if (!business) {
    return NextResponse.json({ error: "Estabelecimento obrigatório." }, { status: 403 });
  }

  const { id } = await context.params;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_attendance_controls")
    .update({
      blocked_at: null,
      blocked_by_appointment_id: null,
      unblocked_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("business_id", business.id)
    .select("id,business_id,professional_id,customer_name,customer_whatsapp,no_show_count,last_no_show_at,blocked_at,blocked_by_appointment_id,unblocked_at,created_at,updated_at")
    .single();

  if (error || !data) {
    return NextResponse.json({ error: "Não foi possível desbloquear este cliente." }, { status: 400 });
  }

  return NextResponse.json({ attendanceControl: data });
}
