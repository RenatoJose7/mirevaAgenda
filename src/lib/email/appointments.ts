import "server-only";
import { appointmentStatusLabels, formatAppointmentDate } from "@/lib/appointments/format";
import type { AppointmentRecord, AppointmentStatus } from "@/lib/business/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmailBestEffort } from "@/lib/email/resend";

type AppointmentEmailContext = {
  business: {
    name: string;
    slug: string;
    whatsapp: string | null;
  } | null;
  ownerEmail: string | null;
  serviceName: string | null;
  professionalName: string | null;
};

export async function notifyAppointmentCreatedForBusiness(appointment: AppointmentRecord) {
  const context = await getAppointmentEmailContext(appointment);

  await sendEmailBestEffort({
    to: context.ownerEmail,
    subject: `Novo agendamento - ${context.business?.name ?? "Mireva Agenda"}`,
    html: renderEmail({
      title: "Novo agendamento recebido",
      intro: `${appointment.customer_name} fez um agendamento em ${context.business?.name ?? "seu estabelecimento"}.`,
      details: buildAppointmentDetails(appointment, context),
      action: getDashboardAction(),
    }),
    text: [
      "Novo agendamento recebido",
      `${appointment.customer_name} fez um agendamento.`,
      buildTextDetails(appointment, context),
    ].join("\n\n"),
    replyTo: appointment.customer_email,
    idempotencyKey: `appointment-created-business-${appointment.id}`,
  });
}

export async function notifyAppointmentCancelledByCustomer(appointment: AppointmentRecord) {
  const context = await getAppointmentEmailContext(appointment);

  await sendEmailBestEffort({
    to: context.ownerEmail,
    subject: `Agendamento cancelado - ${appointment.customer_name}`,
    html: renderEmail({
      title: "Agendamento cancelado pelo cliente",
      intro: `${appointment.customer_name} cancelou o agendamento.`,
      details: buildAppointmentDetails(appointment, context),
      action: getDashboardAction(),
    }),
    text: [
      "Agendamento cancelado pelo cliente",
      `${appointment.customer_name} cancelou o agendamento.`,
      buildTextDetails(appointment, context),
    ].join("\n\n"),
    replyTo: appointment.customer_email,
    idempotencyKey: `appointment-cancelled-business-${appointment.id}-${appointment.updated_at}`,
  });
}

export async function notifyAppointmentRescheduledByCustomer(
  appointment: AppointmentRecord,
  previousAppointment: Pick<AppointmentRecord, "appointment_date" | "start_time" | "end_time">,
) {
  const context = await getAppointmentEmailContext(appointment);
  const previousDate = formatAppointmentDate(
    previousAppointment.appointment_date,
    previousAppointment.start_time,
    previousAppointment.end_time,
  );

  await sendEmailBestEffort({
    to: context.ownerEmail,
    subject: `Agendamento remarcado - ${appointment.customer_name}`,
    html: renderEmail({
      title: "Agendamento remarcado pelo cliente",
      intro: `${appointment.customer_name} remarcou o agendamento que estava em ${previousDate}.`,
      details: buildAppointmentDetails(appointment, context),
      action: getDashboardAction(),
    }),
    text: [
      "Agendamento remarcado pelo cliente",
      `${appointment.customer_name} remarcou o agendamento que estava em ${previousDate}.`,
      buildTextDetails(appointment, context),
    ].join("\n\n"),
    replyTo: appointment.customer_email,
    idempotencyKey: `appointment-rescheduled-business-${appointment.id}-${appointment.updated_at}`,
  });

  await sendEmailBestEffort({
    to: appointment.customer_email,
    subject: `Seu agendamento foi remarcado - ${context.business?.name ?? "Mireva Agenda"}`,
    html: renderEmail({
      title: "Seu agendamento foi remarcado",
      intro: `A remarcacao em ${context.business?.name ?? "nosso estabelecimento"} foi confirmada.`,
      details: buildAppointmentDetails(appointment, context),
      action: getManageAction(appointment, context.business?.slug),
    }),
    text: [
      "Seu agendamento foi remarcado",
      `A remarcacao em ${context.business?.name ?? "nosso estabelecimento"} foi confirmada.`,
      buildTextDetails(appointment, context),
    ].join("\n\n"),
    idempotencyKey: `appointment-rescheduled-customer-${appointment.id}-${appointment.updated_at}`,
  });
}

export async function notifyAppointmentStatusChangedForCustomer(appointment: AppointmentRecord, status: AppointmentStatus) {
  if (!appointment.customer_email || (status !== "confirmed" && status !== "cancelled")) {
    return;
  }

  const context = await getAppointmentEmailContext(appointment);
  const isCancelled = status === "cancelled";

  await sendEmailBestEffort({
    to: appointment.customer_email,
    subject: isCancelled
      ? `Seu agendamento foi cancelado - ${context.business?.name ?? "Mireva Agenda"}`
      : `Seu agendamento foi confirmado - ${context.business?.name ?? "Mireva Agenda"}`,
    html: renderEmail({
      title: isCancelled ? "Seu agendamento foi cancelado" : "Seu agendamento foi confirmado",
      intro: isCancelled
        ? `${context.business?.name ?? "O estabelecimento"} cancelou este agendamento.`
        : `${context.business?.name ?? "O estabelecimento"} confirmou este agendamento.`,
      details: buildAppointmentDetails(appointment, context),
      action: isCancelled ? undefined : getManageAction(appointment, context.business?.slug),
    }),
    text: [
      isCancelled ? "Seu agendamento foi cancelado" : "Seu agendamento foi confirmado",
      `${context.business?.name ?? "O estabelecimento"} atualizou o status para ${appointmentStatusLabels[status]}.`,
      buildTextDetails(appointment, context),
    ].join("\n\n"),
    idempotencyKey: `appointment-status-customer-${appointment.id}-${status}-${appointment.updated_at}`,
  });
}

async function getAppointmentEmailContext(appointment: AppointmentRecord): Promise<AppointmentEmailContext> {
  const supabase = createAdminClient();

  const [businessResult, serviceResult, professionalResult, ownerResult] = await Promise.all([
    supabase
      .from("businesses")
      .select("name,slug,whatsapp")
      .eq("id", appointment.business_id)
      .maybeSingle(),
    supabase.from("services").select("name").eq("id", appointment.service_id).maybeSingle(),
    supabase.from("professionals").select("name").eq("id", appointment.professional_id).maybeSingle(),
    supabase
      .from("business_members")
      .select("user_id")
      .eq("business_id", appointment.business_id)
      .eq("role", "owner")
      .limit(1)
      .maybeSingle(),
  ]);

  let ownerEmail: string | null = null;

  if (ownerResult.data?.user_id) {
    const { data } = await supabase.auth.admin.getUserById(ownerResult.data.user_id);
    ownerEmail = data.user?.email ?? null;
  }

  return {
    business: (businessResult.data as AppointmentEmailContext["business"]) ?? null,
    ownerEmail,
    serviceName: serviceResult.data?.name ?? null,
    professionalName: professionalResult.data?.name ?? null,
  };
}

function buildAppointmentDetails(appointment: AppointmentRecord, context: AppointmentEmailContext) {
  const rows = [
    ["Cliente", appointment.customer_name],
    ["Data e horario", formatAppointmentDate(appointment.appointment_date, appointment.start_time, appointment.end_time)],
    ["Servico", context.serviceName ?? "Servico agendado"],
    ["Profissional", context.professionalName ?? "Profissional"],
    ["Atendimento", formatAppointmentAttendance(appointment)],
    ["Status", appointmentStatusLabels[appointment.status]],
    ["WhatsApp", appointment.customer_whatsapp],
    ["E-mail", appointment.customer_email ?? "Nao informado"],
  ];

  return `
    <table style="width:100%;border-collapse:collapse;margin-top:18px">
      ${rows
        .map(
          ([label, value]) => `
            <tr>
              <td style="padding:10px 0;color:#64748b;font-size:14px;border-bottom:1px solid #e2e8f0">${escapeHtml(label)}</td>
              <td style="padding:10px 0;color:#0f172a;font-size:14px;font-weight:600;text-align:right;border-bottom:1px solid #e2e8f0">${escapeHtml(value)}</td>
            </tr>
          `,
        )
        .join("")}
    </table>
  `;
}

function buildTextDetails(appointment: AppointmentRecord, context: AppointmentEmailContext) {
  return [
    `Cliente: ${appointment.customer_name}`,
    `Data e horario: ${formatAppointmentDate(appointment.appointment_date, appointment.start_time, appointment.end_time)}`,
    `Servico: ${context.serviceName ?? "Servico agendado"}`,
    `Profissional: ${context.professionalName ?? "Profissional"}`,
    `Atendimento: ${formatAppointmentAttendance(appointment)}`,
    `Status: ${appointmentStatusLabels[appointment.status]}`,
    `WhatsApp: ${appointment.customer_whatsapp}`,
    `E-mail: ${appointment.customer_email ?? "Nao informado"}`,
  ].join("\n");
}

function formatAppointmentAttendance(appointment: AppointmentRecord) {
  if (appointment.attendance_format === "online") {
    return appointment.attendance_online_note ? `Online - ${appointment.attendance_online_note}` : "Online";
  }

  const location = appointment.attendance_location_name || "Presencial";
  return appointment.attendance_location_address ? `${location} - ${appointment.attendance_location_address}` : location;
}

function renderEmail({
  title,
  intro,
  details,
  action,
}: {
  title: string;
  intro: string;
  details: string;
  action?: { label: string; href: string };
}) {
  return `
    <div style="margin:0;padding:0;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a">
      <div style="max-width:560px;margin:0 auto;padding:32px 16px">
        <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;padding:28px">
          <div style="display:inline-block;background:#ff9f0a;color:#ffffff;border-radius:10px;padding:8px 10px;font-weight:700;margin-bottom:18px">M</div>
          <h1 style="font-size:24px;line-height:1.25;margin:0 0 12px">${escapeHtml(title)}</h1>
          <p style="font-size:15px;line-height:1.6;color:#475569;margin:0">${escapeHtml(intro)}</p>
          ${details}
          ${
            action
              ? `<a href="${escapeHtml(action.href)}" style="display:inline-block;margin-top:24px;background:#ff9f0a;color:#111827;text-decoration:none;border-radius:10px;padding:12px 16px;font-weight:700">${escapeHtml(action.label)}</a>`
              : ""
          }
        </div>
        <p style="font-size:12px;color:#94a3b8;text-align:center;margin-top:18px">Mireva Agenda</p>
      </div>
    </div>
  `;
}

function getDashboardAction() {
  return {
    label: "Abrir agenda",
    href: `${getAppBaseUrl()}/agenda`,
  };
}

function getManageAction(appointment: AppointmentRecord, slug: string | null | undefined) {
  if (!slug || !appointment.reschedule_token) {
    return undefined;
  }

  return {
    label: "Gerenciar agendamento",
    href: `${getAppBaseUrl()}/agendar/${slug}/remarcar/${appointment.reschedule_token}`,
  };
}

function getAppBaseUrl() {
  const explicit = process.env.APP_BASE_URL;
  const vercelProduction = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const vercelUrl = process.env.VERCEL_URL;
  const value = explicit || vercelProduction || vercelUrl || "http://localhost:3000";

  return value.startsWith("http") ? value.replace(/\/$/, "") : `https://${value.replace(/\/$/, "")}`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
