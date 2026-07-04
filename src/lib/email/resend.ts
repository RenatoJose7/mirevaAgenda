import "server-only";
import { Resend } from "resend";

type SendEmailInput = {
  to: string | null | undefined;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string | null;
  idempotencyKey?: string;
};

let resendClient: Resend | null = null;

function getResendClient() {
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    return null;
  }

  if (!resendClient) {
    resendClient = new Resend(apiKey);
  }

  return resendClient;
}

export function areEmailNotificationsEnabled() {
  return process.env.EMAIL_NOTIFICATIONS_ENABLED === "true";
}

export async function sendEmailBestEffort(input: SendEmailInput) {
  if (!areEmailNotificationsEnabled()) {
    return { skipped: true as const, reason: "disabled" };
  }

  if (!isValidEmail(input.to)) {
    return { skipped: true as const, reason: "missing_recipient" };
  }

  const resend = getResendClient();
  const from = process.env.EMAIL_FROM || "Mireva Agenda <onboarding@resend.dev>";

  if (!resend) {
    console.warn("[email] RESEND_API_KEY ausente. E-mail nao enviado.", { subject: input.subject });
    return { skipped: true as const, reason: "missing_api_key" };
  }

  try {
    const { error } = await resend.emails.send(
      {
        from,
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text,
        replyTo: input.replyTo || undefined,
      },
      input.idempotencyKey
        ? {
            headers: {
              "Idempotency-Key": input.idempotencyKey,
            },
          }
        : undefined,
    );

    if (error) {
      console.error("[email] Falha ao enviar e-mail.", { subject: input.subject, error });
      return { skipped: false as const, ok: false as const, error };
    }

    return { skipped: false as const, ok: true as const };
  } catch (error) {
    console.error("[email] Erro inesperado ao enviar e-mail.", { subject: input.subject, error });
    return { skipped: false as const, ok: false as const, error };
  }
}

function isValidEmail(value: string | null | undefined): value is string {
  return Boolean(value && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value));
}
