import { randomBytes } from "crypto";
import { getAvailabilityForBusiness } from "@/lib/availability/server";
import { formatAppointmentDate, getStatusUpdateMessage, isValidBrazilianWhatsapp, normalizeWhatsapp } from "@/lib/appointments/format";
import type {
  AttendanceLocationRecord,
  AppointmentRecord,
  AppointmentStatus,
  BookingSettingsRecord,
  CustomerAttendanceControlRecord,
  InternalNotificationRecord,
  ProfessionalRecord,
  ProfessionalServiceRecord,
  ServiceRecord,
} from "@/lib/business/types";
import {
  notifyAppointmentCancelledByCustomer,
  notifyAppointmentCreatedForBusiness,
  notifyAppointmentRescheduledByCustomer,
  notifyAppointmentStatusChangedForCustomer,
} from "@/lib/email/appointments";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const noShowBlockThreshold = 3;
const blockedContactMessage =
  "Identificamos que este contato possui agendamentos anteriores sem comparecimento. Para realizar um novo agendamento, entre em contato diretamente com o profissional.";
const activeAppointmentMessage =
  "Este contato já possui um agendamento futuro ativo. Cancele, remarque ou conclua o agendamento atual antes de criar outro.";

type AttendanceLocationOption = Omit<AttendanceLocationRecord, "id"> & { id: string | null };

export type PublicBookingData = {
  business: {
    id: string;
    name: string;
    slug: string;
    segment: string | null;
    whatsapp: string | null;
    address: string | null;
    postal_code: string | null;
    street: string | null;
    number: string | null;
    complement: string | null;
    neighborhood: string | null;
    city: string | null;
    state: string | null;
    logo_url: string | null;
    theme_key: string;
    booking_confirmation_mode: "automatic" | "manual";
  };
  services: ServiceRecord[];
  professionals: ProfessionalRecord[];
  links: ProfessionalServiceRecord[];
  settings: BookingSettingsRecord[];
  attendanceLocations: AttendanceLocationRecord[];
};

export async function getPublicBookingData(slug: string): Promise<PublicBookingData | null> {
  const supabase = createAdminClient();
  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .select("id,name,slug,segment,whatsapp,address,postal_code,street,number,complement,neighborhood,city,state,logo_url,theme_key,booking_confirmation_mode")
    .eq("slug", slug)
    .maybeSingle();

  if (businessError || !business) {
    return null;
  }

  const [servicesResult, professionalsResult, linksResult, settingsResult, attendanceLocationsResult] = await Promise.all([
    supabase
      .from("services")
      .select("id,business_id,name,short_description,base_price_cents,base_duration_minutes,is_active,sort_order,created_at,updated_at,deleted_at")
      .eq("business_id", business.id)
      .eq("is_active", true)
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("professionals")
      .select("id,business_id,name,role_title,bio,avatar_url,is_active,sort_order,created_at,updated_at,deleted_at")
      .eq("business_id", business.id)
      .eq("is_active", true)
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("professional_services")
      .select("id,business_id,professional_id,service_id,custom_price_cents,custom_duration_minutes,is_active,created_at,updated_at")
      .eq("business_id", business.id)
      .eq("is_active", true),
    supabase
      .from("professional_booking_settings")
      .select("id,business_id,professional_id,buffer_minutes,minimum_notice_minutes,booking_window_days,slot_step_minutes,preferred_weekday,priority_mode,attendance_mode,online_meeting_note,cancellation_notice_minutes,reschedule_notice_minutes,created_at,updated_at")
      .eq("business_id", business.id),
    supabase
      .from("professional_attendance_locations")
      .select("id,business_id,professional_id,name,address,notes,is_active,is_primary,sort_order,created_at,updated_at")
      .eq("business_id", business.id)
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  const activeServiceIds = new Set((servicesResult.data ?? []).map((service) => service.id));
  const activeProfessionalIds = new Set((professionalsResult.data ?? []).map((professional) => professional.id));
  const activeLinks = (linksResult.data ?? []).filter(
    (link) => activeServiceIds.has(link.service_id) && activeProfessionalIds.has(link.professional_id),
  );

  return {
    business: business as PublicBookingData["business"],
    services: (servicesResult.data ?? []) as ServiceRecord[],
    professionals: (professionalsResult.data ?? []) as ProfessionalRecord[],
    links: activeLinks as ProfessionalServiceRecord[],
    settings: (settingsResult.data ?? []).filter((setting) =>
      activeProfessionalIds.has(setting.professional_id),
    ) as BookingSettingsRecord[],
    attendanceLocations: (attendanceLocationsResult.data ?? []).filter((location) =>
      activeProfessionalIds.has(location.professional_id),
    ) as AttendanceLocationRecord[],
  };
}

export async function getPublicAvailability({
  slug,
  professionalId,
  serviceId,
  date,
  preloadedData,
}: {
  slug: string;
  professionalId: string;
  serviceId: string;
  date: string;
  preloadedData?: PublicBookingData;
}) {
  const data = preloadedData ?? await getPublicBookingData(slug);

  if (!data) {
    return { ok: false as const, message: "Estabelecimento não encontrado." };
  }

  const supabase = createAdminClient();
  return getAvailabilityForBusiness({
    businessId: data.business.id,
    professionalId,
    serviceId,
    date,
    supabase,
  });
}

export async function createPublicAppointment(input: {
  slug: string;
  serviceId: string;
  professionalId: string;
  date: string;
  startTime: string;
  customerName: string;
  customerWhatsapp: string;
  customerEmail?: string | null;
  customerNote?: string | null;
  attendanceFormat?: "in_person" | "online" | null;
  attendanceLocationId?: string | null;
}) {
  const data = await getPublicBookingData(input.slug);

  if (!data) {
    return { ok: false as const, message: "Estabelecimento não encontrado." };
  }

  if (!isValidBrazilianWhatsapp(input.customerWhatsapp)) {
    return { ok: false as const, message: "Informe um WhatsApp válido para receber informações sobre sua reserva." };
  }

  const customerWhatsapp = normalizeWhatsapp(input.customerWhatsapp);
  const contactRules = await validateCustomerCanCreateAppointment({
    businessId: data.business.id,
    professionalId: input.professionalId,
    customerWhatsapp,
  });

  if (!contactRules.ok) {
    return contactRules;
  }

  const availability = await getPublicAvailability({
    slug: input.slug,
    professionalId: input.professionalId,
    serviceId: input.serviceId,
    date: input.date,
    preloadedData: data,
  });

  if (!availability.ok) {
    return availability;
  }

  const selectedSlot = availability.slots.find((slot) => slot.start_time === input.startTime.slice(0, 5));

  if (!selectedSlot) {
    return {
      ok: false as const,
      message: availability.emptyReason ?? "Este horário acabou de ficar indisponível. Escolha outro horário.",
    };
  }

  const supabase = createAdminClient();
  const link = data.links.find(
    (item) => item.professional_id === input.professionalId && item.service_id === input.serviceId && item.is_active,
  );

  const status = data.business.booking_confirmation_mode === "automatic" ? "confirmed" : "pending";
  const cancelToken = secureToken();
  const rescheduleToken = secureToken();
  const attendanceSelection = resolveAttendanceSelection({
    business: data.business,
    settings: data.settings,
    locations: data.attendanceLocations,
    professionalId: input.professionalId,
    requestedFormat: input.attendanceFormat,
    requestedLocationId: input.attendanceLocationId,
  });

  if (!attendanceSelection.ok) {
    return attendanceSelection;
  }

  const { data: customer, error: customerError } = await supabase
    .from("customers")
    .upsert(
      {
        business_id: data.business.id,
        name: input.customerName.trim(),
        whatsapp: customerWhatsapp,
        email: input.customerEmail?.trim() || null,
      },
      { onConflict: "business_id,whatsapp" },
    )
    .select("*")
    .single();

  if (customerError || !customer) {
    return { ok: false as const, message: "Não foi possível salvar os dados do cliente." };
  }

  const { data: appointment, error: appointmentError } = await supabase
    .from("appointments")
    .insert({
      business_id: data.business.id,
      customer_id: customer.id,
      professional_id: input.professionalId,
      service_id: input.serviceId,
      professional_service_id: link?.id ?? null,
      customer_name: input.customerName.trim(),
      customer_whatsapp: customerWhatsapp,
      customer_email: input.customerEmail?.trim() || null,
      customer_note: input.customerNote?.trim() || null,
      appointment_date: input.date,
      start_time: selectedSlot.start_time,
      end_time: selectedSlot.end_time,
      status,
      source: "public",
      ...attendanceSelection.appointmentFields,
      cancel_token: cancelToken,
      reschedule_token: rescheduleToken,
    })
    .select("*")
    .single();

  if (appointmentError || !appointment) {
    return { ok: false as const, message: getAppointmentWriteMessage(appointmentError, "public") };
  }

  await createNotification({
    businessId: data.business.id,
    appointmentId: appointment.id,
    type: "appointment_created",
    title: status === "pending" ? "Reserva aguardando confirmação" : "Nova reserva criada",
    message: `${input.customerName.trim()} solicitou ${formatAppointmentDate(input.date, selectedSlot.start_time, selectedSlot.end_time)}.`,
    supabase,
  });

  await notifyAppointmentCreatedForBusiness(appointment as AppointmentRecord);

  return {
    ok: true as const,
    appointment: appointment as AppointmentRecord,
    business: data.business,
  };
}

export async function cancelAppointmentByToken({
  slug,
  token,
}: {
  slug: string;
  token: string;
}) {
  const supabase = createAdminClient();
  const { data: appointment } = await supabase
    .from("appointments")
    .select("*, businesses!inner(slug,name)")
    .eq("cancel_token", token)
    .eq("businesses.slug", slug)
    .maybeSingle();

  if (!appointment) {
    return { ok: false as const, message: "Link de cancelamento inválido." };
  }

  if (appointment.status === "cancelled") {
    return { ok: true as const, appointment: appointment as AppointmentRecord, alreadyCancelled: true };
  }

  const canChange = await canChangeAppointment(appointment as AppointmentRecord, "cancel");

  if (!canChange.ok) {
    return canChange;
  }

  const { data: updated, error } = await supabase
    .from("appointments")
    .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
    .eq("id", appointment.id)
    .select("*")
    .single();

  if (error || !updated) {
    return { ok: false as const, message: "Não foi possível cancelar a reserva." };
  }

  await createNotification({
    businessId: updated.business_id,
    appointmentId: updated.id,
    type: "appointment_cancelled",
    title: "Reserva cancelada pelo cliente",
    message: `${updated.customer_name} cancelou ${formatAppointmentDate(updated.appointment_date, updated.start_time, updated.end_time)}.`,
    supabase,
  });

  await notifyAppointmentCancelledByCustomer(updated as AppointmentRecord);

  return { ok: true as const, appointment: updated as AppointmentRecord };
}

export async function rescheduleAppointmentByToken(input: {
  slug: string;
  token: string;
  date: string;
  startTime: string;
}) {
  const supabase = createAdminClient();
  const { data: appointment } = await supabase
    .from("appointments")
    .select("*, businesses!inner(slug,name)")
    .eq("reschedule_token", input.token)
    .eq("businesses.slug", input.slug)
    .maybeSingle();

  if (!appointment) {
    return { ok: false as const, message: "Link de remarcação inválido." };
  }

  const typedAppointment = appointment as AppointmentRecord;
  const previousAppointment = {
    appointment_date: typedAppointment.appointment_date,
    start_time: typedAppointment.start_time,
    end_time: typedAppointment.end_time,
  };
  const canChange = await canChangeAppointment(typedAppointment, "reschedule");

  if (!canChange.ok) {
    return canChange;
  }

  const availability = await getPublicAvailability({
    slug: input.slug,
    professionalId: typedAppointment.professional_id,
    serviceId: typedAppointment.service_id,
    date: input.date,
  });

  if (!availability.ok) {
    return availability;
  }

  const selectedSlot = availability.slots.find((slot) => slot.start_time === input.startTime.slice(0, 5));

  if (!selectedSlot) {
    return {
      ok: false as const,
      message: availability.emptyReason ?? "Este horário não está disponível para remarcação. Escolha outro horário.",
    };
  }

  const { data: updated, error } = await supabase
    .from("appointments")
    .update({
      appointment_date: input.date,
      start_time: selectedSlot.start_time,
      end_time: selectedSlot.end_time,
      status: typedAppointment.status === "cancelled" ? "confirmed" : typedAppointment.status,
      reschedule_token: secureToken(),
      cancel_token: secureToken(),
      cancelled_at: null,
    })
    .eq("id", typedAppointment.id)
    .select("*")
    .single();

  if (error || !updated) {
    return { ok: false as const, message: getAppointmentWriteMessage(error, "public", "reschedule") };
  }

  await createNotification({
    businessId: updated.business_id,
    appointmentId: updated.id,
    type: "appointment_rescheduled",
    title: "Reserva remarcada",
    message: `${updated.customer_name} remarcou para ${formatAppointmentDate(updated.appointment_date, updated.start_time, updated.end_time)}.`,
    supabase,
  });

  await notifyAppointmentRescheduledByCustomer(updated as AppointmentRecord, previousAppointment);

  return { ok: true as const, appointment: updated as AppointmentRecord };
}

export async function getAppointmentByToken(slug: string, token: string, type: "cancel" | "reschedule") {
  const supabase = createAdminClient();
  const tokenColumn = type === "cancel" ? "cancel_token" : "reschedule_token";
  const { data } = await supabase
    .from("appointments")
    .select("*, businesses!inner(slug,name), services(name), professionals(name)")
    .eq(tokenColumn, token)
    .eq("businesses.slug", slug)
    .maybeSingle();

  return data as (AppointmentRecord & {
    businesses?: { name: string; slug: string };
    services?: { name: string };
    professionals?: { name: string };
  }) | null;
}

export async function createInternalAppointment(input: {
  businessId: string;
  serviceId: string;
  professionalId: string;
  date: string;
  startTime: string;
  customerName: string;
  customerWhatsapp: string;
  customerEmail?: string | null;
  attendanceFormat?: "in_person" | "online" | null;
  attendanceLocationId?: string | null;
}) {
  const supabase = await createClient();

  if (!isValidBrazilianWhatsapp(input.customerWhatsapp)) {
    return { ok: false as const, message: "Informe um WhatsApp válido." };
  }

  const customerWhatsapp = normalizeWhatsapp(input.customerWhatsapp);
  const contactRules = await validateCustomerCanCreateAppointment({
    businessId: input.businessId,
    professionalId: input.professionalId,
    customerWhatsapp,
  });

  if (!contactRules.ok) {
    return contactRules;
  }

  const availability = await getAvailabilityForBusiness({
    businessId: input.businessId,
    professionalId: input.professionalId,
    serviceId: input.serviceId,
    date: input.date,
  });

  if (!availability.ok) {
    return availability;
  }

  const selectedSlot = availability.slots.find((slot) => slot.start_time === input.startTime.slice(0, 5));

  if (!selectedSlot) {
    return {
      ok: false as const,
      message: availability.emptyReason ?? "Este horário não está disponível. Recalcule os horários e tente novamente.",
    };
  }

  const { data: customer, error: customerError } = await supabase
    .from("customers")
    .upsert(
      {
        business_id: input.businessId,
        name: input.customerName.trim(),
        whatsapp: customerWhatsapp,
        email: input.customerEmail?.trim() || null,
      },
      { onConflict: "business_id,whatsapp" },
    )
    .select("*")
    .single();

  if (customerError || !customer) {
    return { ok: false as const, message: "Não foi possível salvar cliente." };
  }

  const attendanceSelection = await resolveInternalAttendanceSelection({
    businessId: input.businessId,
    professionalId: input.professionalId,
    requestedFormat: input.attendanceFormat,
    requestedLocationId: input.attendanceLocationId,
  });

  if (!attendanceSelection.ok) {
    return attendanceSelection;
  }

  const { data: appointment, error } = await supabase
    .from("appointments")
    .insert({
      business_id: input.businessId,
      customer_id: customer.id,
      professional_id: input.professionalId,
      service_id: input.serviceId,
      customer_name: input.customerName.trim(),
      customer_whatsapp: customerWhatsapp,
      customer_email: input.customerEmail?.trim() || null,
      appointment_date: input.date,
      start_time: selectedSlot.start_time,
      end_time: selectedSlot.end_time,
      status: "confirmed",
      source: "internal",
      ...attendanceSelection.appointmentFields,
      cancel_token: secureToken(),
      reschedule_token: secureToken(),
    })
    .select("*")
    .single();

  if (error || !appointment) {
    return { ok: false as const, message: getAppointmentWriteMessage(error, "internal") };
  }

  return { ok: true as const, appointment: appointment as AppointmentRecord };
}

export async function updateAppointmentStatus({
  businessId,
  appointmentId,
  status,
}: {
  businessId: string;
  appointmentId: string;
  status: AppointmentStatus;
}) {
  const supabase = await createClient();
  const { data: currentAppointment, error: currentError } = await supabase
    .from("appointments")
    .select("*")
    .eq("id", appointmentId)
    .eq("business_id", businessId)
    .single();

  if (currentError || !currentAppointment) {
    return { ok: false as const, message: "Agendamento não encontrado." };
  }

  const { data, error } = await supabase
    .from("appointments")
    .update({ status, cancelled_at: status === "cancelled" ? new Date().toISOString() : null })
    .eq("id", appointmentId)
    .eq("business_id", businessId)
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false as const, message: "Não foi possível atualizar status." };
  }

  await supabase.from("internal_notifications").insert({
    business_id: businessId,
    appointment_id: appointmentId,
    type: "appointment_status_changed",
    title: "Status de agendamento atualizado",
    message: getStatusUpdateMessage(data.customer_name, status),
  });

  await notifyAppointmentStatusChangedForCustomer(data as AppointmentRecord, status);

  const attendanceControl =
    status === "no_show" && (currentAppointment as AppointmentRecord).status !== "no_show"
      ? await registerNoShowForAppointment(data as AppointmentRecord)
      : null;

  return { ok: true as const, appointment: data as AppointmentRecord, attendanceControl };
}

async function resolveInternalAttendanceSelection({
  businessId,
  professionalId,
  requestedFormat,
  requestedLocationId,
}: {
  businessId: string;
  professionalId: string;
  requestedFormat?: "in_person" | "online" | null;
  requestedLocationId?: string | null;
}) {
  const supabase = createAdminClient();
  const [businessResult, settingsResult, locationsResult] = await Promise.all([
    supabase
      .from("businesses")
      .select("id,name,slug,segment,whatsapp,address,postal_code,street,number,complement,neighborhood,city,state,logo_url,theme_key,booking_confirmation_mode")
      .eq("id", businessId)
      .maybeSingle(),
    supabase
      .from("professional_booking_settings")
      .select("id,business_id,professional_id,buffer_minutes,minimum_notice_minutes,booking_window_days,slot_step_minutes,preferred_weekday,priority_mode,attendance_mode,online_meeting_note,cancellation_notice_minutes,reschedule_notice_minutes,created_at,updated_at")
      .eq("business_id", businessId)
      .eq("professional_id", professionalId)
      .maybeSingle(),
    supabase
      .from("professional_attendance_locations")
      .select("id,business_id,professional_id,name,address,notes,is_active,is_primary,sort_order,created_at,updated_at")
      .eq("business_id", businessId)
      .eq("professional_id", professionalId)
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  if (!businessResult.data) {
    return { ok: false as const, message: "Estabelecimento nÃ£o encontrado." };
  }

  return resolveAttendanceSelection({
    business: businessResult.data as PublicBookingData["business"],
    settings: settingsResult.data ? [settingsResult.data as BookingSettingsRecord] : [],
    locations: (locationsResult.data ?? []) as AttendanceLocationRecord[],
    professionalId,
    requestedFormat,
    requestedLocationId,
  });
}

function resolveAttendanceSelection({
  business,
  settings,
  locations,
  professionalId,
  requestedFormat,
  requestedLocationId,
}: {
  business: PublicBookingData["business"];
  settings: BookingSettingsRecord[];
  locations: AttendanceLocationRecord[];
  professionalId: string;
  requestedFormat?: "in_person" | "online" | null;
  requestedLocationId?: string | null;
}) {
  const setting = settings.find((item) => item.professional_id === professionalId);
  const attendanceMode = setting?.attendance_mode ?? "in_person";
  const professionalLocations = locations
    .filter((location) => location.professional_id === professionalId && location.is_active)
    .sort((a, b) => {
      if (a.is_primary !== b.is_primary) {
        return a.is_primary ? -1 : 1;
      }

      return a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at);
    });
  const inPersonOptions: AttendanceLocationOption[] =
    professionalLocations.length > 0 ? professionalLocations : [getFallbackLocation(business, professionalId)];
  const allowsInPerson = attendanceMode === "in_person" || attendanceMode === "hybrid";
  const allowsOnline = attendanceMode === "online" || attendanceMode === "hybrid";
  const optionsCount = (allowsInPerson ? inPersonOptions.length : 0) + (allowsOnline ? 1 : 0);

  if (!allowsInPerson && !allowsOnline) {
    return { ok: false as const, message: "Configure um formato de atendimento para este profissional." };
  }

  if (!requestedFormat && optionsCount > 1) {
    return { ok: false as const, message: "Escolha onde serÃ¡ o atendimento." };
  }

  const selectedFormat = requestedFormat ?? (allowsInPerson ? "in_person" : "online");

  if (selectedFormat === "online") {
    if (!allowsOnline) {
      return { ok: false as const, message: "Atendimento online nÃ£o estÃ¡ disponÃ­vel para este profissional." };
    }

    return {
      ok: true as const,
      appointmentFields: {
        attendance_format: "online" as const,
        attendance_location_id: null,
        attendance_location_name: null,
        attendance_location_address: null,
        attendance_online_note: normalizeOptionalText(setting?.online_meeting_note),
      },
    };
  }

  if (!allowsInPerson) {
    return { ok: false as const, message: "Atendimento presencial nÃ£o estÃ¡ disponÃ­vel para este profissional." };
  }

  const selectedLocation = requestedLocationId
    ? inPersonOptions.find((location) => location.id === requestedLocationId)
    : inPersonOptions.length === 1
      ? inPersonOptions[0]
      : null;

  if (!selectedLocation) {
    return { ok: false as const, message: "Escolha o local do atendimento presencial." };
  }

  return {
    ok: true as const,
    appointmentFields: {
      attendance_format: "in_person" as const,
      attendance_location_id: selectedLocation.id,
      attendance_location_name: selectedLocation.name,
      attendance_location_address: normalizeOptionalText(selectedLocation.address),
      attendance_online_note: null,
    },
  };
}

function getFallbackLocation(business: PublicBookingData["business"], professionalId: string): AttendanceLocationOption {
  return {
    id: null,
    business_id: business.id,
    professional_id: professionalId,
    name: business.address ? "EndereÃ§o do estabelecimento" : "Atendimento presencial",
    address: business.address,
    notes: null,
    is_active: true,
    is_primary: true,
    sort_order: 0,
    created_at: "",
    updated_at: "",
  };
}

function normalizeOptionalText(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

async function validateCustomerCanCreateAppointment({
  businessId,
  professionalId,
  customerWhatsapp,
}: {
  businessId: string;
  professionalId: string;
  customerWhatsapp: string;
}) {
  const supabase = createAdminClient();
  const { data: control } = await supabase
    .from("customer_attendance_controls")
    .select("id,no_show_count,blocked_at")
    .eq("business_id", businessId)
    .eq("professional_id", professionalId)
    .eq("customer_whatsapp", customerWhatsapp)
    .maybeSingle();

  if (control?.blocked_at) {
    return { ok: false as const, message: blockedContactMessage, reason: "blocked_contact" as const };
  }

  const activeAppointment = await getFutureActiveAppointmentForContact({
    businessId,
    customerWhatsapp,
  });

  if (activeAppointment) {
    return { ok: false as const, message: activeAppointmentMessage, reason: "active_appointment" as const };
  }

  return { ok: true as const };
}

async function getFutureActiveAppointmentForContact({
  businessId,
  customerWhatsapp,
}: {
  businessId: string;
  customerWhatsapp: string;
}) {
  const supabase = createAdminClient();
  const now = getCurrentSaoPauloDateTime();
  const { data } = await supabase
    .from("appointments")
    .select("id,appointment_date,start_time,status")
    .eq("business_id", businessId)
    .eq("customer_whatsapp", customerWhatsapp)
    .in("status", ["pending", "confirmed"])
    .gte("appointment_date", now.date)
    .order("appointment_date", { ascending: true })
    .order("start_time", { ascending: true })
    .limit(10);

  return (data ?? []).find((appointment) => {
    if (appointment.appointment_date > now.date) {
      return true;
    }

    return appointment.appointment_date === now.date && appointment.start_time.slice(0, 5) > now.time;
  }) ?? null;
}

async function registerNoShowForAppointment(appointment: AppointmentRecord) {
  const supabase = createAdminClient();
  const now = new Date().toISOString();
  const customerWhatsapp = normalizeWhatsapp(appointment.customer_whatsapp);
  const { data: control, error: controlError } = await supabase
    .from("customer_attendance_controls")
    .upsert(
      {
        business_id: appointment.business_id,
        professional_id: appointment.professional_id,
        customer_name: appointment.customer_name,
        customer_whatsapp: customerWhatsapp,
      },
      { onConflict: "business_id,professional_id,customer_whatsapp" },
    )
    .select("id,business_id,professional_id,customer_name,customer_whatsapp,no_show_count,last_no_show_at,blocked_at,blocked_by_appointment_id,unblocked_at,created_at,updated_at")
    .single();

  if (controlError || !control) {
    return null;
  }

  const typedControl = control as CustomerAttendanceControlRecord;
  const { error: eventError } = await supabase.from("customer_no_show_events").insert({
    attendance_control_id: typedControl.id,
    business_id: appointment.business_id,
    professional_id: appointment.professional_id,
    appointment_id: appointment.id,
    customer_name: appointment.customer_name,
    customer_whatsapp: customerWhatsapp,
    no_show_at: now,
  });

  if (eventError) {
    return typedControl;
  }

  const nextCount = typedControl.no_show_count + 1;
  const shouldBlock = nextCount >= noShowBlockThreshold;
  const { data: updated } = await supabase
    .from("customer_attendance_controls")
    .update({
      customer_name: appointment.customer_name,
      no_show_count: nextCount,
      last_no_show_at: now,
      blocked_at: shouldBlock ? typedControl.blocked_at ?? now : typedControl.blocked_at,
      blocked_by_appointment_id: shouldBlock ? appointment.id : typedControl.blocked_by_appointment_id,
      unblocked_at: shouldBlock ? null : typedControl.unblocked_at,
    })
    .eq("id", typedControl.id)
    .select("id,business_id,professional_id,customer_name,customer_whatsapp,no_show_count,last_no_show_at,blocked_at,blocked_by_appointment_id,unblocked_at,created_at,updated_at")
    .single();

  return (updated as CustomerAttendanceControlRecord | null) ?? typedControl;
}

function getCurrentSaoPauloDateTime() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";

  return {
    date: `${value("year")}-${value("month")}-${value("day")}`,
    time: `${value("hour")}:${value("minute")}`,
  };
}

async function canChangeAppointment(appointment: AppointmentRecord, mode: "cancel" | "reschedule") {
  if (appointment.status === "completed" || appointment.status === "no_show") {
    return { ok: false as const, message: "Esta reserva já foi finalizada." };
  }

  const supabase = createAdminClient();
  const { data: settings } = await supabase
    .from("professional_booking_settings")
    .select("cancellation_notice_minutes,reschedule_notice_minutes")
    .eq("business_id", appointment.business_id)
    .eq("professional_id", appointment.professional_id)
    .maybeSingle();
  const notice =
    mode === "cancel"
      ? settings?.cancellation_notice_minutes ?? 1440
      : settings?.reschedule_notice_minutes ?? 1440;
  const appointmentStart = new Date(`${appointment.appointment_date}T${appointment.start_time}`);
  const minimumChangeTime = new Date(Date.now() + notice * 60_000);

  if (appointmentStart <= minimumChangeTime) {
    return { ok: false as const, message: "Prazo mínimo para alterar esta reserva foi encerrado." };
  }

  return { ok: true as const };
}

async function createNotification({
  businessId,
  appointmentId,
  type,
  title,
  message,
  supabase,
}: {
  businessId: string;
  appointmentId: string;
  type: InternalNotificationRecord["type"];
  title: string;
  message: string;
  supabase: ReturnType<typeof createAdminClient>;
}) {
  await supabase.from("internal_notifications").insert({
    business_id: businessId,
    appointment_id: appointmentId,
    type,
    title,
    message,
  });
}

function secureToken() {
  return randomBytes(32).toString("hex");
}

function getAppointmentWriteMessage(
  error: { code?: string; message?: string; details?: string } | null,
  audience: "public" | "internal",
  action: "create" | "reschedule" = "create",
) {
  const raw = `${error?.code ?? ""} ${error?.message ?? ""} ${error?.details ?? ""}`.toLowerCase();
  const isConflict =
    error?.code === "23P01" ||
    raw.includes("appointments_no_overlapping_active") ||
    raw.includes("agendamento conflita") ||
    raw.includes("conflict") ||
    raw.includes("overlap");

  if (isConflict) {
    if (audience === "public") {
      return action === "reschedule"
        ? "Este horário acabou de ficar indisponível. Escolha outro horário para remarcar."
        : "Este horário acabou de ser reservado por outra pessoa. Escolha outro horário.";
    }

    return "Este horário conflita com outro agendamento do profissional. Recalcule os horários e tente novamente.";
  }

  if (audience === "public") {
    return action === "reschedule"
      ? "Não foi possível remarcar agora. Confira o horário escolhido e tente novamente."
      : "Não foi possível criar a reserva agora. Confira os dados e tente novamente.";
  }

  return "Não foi possível criar o agendamento. Confira cliente, serviço, profissional e horário.";
}
