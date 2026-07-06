import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentBusiness, getCurrentUser } from "@/lib/auth/server";
import type { BusinessSubscriptionRecord } from "@/lib/business/types";
import {
  AsaasApiError,
  createAsaasCheckout,
  createAsaasCustomer,
  findAsaasCustomerByCpfCnpj,
  updateAsaasCustomer,
} from "@/lib/payments/asaas";
import { getSubscriptionPlan, planIds } from "@/lib/plans";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const schema = z.object({
  planId: z.enum(planIds),
  billingCycle: z.enum(["monthly", "annual"]).optional(),
  cpfCnpj: z.string().trim().optional(),
});

const CHECKOUT_IMAGE_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=";

const subscriptionSelect =
  "id,business_id,plan_id,billing_cycle,status,max_professionals,max_services,current_period_started_at,current_period_ends_at,trial_ends_at,provider,provider_customer_id,provider_subscription_id,provider_plan_id,provider_checkout_id,provider_payment_method,provider_status,started_at,renews_at,cancel_requested_at,cancel_at_period_end,metadata,canceled_at,created_at,updated_at";

export async function POST(request: Request) {
  const user = await getCurrentUser();

  if (!user) {
    return NextResponse.json({ error: "Sessão expirada. Entre novamente para assinar." }, { status: 401 });
  }

  const business = await getCurrentBusiness(user.id);

  if (!business) {
    return NextResponse.json({ error: "Configure o estabelecimento antes de assinar um plano." }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Escolha um plano válido para continuar." }, { status: 400 });
  }

  const cpfCnpj = onlyDigits(parsed.data.cpfCnpj);

  const admin = createAdminClient();
  const { data: membership } = await admin
    .from("business_members")
    .select("role")
    .eq("business_id", business.id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (membership?.role !== "owner") {
    return NextResponse.json({ error: "Apenas o proprietário pode assinar ou alterar o plano." }, { status: 403 });
  }

  const { data: remotePlan } = await admin
    .from("subscription_plans")
    .select("id,is_active")
    .eq("id", parsed.data.planId)
    .eq("is_active", true)
    .maybeSingle();

  if (!remotePlan) {
    return NextResponse.json({ error: "Este plano não está disponível." }, { status: 404 });
  }

  const { data: currentSubscription } = await admin
    .from("business_subscriptions")
    .select(subscriptionSelect)
    .eq("business_id", business.id)
    .maybeSingle();
  const typedCurrentSubscription = (currentSubscription as BusinessSubscriptionRecord | null) ?? null;

  if (isManagedActiveSubscription(typedCurrentSubscription)) {
    return NextResponse.json(
      {
        error:
          "Sua assinatura já está ativa. Solicite a alteração do plano para evitar criar uma segunda cobrança recorrente.",
      },
      { status: 409 },
    );
  }

  if (cpfCnpj && !isValidCpfCnpj(cpfCnpj)) {
    return NextResponse.json({ error: "Informe um CPF ou CNPJ válido para continuar." }, { status: 400 });
  }

  if (!cpfCnpj && !typedCurrentSubscription?.provider_customer_id) {
    return NextResponse.json({ error: "Informe um CPF ou CNPJ válido para continuar." }, { status: 400 });
  }

  const billingCycle = parsed.data.billingCycle ?? typedCurrentSubscription?.billing_cycle ?? "monthly";
  const plan = getSubscriptionPlan(parsed.data.planId);
  const priceCents = billingCycle === "annual" ? plan.annualPriceCents : plan.priceCents;
  const nextDueDate = getNextDueDate(typedCurrentSubscription, billingCycle);
  const billingAddress = getAsaasBillingAddress({
    address: business.address,
    street: business.street,
    number: business.number,
    neighborhood: business.neighborhood,
    postalCode: business.postal_code,
  });

  if (!billingAddress.postalCode) {
    return NextResponse.json(
      { error: "Informe o CEP no endereço do estabelecimento para continuar." },
      { status: 400 },
    );
  }

  const { data: preparedSubscription, error: prepareError } = await admin
    .from("business_subscriptions")
    .upsert(
      {
        business_id: business.id,
        plan_id: parsed.data.planId,
        billing_cycle: billingCycle,
        status: "pending",
        provider: "asaas",
        provider_payment_method: "checkout",
        started_at: typedCurrentSubscription?.started_at ?? new Date().toISOString(),
        renews_at: new Date(`${nextDueDate}T23:59:59.000Z`).toISOString(),
      },
      { onConflict: "business_id" },
    )
    .select(subscriptionSelect)
    .single();

  if (prepareError || !preparedSubscription) {
    return NextResponse.json({ error: "Não foi possível preparar a assinatura." }, { status: 500 });
  }

  try {
    const origin = new URL(request.url).origin;
    const checkoutItemName = sanitizeAsaasText(`Mireva Agenda ${plan.name}`, "Mireva Agenda Plano", 30);
    const checkoutItemDescription = sanitizeAsaasText(`Plano ${plan.name} do Mireva Agenda`, "Plano Mireva Agenda", 80);
    const customerName = getAsaasCustomerName(business.name);
    const checkoutReturnToken = crypto.randomUUID();
    const asaasCustomerId = await getOrCreateAsaasCustomerId({
      existingCustomerId: typedCurrentSubscription?.provider_customer_id,
      name: customerName,
      cpfCnpj,
      email: user.email,
      phone: business.whatsapp,
      address: billingAddress,
      externalReference: business.id,
    });
    const checkout = await createAsaasCheckout({
      billingTypes: ["CREDIT_CARD"],
      chargeTypes: ["RECURRENT"],
      minutesToExpire: 1440,
      externalReference: preparedSubscription.id,
      customer: asaasCustomerId,
      callback: {
        successUrl: `${origin}/api/payments/checkout/return?pagamento=sucesso&token=${checkoutReturnToken}`,
        cancelUrl: `${origin}/api/payments/checkout/return?pagamento=cancelado&token=${checkoutReturnToken}`,
        expiredUrl: `${origin}/api/payments/checkout/return?pagamento=expirado&token=${checkoutReturnToken}`,
      },
      items: [
        {
          name: checkoutItemName,
          description: checkoutItemDescription,
          quantity: 1,
          value: centsToReais(priceCents),
          imageBase64: CHECKOUT_IMAGE_BASE64,
          externalReference: `${preparedSubscription.id}:${plan.id}`,
        },
      ],
      subscription: {
        cycle: billingCycle === "annual" ? "YEARLY" : "MONTHLY",
        nextDueDate,
      },
    });

    const checkoutUrl = checkout.link || buildFallbackCheckoutUrl(checkout.id);
    const { data: subscription, error: updateError } = await admin
      .from("business_subscriptions")
      .update({
        provider: "asaas",
        provider_customer_id: asaasCustomerId,
        provider_checkout_id: checkout.id,
        provider_payment_method: checkout.billingTypes?.join(",") || "checkout",
        provider_status: checkout.status ?? "ACTIVE",
        metadata: {
          ...(isRecord(preparedSubscription.metadata) ? preparedSubscription.metadata : {}),
          asaas_checkout: {
            id: checkout.id,
            link: checkoutUrl,
            plan_id: plan.id,
            billing_cycle: billingCycle,
            next_due_date: nextDueDate,
            requested_at: new Date().toISOString(),
            return_token: checkoutReturnToken,
          },
        },
      })
      .eq("id", preparedSubscription.id)
      .select(subscriptionSelect)
      .single();

    if (updateError || !subscription) {
      return NextResponse.json({ error: "Pagamento iniciado, mas não foi possível salvar a assinatura." }, { status: 500 });
    }

    return NextResponse.json({ checkoutUrl, subscription });
  } catch (error) {
    await restoreSubscriptionAfterCheckoutFailure(
      admin,
      preparedSubscription.id,
      typedCurrentSubscription,
    );

    if (error instanceof AsaasApiError) {
      return NextResponse.json({ error: getFriendlyPaymentError(error), code: error.code }, { status: error.status });
    }

    return NextResponse.json({ error: "Não foi possível abrir a tela de pagamento agora." }, { status: 500 });
  }
}

function getFriendlyPaymentError(error: AsaasApiError) {
  const message = error.message.toLowerCase();

  if (message.includes("phone") || message.includes("mobile") || message.includes("telefone")) {
    return "Confira o WhatsApp do estabelecimento. Use DDD e número válidos para continuar.";
  }

  if (message.includes("cpf") || message.includes("cnpj")) {
    return "Confira o CPF ou CNPJ informado para continuar.";
  }

  if (
    message.includes("postal") ||
    message.includes("cep") ||
    message.includes("address") ||
    message.includes("endereço") ||
    message.includes("endereco")
  ) {
    return "Confira o endereço do estabelecimento, principalmente CEP, rua e número.";
  }

  if (error.code === "missing_api_key") {
    return "A cobrança ainda não está disponível. Fale com o suporte para ativar os pagamentos.";
  }

  return "Não foi possível abrir a tela de pagamento agora. Confira os dados do estabelecimento e tente novamente.";
}

function isManagedActiveSubscription(subscription: BusinessSubscriptionRecord | null) {
  return (
    subscription?.status === "active" &&
    Boolean(subscription.provider === "asaas" || subscription.provider_subscription_id || subscription.provider_checkout_id)
  );
}

async function restoreSubscriptionAfterCheckoutFailure(
  admin: ReturnType<typeof createAdminClient>,
  preparedSubscriptionId: string,
  previousSubscription: BusinessSubscriptionRecord | null,
) {
  if (!previousSubscription) {
    await admin.from("business_subscriptions").delete().eq("id", preparedSubscriptionId);
    return;
  }

  await admin
    .from("business_subscriptions")
    .update({
      plan_id: previousSubscription.plan_id,
      billing_cycle: previousSubscription.billing_cycle,
      status: previousSubscription.status,
      max_professionals: previousSubscription.max_professionals,
      max_services: previousSubscription.max_services,
      current_period_started_at: previousSubscription.current_period_started_at,
      current_period_ends_at: previousSubscription.current_period_ends_at,
      trial_ends_at: previousSubscription.trial_ends_at,
      provider: previousSubscription.provider,
      provider_customer_id: previousSubscription.provider_customer_id,
      provider_subscription_id: previousSubscription.provider_subscription_id,
      provider_plan_id: previousSubscription.provider_plan_id,
      provider_checkout_id: previousSubscription.provider_checkout_id,
      provider_payment_method: previousSubscription.provider_payment_method,
      provider_status: previousSubscription.provider_status,
      started_at: previousSubscription.started_at,
      renews_at: previousSubscription.renews_at,
      cancel_requested_at: previousSubscription.cancel_requested_at,
      cancel_at_period_end: previousSubscription.cancel_at_period_end,
      metadata: previousSubscription.metadata,
      canceled_at: previousSubscription.canceled_at,
    })
    .eq("id", previousSubscription.id);
}

function getNextDueDate(subscription: BusinessSubscriptionRecord | null, billingCycle: "monthly" | "annual") {
  const trialDate = subscription?.trial_ends_at ? new Date(subscription.trial_ends_at) : null;

  if (trialDate && trialDate.getTime() > Date.now()) {
    return toDateInput(trialDate);
  }

  const date = new Date();
  date.setDate(date.getDate() + (billingCycle === "annual" ? 30 : 7));
  return toDateInput(date);
}

function toDateInput(date: Date) {
  return date.toISOString().slice(0, 10);
}

function centsToReais(cents: number) {
  return Number((cents / 100).toFixed(2));
}

function onlyDigits(value: string | null | undefined) {
  const digits = value?.replace(/\D/g, "");
  return digits || undefined;
}

function isValidCpfCnpj(value: string | undefined) {
  return value?.length === 11 || value?.length === 14;
}

async function getOrCreateAsaasCustomerId(input: {
  existingCustomerId: string | null | undefined;
  name: string;
  cpfCnpj: string | undefined;
  email: string | undefined;
  phone: string | null | undefined;
  address: AsaasBillingAddress;
  externalReference: string;
}) {
  const payload = getAsaasCustomerPayload(input);

  if (input.existingCustomerId) {
    if (!input.cpfCnpj) {
      return input.existingCustomerId;
    }

    const updatedCustomer = await updateAsaasCustomer(input.existingCustomerId, payload);
    return updatedCustomer.id;
  }

  if (!input.cpfCnpj) {
    throw new AsaasApiError("Informe um CPF ou CNPJ válido para continuar.", 400, "missing_cpf_cnpj");
  }

  const existingCustomer = await findAsaasCustomerByCpfCnpj(input.cpfCnpj);

  if (existingCustomer?.id) {
    const updatedCustomer = await updateAsaasCustomer(existingCustomer.id, payload);
    return updatedCustomer.id;
  }

  const customer = await createAsaasCustomer(payload);

  return customer.id;
}

type AsaasBillingAddress = {
  address: string;
  addressNumber: string;
  province: string;
  postalCode?: string;
};

function getAsaasCustomerPayload(input: {
  name: string;
  cpfCnpj: string | undefined;
  email: string | undefined;
  phone: string | null | undefined;
  address: AsaasBillingAddress;
  externalReference: string;
}) {
  const phone = onlyDigits(input.phone);

  return {
    name: input.name,
    cpfCnpj: input.cpfCnpj,
    email: input.email,
    phone,
    mobilePhone: phone,
    address: input.address.address,
    addressNumber: input.address.addressNumber,
    province: input.address.province,
    postalCode: input.address.postalCode,
    externalReference: input.externalReference,
    notificationDisabled: true,
  };
}

function getAsaasCustomerName(value: string | null | undefined) {
  const name = sanitizeAsaasText(value, "Cliente Mireva Agenda", 80);
  return name.includes(" ") ? name : `${name} Mireva`;
}

function getAsaasBillingAddress(input: {
  address: string | null | undefined;
  street: string | null | undefined;
  number: string | null | undefined;
  neighborhood: string | null | undefined;
  postalCode: string | null | undefined;
}): AsaasBillingAddress {
  const fallbackAddress = "Endereço não informado";
  const normalized = sanitizeAsaasText(input.address, fallbackAddress, 180);
  const structuredPostalCode = onlyDigits(input.postalCode);

  if (input.street || input.number || input.neighborhood || structuredPostalCode) {
    return {
      address: sanitizeAsaasText(input.street, fallbackAddress, 120),
      addressNumber: sanitizeAsaasText(input.number, "S/N", 20),
      province: sanitizeAsaasText(input.neighborhood, "Centro", 60),
      postalCode: structuredPostalCode,
    };
  }

  const postalCode = onlyDigits(normalized.match(/\b\d{5}[-\s]?\d{3}\b/)?.[0]);
  const withoutPostalCode = postalCode
    ? normalized.replace(/\b\d{5}[-\s]?\d{3}\b/, " ").replace(/\s+/g, " ").trim()
    : normalized;
  const addressNumber = withoutPostalCode.match(/\b\d{1,6}\b/)?.[0] ?? "S/N";
  const province = sanitizeAsaasText(getProvinceFromAddress(withoutPostalCode), "Centro", 60);
  const address = sanitizeAsaasText(
    withoutPostalCode
      .replace(new RegExp(`\\b${escapeRegExp(addressNumber)}\\b`), " ")
      .split("-")[0]
      .split(",")[0],
    fallbackAddress,
    120,
  );

  return {
    address,
    addressNumber,
    province,
    postalCode,
  };
}

function getProvinceFromAddress(value: string) {
  const afterDash = value.split("-").slice(1).join("-").trim();

  if (afterDash) {
    return afterDash;
  }

  const parts = value.split(",").map((part) => part.trim()).filter(Boolean);
  return parts.length > 2 ? parts[parts.length - 1] : "";
}

function sanitizeAsaasText(value: string | null | undefined, fallback: string, maxLength: number) {
  const sanitized = value
    ?.normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9\s.,:;()/-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const safeValue = sanitized && sanitized.length >= 2 ? sanitized : fallback;
  return safeValue.slice(0, maxLength).trim() || fallback.slice(0, maxLength);
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildFallbackCheckoutUrl(id: string) {
  const environment = process.env.ASAAS_ENVIRONMENT === "production" ? "production" : "sandbox";
  const baseUrl = environment === "production" ? "https://asaas.com" : "https://sandbox.asaas.com";
  return `${baseUrl}/checkoutSession/show/${id}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
