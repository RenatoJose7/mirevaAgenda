"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarCheck,
  CalendarX,
  CheckCircle2,
  Clock,
  Copy,
  MapPin,
  Phone,
  Plus,
  Save,
  Search,
  Settings2,
  ShieldAlert,
  TimerReset,
  Unlock,
  Video,
} from "lucide-react";
import { AuthNotice } from "@/components/auth-notice";
import { AdminShell } from "@/components/admin-shell";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type {
  AttendanceLocationRecord,
  AvailabilitySlot,
  AppointmentRecord,
  BookingSettingsRecord,
  CustomerAttendanceControlRecord,
  ProfessionalBreakRecord,
  ProfessionalRecord,
  ProfessionalServiceRecord,
  ScheduleBlockRecord,
  ServiceRecord,
  WorkingHourRecord,
} from "@/lib/business/types";
import { buildAttendanceChoices } from "@/lib/attendance-options";
import { formatWhatsappInput, normalizeWhatsapp } from "@/lib/appointments/format";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const weekdays = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
];

type WorkdayDraft = {
  id?: string;
  weekday: number;
  is_active: boolean;
  start_time: string;
  end_time: string;
};

type SettingsDraft = {
  buffer_minutes: number;
  minimum_notice_minutes: number;
  booking_window_days: number;
  slot_step_minutes: number;
  preferred_weekday: number | null;
  priority_mode: "none" | "preferred_day_first";
  attendance_mode: "in_person" | "online" | "hybrid";
  online_meeting_note: string;
  cancellation_notice_minutes: number;
  reschedule_notice_minutes: number;
};

const defaultSettings: SettingsDraft = {
  buffer_minutes: 0,
  minimum_notice_minutes: 0,
  booking_window_days: 60,
  slot_step_minutes: 15,
  preferred_weekday: null,
  priority_mode: "none",
  attendance_mode: "in_person",
  online_meeting_note: "",
  cancellation_notice_minutes: 1440,
  reschedule_notice_minutes: 1440,
};

type FriendlyTimeUnit = "minutes" | "hours";
type AgendaDisplayMode = "list" | "time-grid";
type AttendanceFilter = "all" | "in_person" | "online" | `location:${string}`;
type SettingsSection = "hours" | "rules" | "locations" | "breaks" | "preview";
type SavedSection = SettingsSection | "format" | "online" | "location" | "all";
const agendaDisplayStorageKey = "mireva-agenda-display-mode";
const agendaGridHourHeight = 72;

function todayInputValue() {
  return new Date().toISOString().slice(0, 10);
}

function getInitials(value: string) {
  const parts = value
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  if (parts.length === 0) {
    return "AG";
  }

  return parts.map((part) => part[0]?.toUpperCase()).join("");
}

function formatSavedAt(value: Date | null) {
  if (!value) {
    return "";
  }

  const now = new Date();
  const isToday = value.toDateString() === now.toDateString();
  const time = value.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  if (isToday) {
    return `hoje às ${time}`;
  }

  return value.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + ` às ${time}`;
}

function toMinutes(time: string) {
  const [hours = "0", minutes = "0"] = time.split(":");
  return Number(hours) * 60 + Number(minutes);
}

function toTime(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function trimTime(value: string | null | undefined) {
  return value ? value.slice(0, 5) : "";
}

function timeRangesOverlap(startA: number, endA: number, startB: string, endB: string) {
  return startA < toMinutes(endB) && endA > toMinutes(startB);
}

function formatCustomerPhone(value: string) {
  return formatWhatsappInput(value) || value;
}

function getWhatsappHref(value: string) {
  const digits = value.replace(/\D/g, "");

  if (!digits) {
    return null;
  }

  const normalized = digits.startsWith("55") ? digits : `55${digits}`;
  return `https://wa.me/${normalized}`;
}

function getAppointmentTone(status: AppointmentRecord["status"]) {
  const tones = {
    pending: "border-amber-200 bg-amber-50 text-amber-950 shadow-amber-100/60",
    confirmed: "border-emerald-200 bg-emerald-50 text-emerald-950 shadow-emerald-100/60",
    completed: "border-slate-200 bg-slate-100 text-slate-900 shadow-slate-100/60",
    no_show: "border-rose-200 bg-rose-50 text-rose-950 shadow-rose-100/60",
    cancelled: "border-zinc-200 bg-zinc-50 text-zinc-500 shadow-zinc-100/60",
  } satisfies Record<AppointmentRecord["status"], string>;

  return tones[status];
}

function getAttendanceControlForAppointment(
  appointment: AppointmentRecord,
  controls: CustomerAttendanceControlRecord[],
) {
  const customerWhatsapp = normalizeWhatsapp(appointment.customer_whatsapp);

  return controls.find(
    (control) =>
      control.business_id === appointment.business_id &&
      control.professional_id === appointment.professional_id &&
      control.customer_whatsapp === customerWhatsapp,
  ) ?? null;
}

function formatDateTime(value: string | null) {
  if (!value) {
    return "-";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

function getAttendanceSummary(appointment: AppointmentRecord) {
  if (appointment.attendance_format === "online") {
    return {
      icon: Video,
      label: "Online",
      detail: appointment.attendance_online_note || "Informações de acesso serão enviadas pelo profissional.",
    };
  }

  return {
    icon: MapPin,
    label: appointment.attendance_location_name || "Presencial",
    detail: appointment.attendance_location_address || "Local a confirmar.",
  };
}

function appointmentMatchesAttendanceFilter(appointment: AppointmentRecord, filter: AttendanceFilter) {
  if (filter === "all") {
    return true;
  }

  if (filter === "in_person" || filter === "online") {
    return appointment.attendance_format === filter;
  }

  return appointment.attendance_location_id === filter.replace("location:", "");
}

function getFriendlyTimeInput(totalMinutes: number) {
  if (totalMinutes >= 60 && totalMinutes % 60 === 0) {
    return { value: totalMinutes / 60, unit: "hours" as const };
  }

  return { value: totalMinutes, unit: "minutes" as const };
}

function fromFriendlyTimeInput(value: number, unit: FriendlyTimeUnit) {
  const safeValue = Number.isFinite(value) && value >= 0 ? value : 0;
  return unit === "hours" ? safeValue * 60 : safeValue;
}

function getNumberInputValue(value: number) {
  return value === 0 ? "" : String(value);
}

function parseNumberInputValue(value: string, fallback = 0) {
  if (value.trim() === "") {
    return fallback;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function FieldHelp({ children }: { children: string }) {
  return <p className="text-xs leading-5 text-muted-foreground">{children}</p>;
}

function MinutesField({
  id,
  label,
  help,
  value,
  onChange,
  min = 0,
  max,
}: {
  id: string;
  label: string;
  help: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <div className="space-y-2">
      <div>
        <Label htmlFor={id}>{label}</Label>
        <FieldHelp>{help}</FieldHelp>
      </div>
      <div className="relative">
        <Input
          id={id}
          type="number"
          min={min}
          max={max}
          className="pr-20"
          value={getNumberInputValue(value)}
          onFocus={(event) => event.target.select()}
          onChange={(event) => onChange(parseNumberInputValue(event.target.value, 0))}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-muted-foreground">
          minutos
        </span>
      </div>
    </div>
  );
}

function HumanTimeField({
  id,
  label,
  help,
  value,
  onChange,
}: {
  id: string;
  label: string;
  help: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const friendly = getFriendlyTimeInput(value);

  return (
    <div className="space-y-2">
      <div>
        <Label htmlFor={id}>{label}</Label>
        <FieldHelp>{help}</FieldHelp>
      </div>
      <div className="grid grid-cols-[1fr_7.5rem] gap-2">
        <Input
          id={id}
          type="number"
          min={0}
          value={getNumberInputValue(friendly.value)}
          onFocus={(event) => event.target.select()}
          onChange={(event) =>
            onChange(fromFriendlyTimeInput(parseNumberInputValue(event.target.value, 0), friendly.unit))
          }
        />
        <select
          className="h-9 rounded-lg border bg-white px-3 text-sm"
          value={friendly.unit}
          onChange={(event) =>
            onChange(fromFriendlyTimeInput(friendly.value, event.target.value as FriendlyTimeUnit))
          }
        >
          <option value="minutes">minutos</option>
          <option value="hours">horas</option>
        </select>
      </div>
    </div>
  );
}

function buildWorkdayDraft(professionalId: string, workingHours: WorkingHourRecord[]): WorkdayDraft[] {
  return weekdays.map((_, weekday) => {
    const record = workingHours.find((item) => item.professional_id === professionalId && item.weekday === weekday);

    return {
      id: record?.id,
      weekday,
      is_active: record?.is_active ?? (weekday >= 1 && weekday <= 5),
      start_time: trimTime(record?.start_time) || "09:00",
      end_time: trimTime(record?.end_time) || "18:00",
    };
  });
}

function buildSettingsDraft(professionalId: string, settings: BookingSettingsRecord[]): SettingsDraft {
  const record = settings.find((item) => item.professional_id === professionalId);

  if (!record) {
    return defaultSettings;
  }

  return {
    buffer_minutes: record.buffer_minutes,
    minimum_notice_minutes: record.minimum_notice_minutes,
    booking_window_days: record.booking_window_days,
    slot_step_minutes: record.slot_step_minutes,
    preferred_weekday: record.preferred_weekday,
    priority_mode: record.priority_mode ?? "none",
    attendance_mode: record.attendance_mode ?? "in_person",
    online_meeting_note: record.online_meeting_note ?? "",
    cancellation_notice_minutes: record.cancellation_notice_minutes ?? 1440,
    reschedule_notice_minutes: record.reschedule_notice_minutes ?? 1440,
  };
}

export function AgendaView({
  businessId,
  businessName,
  businessSlug,
  themeKey,
  bookingConfirmationMode,
  initialProfessionals,
  initialServices,
  initialLinks,
  initialWorkingHours,
  initialBreaks,
  initialSettings,
  initialAttendanceLocations,
  initialBlocks,
  initialAppointments,
  initialAttendanceControls,
  unreadCount,
}: {
  businessId: string;
  businessName: string;
  businessSlug: string;
  themeKey?: string | null;
  bookingConfirmationMode: "automatic" | "manual";
  initialProfessionals: ProfessionalRecord[];
  initialServices: ServiceRecord[];
  initialLinks: ProfessionalServiceRecord[];
  initialWorkingHours: WorkingHourRecord[];
  initialBreaks: ProfessionalBreakRecord[];
  initialSettings: BookingSettingsRecord[];
  initialAttendanceLocations: AttendanceLocationRecord[];
  initialBlocks: ScheduleBlockRecord[];
  initialAppointments: AppointmentRecord[];
  initialAttendanceControls: CustomerAttendanceControlRecord[];
  unreadCount: number;
}) {
  const [workingHours, setWorkingHours] = useState(initialWorkingHours);
  const [breaks, setBreaks] = useState(initialBreaks);
  const [settings, setSettings] = useState(initialSettings);
  const [attendanceLocations, setAttendanceLocations] = useState(initialAttendanceLocations);
  const [blocks, setBlocks] = useState(initialBlocks);
  const [appointments, setAppointments] = useState(initialAppointments);
  const [attendanceControls, setAttendanceControls] = useState(initialAttendanceControls);
  const [selectedProfessionalId, setSelectedProfessionalId] = useState(initialProfessionals[0]?.id ?? "");
  const [selectedServiceId, setSelectedServiceId] = useState(initialServices[0]?.id ?? "");
  const [workdayDraft, setWorkdayDraft] = useState<WorkdayDraft[]>(
    buildWorkdayDraft(initialProfessionals[0]?.id ?? "", initialWorkingHours),
  );
  const [settingsDraft, setSettingsDraft] = useState<SettingsDraft>(
    buildSettingsDraft(initialProfessionals[0]?.id ?? "", initialSettings),
  );
  const [breakDraft, setBreakDraft] = useState({ weekday: 1, start_time: "12:00", end_time: "13:00" });
  const [blockDraft, setBlockDraft] = useState({
    block_date: todayInputValue(),
    is_full_day: false,
    start_time: "14:00",
    end_time: "15:00",
    reason: "",
  });
  const [viewMode, setViewMode] = useState<"agenda" | "settings">("agenda");
  const [settingsSection, setSettingsSection] = useState<SettingsSection>("hours");
  const [agendaDisplayMode, setAgendaDisplayMode] = useState<AgendaDisplayMode>("list");
  const [unavailabilityMode, setUnavailabilityMode] = useState<"breaks" | "blocks">("breaks");
  const [agendaDate, setAgendaDate] = useState(todayInputValue());
  const [availabilityDate, setAvailabilityDate] = useState(todayInputValue());
  const [manualDraft, setManualDraft] = useState({
    date: todayInputValue(),
    time: "",
    customerName: "",
    customerWhatsapp: "",
    customerEmail: "",
    attendanceChoice: "",
  });
  const [locationDraft, setLocationDraft] = useState({
    name: "",
    address: "",
    notes: "",
  });
  const [isLocationFormOpen, setIsLocationFormOpen] = useState(false);
  const [attendanceFilter, setAttendanceFilter] = useState<AttendanceFilter>("all");
  const [availabilitySlots, setAvailabilitySlots] = useState<AvailabilitySlot[] | null>(null);
  const [availabilityEmptyReason, setAvailabilityEmptyReason] = useState("");
  const [durationMinutes, setDurationMinutes] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [lastSavedSection, setLastSavedSection] = useState<SavedSection | null>(null);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);

  const activeProfessionals = useMemo(
    () => initialProfessionals.filter((professional) => professional.is_active),
    [initialProfessionals],
  );
  const selectedProfessional = useMemo(
    () => activeProfessionals.find((professional) => professional.id === selectedProfessionalId) ?? null,
    [activeProfessionals, selectedProfessionalId],
  );
  const workdayBaseline = useMemo(
    () => buildWorkdayDraft(selectedProfessionalId, workingHours),
    [selectedProfessionalId, workingHours],
  );
  const settingsBaseline = useMemo(
    () => buildSettingsDraft(selectedProfessionalId, settings),
    [selectedProfessionalId, settings],
  );
  const hasWorkingHoursChanges = JSON.stringify(workdayDraft) !== JSON.stringify(workdayBaseline);
  const hasSettingsChanges = JSON.stringify(settingsDraft) !== JSON.stringify(settingsBaseline);
  const hasUnsavedChanges = hasWorkingHoursChanges || hasSettingsChanges;
  const selectedBreakDayIsActive = workdayDraft.some((day) => day.weekday === breakDraft.weekday && day.is_active);
  const linkedServices = useMemo(() => {
    const serviceIds = new Set(
      initialLinks
        .filter((link) => link.professional_id === selectedProfessionalId && link.is_active)
        .map((link) => link.service_id),
    );

    return initialServices.filter((service) => service.is_active && serviceIds.has(service.id));
  }, [initialLinks, initialServices, selectedProfessionalId]);
  const effectiveSelectedServiceId = linkedServices.some((service) => service.id === selectedServiceId)
    ? selectedServiceId
    : linkedServices[0]?.id ?? "";
  const professionalBreaks = breaks.filter((item) => item.professional_id === selectedProfessionalId && item.is_active);
  const professionalBlocks = blocks.filter((item) => item.professional_id === selectedProfessionalId && item.is_active);
  const selectedProfessionalSettings = useMemo(
    () => settings.find((item) => item.professional_id === selectedProfessionalId) ?? null,
    [selectedProfessionalId, settings],
  );
  const selectedProfessionalLocations = useMemo(
    () =>
      attendanceLocations
        .filter((item) => item.professional_id === selectedProfessionalId)
        .sort((a, b) => {
          if (a.is_primary !== b.is_primary) {
            return a.is_primary ? -1 : 1;
          }

          return a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at);
        }),
    [attendanceLocations, selectedProfessionalId],
  );
  const activeAttendanceLocations = useMemo(
    () => selectedProfessionalLocations.filter((item) => item.is_active),
    [selectedProfessionalLocations],
  );
  const attendanceChoices = useMemo(
    () =>
      buildAttendanceChoices({
        setting: selectedProfessionalSettings,
        locations: activeAttendanceLocations,
        business: { name: businessName },
      }),
    [activeAttendanceLocations, businessName, selectedProfessionalSettings],
  );
  const selectedProfessionalAttendanceControls = useMemo(
    () => attendanceControls.filter((item) => item.professional_id === selectedProfessionalId),
    [attendanceControls, selectedProfessionalId],
  );
  const selectedProfessionalBlockedControls = useMemo(
    () => selectedProfessionalAttendanceControls.filter((item) => item.blocked_at),
    [selectedProfessionalAttendanceControls],
  );
  const selectedWeekday = useMemo(() => new Date(`${agendaDate}T00:00:00`).getDay(), [agendaDate]);
  const selectedDayHours = useMemo(
    () =>
      workingHours
        .filter((item) => item.professional_id === selectedProfessionalId && item.weekday === selectedWeekday && item.is_active)
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [selectedProfessionalId, selectedWeekday, workingHours],
  );
  const selectedDayAppointments = useMemo(
    () =>
      appointments
        .filter((item) => item.professional_id === selectedProfessionalId && item.appointment_date === agendaDate)
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [agendaDate, appointments, selectedProfessionalId],
  );
  const filteredDayAppointments = useMemo(
    () => selectedDayAppointments.filter((appointment) => appointmentMatchesAttendanceFilter(appointment, attendanceFilter)),
    [attendanceFilter, selectedDayAppointments],
  );
  const agendaRows = useMemo(() => {
    const rows = new Map<string, AppointmentRecord | null>();
    const hasFullDayBlock = professionalBlocks.some(
      (block) => block.block_date === agendaDate && block.is_full_day,
    );

    selectedDayHours.forEach((hour) => {
      const start = toMinutes(hour.start_time);
      const end = toMinutes(hour.end_time);

      for (let current = start; current < end; current += 30) {
        const rowEnd = Math.min(current + 30, end);
        const overlapsBreak = professionalBreaks.some(
          (item) =>
            item.weekday === selectedWeekday &&
            timeRangesOverlap(current, rowEnd, item.start_time, item.end_time),
        );
        const overlapsBlock = professionalBlocks.some(
          (block) =>
            block.block_date === agendaDate &&
            !block.is_full_day &&
            block.start_time &&
            block.end_time &&
            timeRangesOverlap(current, rowEnd, block.start_time, block.end_time),
        );

        if (!hasFullDayBlock && !overlapsBreak && !overlapsBlock) {
          rows.set(toTime(current), null);
        }
      }
    });

    filteredDayAppointments.forEach((appointment) => {
      rows.set(trimTime(appointment.start_time), appointment);
    });

    return Array.from(rows.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [agendaDate, filteredDayAppointments, professionalBlocks, professionalBreaks, selectedDayHours, selectedWeekday]);
  const agendaGrid = useMemo(() => {
    const workStarts = selectedDayHours.map((hour) => toMinutes(hour.start_time));
    const workEnds = selectedDayHours.map((hour) => toMinutes(hour.end_time));
    const appointmentStarts = selectedDayAppointments.map((appointment) => toMinutes(appointment.start_time));
    const appointmentEnds = selectedDayAppointments.map((appointment) => toMinutes(appointment.end_time));
    if (workStarts.length === 0 && appointmentStarts.length === 0) {
      return {
        start: 9 * 60,
        end: 18 * 60,
        hours: Array.from({ length: 10 }, (_, index) => (9 + index) * 60),
        height: 9 * agendaGridHourHeight,
      };
    }

    const rawStart = Math.min(...workStarts, ...appointmentStarts);
    const rawEnd = Math.max(...workEnds, ...appointmentEnds);
    const start = Math.floor(rawStart / 60) * 60;
    const end = Math.max(start + 60, Math.ceil(rawEnd / 60) * 60);
    const hours = [];

    for (let current = start; current <= end; current += 60) {
      hours.push(current);
    }

    return {
      start,
      end,
      hours,
      height: ((end - start) / 60) * agendaGridHourHeight,
    };
  }, [selectedDayAppointments, selectedDayHours]);

  useEffect(() => {
    const savedMode = window.localStorage.getItem(agendaDisplayStorageKey);

    if (savedMode === "list" || savedMode === "time-grid") {
      const frame = window.requestAnimationFrame(() => setAgendaDisplayMode(savedMode));
      return () => window.cancelAnimationFrame(frame);
    }
  }, []);

  useEffect(() => {
    if (attendanceChoices.length === 0) {
      setManualDraft((current) => ({ ...current, attendanceChoice: "" }));
      return;
    }

    setManualDraft((current) => {
      const exists = attendanceChoices.some((choice) => choice.key === current.attendanceChoice);
      return exists ? current : { ...current, attendanceChoice: attendanceChoices[0].key };
    });
  }, [attendanceChoices]);

  function updateAgendaDisplayMode(mode: AgendaDisplayMode) {
    setAgendaDisplayMode(mode);
    window.localStorage.setItem(agendaDisplayStorageKey, mode);
  }

  async function reloadSchedule() {
    const supabase = createClient();
    const [hoursResult, breaksResult, settingsResult, locationsResult, blocksResult] = await Promise.all([
      supabase
        .from("professional_working_hours")
        .select("id,business_id,professional_id,weekday,start_time,end_time,is_active,created_at,updated_at")
        .eq("business_id", businessId)
        .order("weekday", { ascending: true })
        .order("start_time", { ascending: true }),
      supabase
        .from("professional_breaks")
        .select("id,business_id,professional_id,weekday,start_time,end_time,is_active,created_at,updated_at")
        .eq("business_id", businessId)
        .order("weekday", { ascending: true })
        .order("start_time", { ascending: true }),
      supabase
        .from("professional_booking_settings")
        .select("id,business_id,professional_id,buffer_minutes,minimum_notice_minutes,booking_window_days,slot_step_minutes,preferred_weekday,priority_mode,attendance_mode,online_meeting_note,cancellation_notice_minutes,reschedule_notice_minutes,created_at,updated_at")
        .eq("business_id", businessId),
      supabase
        .from("professional_attendance_locations")
        .select("id,business_id,professional_id,name,address,notes,is_active,is_primary,sort_order,created_at,updated_at")
        .eq("business_id", businessId)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("schedule_blocks")
        .select("id,business_id,professional_id,block_date,is_full_day,start_time,end_time,reason,is_active,created_at,updated_at")
        .eq("business_id", businessId)
        .eq("is_active", true)
        .gte("block_date", todayInputValue())
        .order("block_date", { ascending: true })
        .order("start_time", { ascending: true }),
    ]);

    if (!hoursResult.error) {
      const nextWorkingHours = (hoursResult.data ?? []) as WorkingHourRecord[];
      setWorkingHours(nextWorkingHours);
      setWorkdayDraft(buildWorkdayDraft(selectedProfessionalId, nextWorkingHours));
    }

    if (!breaksResult.error) {
      setBreaks((breaksResult.data ?? []) as ProfessionalBreakRecord[]);
    }

    if (!settingsResult.error) {
      const nextSettings = (settingsResult.data ?? []) as BookingSettingsRecord[];
      setSettings(nextSettings);
      setSettingsDraft(buildSettingsDraft(selectedProfessionalId, nextSettings));
    }

    if (!locationsResult.error) {
      setAttendanceLocations((locationsResult.data ?? []) as AttendanceLocationRecord[]);
    }

    if (!blocksResult.error) {
      setBlocks((blocksResult.data ?? []) as ScheduleBlockRecord[]);
    }
  }

  async function persistWorkingHoursDraft() {
    const supabase = createClient();

    for (const draft of workdayDraft) {
      const payload = {
        business_id: businessId,
        professional_id: selectedProfessionalId,
        weekday: draft.weekday,
        start_time: draft.start_time,
        end_time: draft.end_time,
        is_active: draft.is_active,
      };
      const result = draft.id
        ? await supabase.from("professional_working_hours").update(payload).eq("id", draft.id).eq("business_id", businessId)
        : draft.is_active
          ? await supabase.from("professional_working_hours").insert(payload)
          : { error: null };

      if (result.error) {
        return "Não foi possível salvar os horários. Confira se o início vem antes do fim e se os intervalos do mesmo dia não se sobrepõem.";
      }
    }

    return null;
  }

  async function persistSettingsDraft() {
    const supabase = createClient();
    const normalizedSettingsDraft = {
      ...settingsDraft,
      preferred_weekday: settingsDraft.priority_mode === "preferred_day_first" ? settingsDraft.preferred_weekday ?? 1 : null,
      online_meeting_note:
        settingsDraft.attendance_mode === "online" || settingsDraft.attendance_mode === "hybrid"
          ? settingsDraft.online_meeting_note.trim() || null
          : null,
    };
    const { error } = await supabase.from("professional_booking_settings").upsert(
      {
        business_id: businessId,
        professional_id: selectedProfessionalId,
        ...normalizedSettingsDraft,
      },
      { onConflict: "professional_id" },
    );

    if (error) {
      return "Não foi possível salvar as alterações. Tente novamente.";
    }

    return null;
  }

  async function saveWorkingHours() {
    if (!selectedProfessionalId) {
      return;
    }

    setIsSaving(true);
    setMessage(null);
    const error = await persistWorkingHoursDraft();

    if (error) {
      setMessage({ type: "error", text: error });
      setIsSaving(false);
      return;
    }

    await reloadSchedule();
    setLastSavedAt(new Date());
    setLastSavedSection("hours");
    setMessage({ type: "success", text: "Alterações salvas com sucesso." });
    setIsSaving(false);
  }

  async function saveSettings(section: SavedSection = "rules") {
    if (!selectedProfessionalId) {
      return;
    }

    setIsSaving(true);
    setMessage(null);
    const error = await persistSettingsDraft();

    if (error) {
      setMessage({ type: "error", text: error });
      setIsSaving(false);
      return;
    }

    await reloadSchedule();
    setLastSavedAt(new Date());
    setLastSavedSection(section);
    setMessage({ type: "success", text: "Alterações salvas com sucesso." });
    setIsSaving(false);
  }

  function SectionSaveFeedback({ sections }: { sections: SavedSection[] }) {
    if (!lastSavedAt || !lastSavedSection || (lastSavedSection !== "all" && !sections.includes(lastSavedSection))) {
      return null;
    }

    return (
      <div className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
        <CheckCircle2 className="size-4 shrink-0" />
        <div>
          <p className="font-semibold">Alterações salvas com sucesso.</p>
          <p className="text-emerald-800">Última atualização: {formatSavedAt(lastSavedAt)}.</p>
        </div>
      </div>
    );
  }

  async function addAttendanceLocation() {
    if (!selectedProfessionalId || locationDraft.name.trim().length < 2) {
      setMessage({ type: "error", text: "Informe o nome do local de atendimento." });
      return;
    }

    setIsSaving(true);
    setMessage(null);
    const supabase = createClient();
    const shouldBePrimary = activeAttendanceLocations.length === 0;
    const { error } = await supabase.from("professional_attendance_locations").insert({
      business_id: businessId,
      professional_id: selectedProfessionalId,
      name: locationDraft.name.trim(),
      address: locationDraft.address.trim() || null,
      notes: locationDraft.notes.trim() || null,
      is_active: true,
      is_primary: shouldBePrimary,
      sort_order: selectedProfessionalLocations.length,
    });

    if (error) {
      setMessage({ type: "error", text: "Não foi possível criar o local de atendimento." });
      setIsSaving(false);
      return;
    }

    setLocationDraft({ name: "", address: "", notes: "" });
    setIsLocationFormOpen(false);
    await reloadSchedule();
    setLastSavedAt(new Date());
    setLastSavedSection("location");
    setMessage({ type: "success", text: "Local de atendimento criado." });
    setIsSaving(false);
  }

  async function deactivateAttendanceLocation(id: string) {
    const supabase = createClient();
    const { error } = await supabase
      .from("professional_attendance_locations")
      .update({ is_active: false, is_primary: false })
      .eq("id", id)
      .eq("business_id", businessId);

    if (error) {
      setMessage({ type: "error", text: "Não foi possível desativar o local." });
      return;
    }

    await reloadSchedule();
    setMessage({ type: "success", text: "Local desativado." });
  }

  async function activateAttendanceLocation(id: string) {
    const supabase = createClient();
    const { error } = await supabase
      .from("professional_attendance_locations")
      .update({ is_active: true })
      .eq("id", id)
      .eq("business_id", businessId);

    if (error) {
      setMessage({ type: "error", text: "Não foi possível reativar o local." });
      return;
    }

    await reloadSchedule();
    setMessage({ type: "success", text: "Local reativado." });
  }

  async function markAttendanceLocationAsPrimary(id: string) {
    const supabase = createClient();
    const resetResult = await supabase
      .from("professional_attendance_locations")
      .update({ is_primary: false })
      .eq("business_id", businessId)
      .eq("professional_id", selectedProfessionalId);

    if (resetResult.error) {
      setMessage({ type: "error", text: "Não foi possível alterar o local principal." });
      return;
    }

    const { error } = await supabase
      .from("professional_attendance_locations")
      .update({ is_primary: true, is_active: true })
      .eq("id", id)
      .eq("business_id", businessId);

    if (error) {
      setMessage({ type: "error", text: "Não foi possível alterar o local principal." });
      return;
    }

    await reloadSchedule();
    setMessage({ type: "success", text: "Local principal atualizado." });
  }

  async function addBreak() {
    if (!selectedProfessionalId) {
      return;
    }

    if (!selectedBreakDayIsActive) {
      setMessage({ type: "error", text: "Este dia está sem atendimento ativo." });
      return;
    }

    setIsSaving(true);
    setMessage(null);
    const supabase = createClient();
    const { error } = await supabase.from("professional_breaks").insert({
      business_id: businessId,
      professional_id: selectedProfessionalId,
      weekday: breakDraft.weekday,
      start_time: breakDraft.start_time,
      end_time: breakDraft.end_time,
      is_active: true,
    });

    if (error) {
      setMessage({
        type: "error",
        text: "Não foi possível criar a pausa. A pausa precisa ter início antes do fim e não pode sobrepor outra pausa do mesmo dia.",
      });
      setIsSaving(false);
      return;
    }

    await reloadSchedule();
    setMessage({ type: "success", text: "Pausa criada." });
    setIsSaving(false);
  }

  async function deactivateBreak(id: string) {
    const supabase = createClient();
    const { error } = await supabase.from("professional_breaks").update({ is_active: false }).eq("id", id).eq("business_id", businessId);

    if (error) {
      setMessage({ type: "error", text: "Não foi possível remover a pausa." });
      return;
    }

    await reloadSchedule();
    setMessage({ type: "success", text: "Pausa removida." });
  }

  async function addBlock() {
    if (!selectedProfessionalId) {
      return;
    }

    setIsSaving(true);
    setMessage(null);
    const supabase = createClient();
    const { error } = await supabase.from("schedule_blocks").insert({
      business_id: businessId,
      professional_id: selectedProfessionalId,
      block_date: blockDraft.block_date,
      is_full_day: blockDraft.is_full_day,
      start_time: blockDraft.is_full_day ? null : blockDraft.start_time,
      end_time: blockDraft.is_full_day ? null : blockDraft.end_time,
      reason: blockDraft.reason.trim() || null,
      is_active: true,
    });

    if (error) {
      setMessage({
        type: "error",
        text: "Não foi possível criar o bloqueio. Bloqueios parciais precisam ter início antes do fim; bloqueio de dia inteiro não usa horário.",
      });
      setIsSaving(false);
      return;
    }

    await reloadSchedule();
    setMessage({ type: "success", text: "Bloqueio criado." });
    setIsSaving(false);
  }

  async function deactivateBlock(id: string) {
    const supabase = createClient();
    const { error } = await supabase.from("schedule_blocks").update({ is_active: false }).eq("id", id).eq("business_id", businessId);

    if (error) {
      setMessage({ type: "error", text: "Não foi possível remover o bloqueio." });
      return;
    }

    await reloadSchedule();
    setMessage({ type: "success", text: "Bloqueio removido." });
  }

  async function testAvailability() {
    if (!selectedProfessionalId || !effectiveSelectedServiceId) {
      setMessage({ type: "error", text: "Selecione profissional e serviço vinculados." });
      return;
    }

    setIsTesting(true);
    setMessage(null);
    setAvailabilitySlots(null);
    setAvailabilityEmptyReason("");
    const response = await fetch("/api/availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        professionalId: selectedProfessionalId,
        serviceId: effectiveSelectedServiceId,
        date: availabilityDate,
      }),
    });
    const payload = await response.json();

    if (!response.ok) {
      setMessage({ type: "error", text: payload.error ?? "Não foi possível calcular disponibilidade." });
      setIsTesting(false);
      return;
    }

    setAvailabilitySlots(payload.slots);
    setAvailabilityEmptyReason(payload.emptyReason ?? "");
    setDurationMinutes(payload.durationMinutes);
    setIsTesting(false);
  }

  async function createManualAppointment() {
    if (!selectedServiceId || !selectedProfessionalId || !manualDraft.date || !manualDraft.time) {
      setMessage({ type: "error", text: "Preencha serviço, profissional, data e horário." });
      return;
    }

    const selectedAttendanceChoice =
      attendanceChoices.find((choice) => choice.key === manualDraft.attendanceChoice) ?? attendanceChoices[0] ?? null;

    if (!selectedAttendanceChoice) {
      setMessage({ type: "error", text: "Configure ou selecione o formato do atendimento." });
      return;
    }

    const response = await fetch("/api/appointments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        serviceId: selectedServiceId,
        professionalId: selectedProfessionalId,
        date: manualDraft.date,
        startTime: manualDraft.time,
        customerName: manualDraft.customerName,
        customerWhatsapp: manualDraft.customerWhatsapp,
        customerEmail: manualDraft.customerEmail,
        attendanceFormat: selectedAttendanceChoice.format,
        attendanceLocationId: selectedAttendanceChoice.locationId,
      }),
    });
    const payload = await response.json();

    if (!response.ok) {
      setMessage({ type: "error", text: payload.error ?? "Não foi possível criar agendamento." });
      return;
    }

    setAppointments((current) => [payload.appointment, ...current]);
    setAgendaDate(payload.appointment.appointment_date);
    setManualDraft({
      date: todayInputValue(),
      time: "",
      customerName: "",
      customerWhatsapp: "",
      customerEmail: "",
      attendanceChoice: attendanceChoices[0]?.key ?? "",
    });
    setMessage({ type: "success", text: "Agendamento manual criado." });
  }

  function upsertAttendanceControl(control: CustomerAttendanceControlRecord) {
    setAttendanceControls((current) => {
      const exists = current.some((item) => item.id === control.id);

      if (exists) {
        return current.map((item) => (item.id === control.id ? control : item));
      }

      return [control, ...current];
    });
  }

  async function unblockCustomer(controlId: string) {
    const response = await fetch(`/api/customer-attendance/${controlId}/unblock`, {
      method: "POST",
    });
    const payload = await response.json();

    if (!response.ok) {
      setMessage({ type: "error", text: payload.error ?? "Não foi possível desbloquear o cliente." });
      return;
    }

    upsertAttendanceControl(payload.attendanceControl);
    setMessage({ type: "success", text: "Cliente desbloqueado para novos agendamentos." });
  }

  async function updateStatus(appointmentId: string, status: "confirmed" | "cancelled" | "no_show" | "completed") {
    const response = await fetch(`/api/appointments/${appointmentId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const payload = await response.json();

    if (!response.ok) {
      setMessage({ type: "error", text: payload.error ?? "Não foi possível atualizar status." });
      return;
    }

    setAppointments((current) => current.map((item) => (item.id === appointmentId ? payload.appointment : item)));

    if (payload.attendanceControl) {
      upsertAttendanceControl(payload.attendanceControl);
    }

    if (status === "no_show" && payload.attendanceControl?.blocked_at) {
      setMessage({ type: "success", text: "Falta registrada. Este cliente foi bloqueado para novos agendamentos automáticos." });
      return;
    }

    if (status === "no_show" && payload.attendanceControl?.no_show_count >= 2) {
      setMessage({ type: "success", text: `Falta registrada. Este cliente já tem ${payload.attendanceControl.no_show_count} faltas.` });
      return;
    }

    setMessage({ type: "success", text: "Status atualizado." });
  }

  return (
    <AdminShell
      title="Agenda"
      description="Atendimentos do dia, horários livres e configuração de disponibilidade."
      businessName={businessName}
      publicBookingPath={`/agendar/${businessSlug}`}
      themeKey={themeKey}
      unreadCount={unreadCount}
    >
      <div className="space-y-6">
        {message && <AuthNotice type={message.type} message={message.text} />}

        <Card>
          <CardContent className="p-5">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="relative flex size-20 shrink-0 items-center justify-center rounded-full bg-teal-50 text-2xl font-semibold text-teal-700">
                  {getInitials(selectedProfessional?.name ?? businessName)}
                  <span className="absolute -bottom-1 -right-1 flex size-8 items-center justify-center rounded-full border bg-white text-slate-600 shadow-sm">
                    <CalendarCheck className="size-4" />
                  </span>
                </div>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <h2 className="text-2xl font-semibold text-slate-950">
                      Configurando agenda de {selectedProfessional?.name ?? "profissional"}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Horários, pausas, locais e regras abaixo valem apenas para este profissional.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <select
                      id="professional-select"
                      aria-label="Trocar profissional"
                      className="h-9 rounded-lg border bg-white px-3 text-sm font-medium"
                      value={selectedProfessionalId}
                      onChange={(event) => {
                        const professionalId = event.target.value;
                        setSelectedProfessionalId(professionalId);
                        setWorkdayDraft(buildWorkdayDraft(professionalId, workingHours));
                        setSettingsDraft(buildSettingsDraft(professionalId, settings));
                        setSelectedServiceId("");
                        setAvailabilitySlots(null);
                        setAvailabilityEmptyReason("");
                        setAttendanceFilter("all");
                        setLastSavedAt(null);
                        setLastSavedSection(null);
                        setViewMode("agenda");
                      }}
                    >
                      {activeProfessionals.map((professional) => (
                        <option key={professional.id} value={professional.id}>
                          Trocar para {professional.name}
                        </option>
                      ))}
                    </select>
                    <Button type="button" variant="outline" disabled>
                      <Copy className="size-4" />
                      Copiar configurações
                    </Button>
                    <Button type="button" variant={viewMode === "agenda" ? "default" : "outline"} onClick={() => setViewMode("agenda")}>
                      <Clock className="size-4" />
                      Agenda do dia
                    </Button>
                    <Button
                      type="button"
                      variant={viewMode === "settings" ? "default" : "outline"}
                      onClick={() => setViewMode("settings")}
                    >
                      <Settings2 className="size-4" />
                      Configurar agenda
                    </Button>
                  </div>
                </div>
              </div>

              <div
                className={cn(
                  "flex min-w-64 items-center gap-3 rounded-xl border p-4 text-sm",
                  hasUnsavedChanges
                    ? "border-amber-200 bg-amber-50 text-amber-950"
                    : lastSavedAt
                      ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                      : "border-teal-100 bg-teal-50 text-teal-950",
                )}
              >
                {hasUnsavedChanges ? (
                  <AlertTriangle className="size-8 shrink-0" />
                ) : (
                  <CheckCircle2 className="size-8 shrink-0" />
                )}
                <div>
                  <p className="font-semibold">{hasUnsavedChanges ? "Alterações pendentes" : "Alterações salvas"}</p>
                  <p className={cn("text-xs", hasUnsavedChanges ? "text-amber-800" : "text-emerald-800")}>
                    {hasUnsavedChanges
                      ? "Salve para ativar as configurações."
                      : lastSavedAt
                        ? `Última atualização: ${formatSavedAt(lastSavedAt)}`
                        : "Configurações prontas para edição."}
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {activeProfessionals.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center">
              <Clock className="mx-auto mb-3 size-10 text-primary" />
              <h2 className="text-lg font-semibold text-slate-950">Cadastre um profissional ativo</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Horários, pausas e bloqueios dependem de um profissional real.
              </p>
            </CardContent>
          </Card>
        ) : (
          <>
            {viewMode === "agenda" && (
              <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
                <Card>
                  <CardHeader>
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <CardTitle>Agenda visual</CardTitle>
                      <div className="flex flex-col gap-2 lg:flex-row">
                        <div className="inline-flex rounded-lg border bg-secondary p-1">
                          <Button
                            type="button"
                            size="sm"
                            variant={agendaDisplayMode === "list" ? "default" : "ghost"}
                            onClick={() => updateAgendaDisplayMode("list")}
                          >
                            Lista
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={agendaDisplayMode === "time-grid" ? "default" : "ghost"}
                            onClick={() => updateAgendaDisplayMode("time-grid")}
                          >
                            Grade de horários
                          </Button>
                        </div>
                        <Input type="date" value={agendaDate} onChange={(event) => setAgendaDate(event.target.value)} />
                        <Button type="button" variant="outline" onClick={() => setViewMode("settings")}>
                          <Settings2 className="size-4" />
                          Editar disponibilidade
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      {([
                        ["all", "Todos"],
                        ["in_person", "Presencial"],
                        ["online", "Online"],
                      ] as const).map(([value, label]) => (
                        <Button
                          key={value}
                          type="button"
                          size="sm"
                          variant={attendanceFilter === value ? "default" : "outline"}
                          onClick={() => setAttendanceFilter(value)}
                        >
                          {label}
                        </Button>
                      ))}
                      {selectedProfessionalLocations.map((location) => (
                        <Button
                          key={location.id}
                          type="button"
                          size="sm"
                          variant={attendanceFilter === `location:${location.id}` ? "default" : "outline"}
                          onClick={() => setAttendanceFilter(`location:${location.id}`)}
                        >
                          <MapPin className="size-3" />
                          {location.name}{!location.is_active ? " (inativo)" : ""}
                        </Button>
                      ))}
                    </div>
                    {selectedDayHours.length === 0 ? (
                      <div className="rounded-lg border border-dashed bg-secondary p-5">
                        <h2 className="font-semibold text-slate-950">Configure sua disponibilidade para comecar a receber agendamentos.</h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                          Este profissional ainda não possui horários ativos para {weekdays[selectedWeekday].toLowerCase()}.
                        </p>
                        <Button className="mt-4" type="button" onClick={() => setViewMode("settings")}>
                          Configurar disponibilidade
                        </Button>
                      </div>
                    ) : agendaDisplayMode === "list" ? (
                      <div className="space-y-2">
                        {agendaRows.map(([time, appointment]) => {
                          const service = appointment ? initialServices.find((item) => item.id === appointment.service_id) : null;
                          const customerPhone = appointment ? formatCustomerPhone(appointment.customer_whatsapp) : "";
                          const whatsappHref = appointment ? getWhatsappHref(appointment.customer_whatsapp) : null;
                          const attendanceControl = appointment
                            ? getAttendanceControlForAppointment(appointment, attendanceControls)
                            : null;
                          const attendanceSummary = appointment ? getAttendanceSummary(appointment) : null;
                          const AttendanceIcon = attendanceSummary?.icon;
                          return (
                            <div key={`${time}-${appointment?.id ?? "free"}`} className="grid gap-3 rounded-lg border bg-white p-3 sm:grid-cols-[5rem_1fr] sm:items-center">
                              <span className="text-sm font-semibold text-primary">{time}</span>
                              {appointment ? (
                                <div
                                  className={cn(
                                    "flex flex-col gap-3 rounded-lg border p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between",
                                    getAppointmentTone(appointment.status),
                                  )}
                                >
                                  <div className="min-w-0 space-y-1">
                                    <p className="font-medium">{service?.name ?? "Serviço"}</p>
                                    <p className="text-sm opacity-75">
                                      {appointment.customer_name} até {trimTime(appointment.end_time)}
                                    </p>
                                    {attendanceSummary && AttendanceIcon && (
                                      <p className="flex items-start gap-1 text-xs opacity-80">
                                        <AttendanceIcon className="mt-0.5 size-3 shrink-0" />
                                        <span>
                                          <span className="font-semibold">{attendanceSummary.label}</span>
                                          {attendanceSummary.detail ? ` - ${attendanceSummary.detail}` : ""}
                                        </span>
                                      </p>
                                    )}
                                    {attendanceControl && attendanceControl.no_show_count >= 2 && (
                                      <p className="inline-flex w-fit items-center gap-1 rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">
                                        <ShieldAlert className="size-3" />
                                        {attendanceControl.blocked_at
                                          ? `Cliente bloqueado por ${attendanceControl.no_show_count} faltas`
                                          : `${attendanceControl.no_show_count} faltas registradas`}
                                      </p>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap gap-2">
                                    {whatsappHref ? (
                                      <Button variant="outline" asChild>
                                        <a href={whatsappHref} target="_blank" rel="noreferrer">
                                          <Phone className="size-4" />
                                          {customerPhone}
                                        </a>
                                      </Button>
                                    ) : (
                                      <span className="rounded-md border bg-white/60 px-3 py-2 text-sm font-medium">
                                        {customerPhone}
                                      </span>
                                    )}
                                    <StatusBadge status={appointment.status} />
                                    {(["confirmed", "completed", "no_show", "cancelled"] as const)
                                      .filter((status) => status !== "confirmed" || (bookingConfirmationMode === "manual" && appointment.status === "pending"))
                                      .map((status) => (
                                      <Button key={status} variant="outline" onClick={() => updateStatus(appointment.id, status)}>
                                        {status === "confirmed" ? "Confirmar" : status === "completed" ? "Concluir" : status === "no_show" ? "Não apareceu" : "Cancelar"}
                                      </Button>
                                      ))}
                                  </div>
                                </div>
                              ) : (
                                <span className="rounded-lg bg-secondary p-3 text-sm text-muted-foreground">Horário livre</span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="overflow-x-auto pb-2">
                        <div className="min-w-[34rem]">
                          <div className="grid grid-cols-[4.5rem_1fr] items-center border-b pb-2 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
                            <span>Hora</span>
                            <span>{agendaDate}</span>
                          </div>
                          <div
                            className="relative mt-3 grid grid-cols-[4.5rem_1fr]"
                            style={{ height: agendaGrid.height }}
                          >
                            <div className="relative">
                              {agendaGrid.hours.map((hour) => (
                                <span
                                  key={hour}
                                  className="absolute -translate-y-2 text-xs font-medium text-muted-foreground"
                                  style={{
                                    top: `${((hour - agendaGrid.start) / 60) * agendaGridHourHeight}px`,
                                  }}
                                >
                                  {toTime(hour)}
                                </span>
                              ))}
                            </div>
                            <div className="relative overflow-hidden rounded-lg border bg-white">
                              {agendaGrid.hours.map((hour) => (
                                <div
                                  key={hour}
                                  className="absolute left-0 right-0 border-t border-border/70"
                                  style={{
                                    top: `${((hour - agendaGrid.start) / 60) * agendaGridHourHeight}px`,
                                  }}
                                />
                              ))}
                              {filteredDayAppointments.length === 0 && (
                                <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">
                                  Nenhum atendimento nesta data.
                                </div>
                              )}
                              {filteredDayAppointments.map((appointment) => {
                                const service = initialServices.find((item) => item.id === appointment.service_id);
                                const customerPhone = formatCustomerPhone(appointment.customer_whatsapp);
                                const whatsappHref = getWhatsappHref(appointment.customer_whatsapp);
                                const attendanceControl = getAttendanceControlForAppointment(appointment, attendanceControls);
                                const attendanceSummary = getAttendanceSummary(appointment);
                                const AttendanceIcon = attendanceSummary.icon;
                                const start = toMinutes(appointment.start_time);
                                const end = toMinutes(appointment.end_time);
                                const top = ((start - agendaGrid.start) / 60) * agendaGridHourHeight;
                                const height = Math.max(((end - start) / 60) * agendaGridHourHeight - 8, 44);

                                return (
                                  <div
                                    key={appointment.id}
                                    className={cn(
                                      "absolute left-3 right-3 overflow-hidden rounded-lg border p-3 shadow-sm",
                                      getAppointmentTone(appointment.status),
                                    )}
                                    style={{ top, height }}
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0">
                                        <p className="truncate text-sm font-semibold">{service?.name ?? "Serviço"}</p>
                                        <p className="truncate text-xs opacity-75">{appointment.customer_name}</p>
                                        <p className="mt-0.5 flex items-center gap-1 truncate text-xs opacity-80">
                                          <AttendanceIcon className="size-3" />
                                          {attendanceSummary.label}
                                        </p>
                                        {height >= 76 && (
                                          whatsappHref ? (
                                            <a
                                              href={whatsappHref}
                                              target="_blank"
                                              rel="noreferrer"
                                              className="mt-0.5 flex items-center gap-1 truncate text-xs font-medium opacity-85 underline-offset-4 hover:underline"
                                            >
                                              <Phone className="size-3" />
                                              {customerPhone}
                                            </a>
                                          ) : (
                                            <p className="truncate text-xs opacity-75">{customerPhone}</p>
                                          )
                                        )}
                                      </div>
                                      <span className="shrink-0 text-xs font-semibold">
                                        {trimTime(appointment.start_time)}
                                      </span>
                                    </div>
                                    {height >= 104 && (
                                      <p className="mt-1 text-xs opacity-75">
                                        Ate {trimTime(appointment.end_time)}
                                      </p>
                                    )}
                                    {height >= 132 && attendanceControl && attendanceControl.no_show_count >= 2 && (
                                      <p className="mt-1 flex items-center gap-1 truncate text-xs font-semibold text-amber-900">
                                        <ShieldAlert className="size-3" />
                                        {attendanceControl.no_show_count} faltas
                                      </p>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <div className="space-y-6">
                  <Card>
                    <CardHeader>
                      <CardTitle>Novo agendamento</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <select
                        className="h-9 w-full rounded-lg border bg-white px-3 text-sm"
                        value={selectedServiceId}
                        onChange={(event) => setSelectedServiceId(event.target.value)}
                      >
                        {linkedServices.map((service) => (
                          <option key={service.id} value={service.id}>
                            {service.name}
                          </option>
                        ))}
                      </select>
                      <Input
                        type="date"
                        value={manualDraft.date}
                        onChange={(event) => setManualDraft((current) => ({ ...current, date: event.target.value }))}
                      />
                      <Input
                        type="time"
                        value={manualDraft.time}
                        onChange={(event) => setManualDraft((current) => ({ ...current, time: event.target.value }))}
                      />
                      <Input
                        placeholder="Cliente"
                        value={manualDraft.customerName}
                        onChange={(event) => setManualDraft((current) => ({ ...current, customerName: event.target.value }))}
                      />
                      <Input
                        placeholder="WhatsApp"
                        inputMode="tel"
                        value={manualDraft.customerWhatsapp}
                        onChange={(event) =>
                          setManualDraft((current) => ({ ...current, customerWhatsapp: formatWhatsappInput(event.target.value) }))
                        }
                      />
                      <Input
                        placeholder="E-mail opcional"
                        value={manualDraft.customerEmail}
                        onChange={(event) => setManualDraft((current) => ({ ...current, customerEmail: event.target.value }))}
                      />
                      <div className="space-y-2">
                        <Label>Formato/local</Label>
                        {attendanceChoices.length <= 1 ? (
                          <div className="rounded-lg border bg-secondary px-3 py-2 text-sm text-muted-foreground">
                            {attendanceChoices[0]?.title ?? "Configure o formato do atendimento"}
                          </div>
                        ) : (
                          <select
                            className="h-9 w-full rounded-lg border bg-white px-3 text-sm"
                            value={manualDraft.attendanceChoice}
                            onChange={(event) =>
                              setManualDraft((current) => ({ ...current, attendanceChoice: event.target.value }))
                            }
                          >
                            {attendanceChoices.map((choice) => (
                              <option key={choice.key} value={choice.key}>
                                {choice.title}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                      <Button className="w-full" onClick={createManualAppointment} disabled={!selectedServiceId || !manualDraft.time}>
                        Criar agendamento
                      </Button>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <ShieldAlert className="size-5 text-primary" />
                        Clientes bloqueados
                      </CardTitle>
                      <p className="text-sm text-muted-foreground">
                        Contatos com 3 faltas ficam bloqueados para novos agendamentos automáticos.
                      </p>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {selectedProfessionalBlockedControls.length === 0 ? (
                        <p className="rounded-lg bg-secondary p-3 text-sm text-muted-foreground">
                          Nenhum cliente bloqueado para este profissional.
                        </p>
                      ) : (
                        selectedProfessionalBlockedControls.map((control) => (
                          <div key={control.id} className="space-y-3 rounded-lg border bg-white p-3">
                            <div>
                              <p className="font-semibold text-slate-950">{control.customer_name}</p>
                              <p className="text-sm text-muted-foreground">{formatCustomerPhone(control.customer_whatsapp)}</p>
                            </div>
                            <div className="grid gap-2 text-xs text-muted-foreground">
                              <span>
                                <strong className="text-slate-700">Faltas:</strong> {control.no_show_count}
                              </span>
                              <span>
                                <strong className="text-slate-700">Última falta:</strong>{" "}
                                {formatDateTime(control.last_no_show_at)}
                              </span>
                            </div>
                            <Button className="w-full" variant="outline" onClick={() => void unblockCustomer(control.id)}>
                              <Unlock className="size-4" />
                              Desbloquear
                            </Button>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                </div>
              </div>
            )}

            {viewMode === "settings" && (
              <div className="space-y-6">
                <div className="grid overflow-hidden rounded-xl border bg-white sm:grid-cols-5">
                  {([
                    ["hours", TimerReset, "Horários de atendimento"],
                    ["rules", ShieldAlert, "Regras gerais"],
                    ["locations", MapPin, "Locais e formatos"],
                    ["breaks", CalendarX, "Pausas e bloqueios"],
                    ["preview", CalendarCheck, "Pré-visualizar horários"],
                  ] as const).map(([section, Icon, label]) => (
                    <button
                      key={section}
                      type="button"
                      onClick={() => setSettingsSection(section)}
                      className={cn(
                        "flex items-center justify-center gap-2 border-b px-3 py-4 text-sm font-medium transition sm:border-b-0 sm:border-r last:sm:border-r-0",
                        settingsSection === section
                          ? "bg-teal-50 text-teal-700 shadow-[inset_0_-2px_0_theme(colors.teal.600)]"
                          : "text-slate-700 hover:bg-secondary",
                      )}
                    >
                      <Icon className="size-4" />
                      {label}
                    </button>
                  ))}
                </div>

                {settingsSection === "hours" && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <TimerReset className="size-5 text-primary" />
                      Horários de atendimento
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">
                      Marque os dias em que este profissional atende e informe o primeiro e o último horário.
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-4">
                      <div className="grid gap-3">
                        {workdayDraft.map((day, index) => (
                          <div
                            key={day.weekday}
                            className="grid gap-3 rounded-lg border bg-white p-3 sm:grid-cols-[1.2fr_1fr_1fr] sm:items-center"
                          >
                            <label className="flex items-center gap-3 text-sm font-medium text-slate-950">
                              <input
                                type="checkbox"
                                className="size-4 accent-primary"
                                checked={day.is_active}
                                onChange={(event) =>
                                  setWorkdayDraft((current) =>
                                    current.map((item, itemIndex) =>
                                      itemIndex === index ? { ...item, is_active: event.target.checked } : item,
                                    ),
                                  )
                                }
                              />
                              {weekdays[day.weekday]}
                            </label>
                            <Input
                              aria-label={`Hora inicial de ${weekdays[day.weekday]}`}
                              type="time"
                              value={day.start_time}
                              disabled={!day.is_active}
                              onChange={(event) =>
                                setWorkdayDraft((current) =>
                                  current.map((item, itemIndex) =>
                                    itemIndex === index ? { ...item, start_time: event.target.value } : item,
                                  ),
                                )
                              }
                            />
                            <Input
                              aria-label={`Hora final de ${weekdays[day.weekday]}`}
                              type="time"
                              value={day.end_time}
                              disabled={!day.is_active}
                              onChange={(event) =>
                                setWorkdayDraft((current) =>
                                  current.map((item, itemIndex) =>
                                    itemIndex === index ? { ...item, end_time: event.target.value } : item,
                                  ),
                                )
                              }
                            />
                          </div>
                        ))}
                      </div>
                      <SectionSaveFeedback sections={["hours"]} />
                      <Button onClick={saveWorkingHours} disabled={isSaving}>
                        <Save className="size-4" />
                        Salvar horários de atendimento
                      </Button>
                    </div>
                  </CardContent>
                </Card>
                )}

                {settingsSection === "rules" && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Settings2 className="size-5 text-primary" />
                      Regras gerais
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">
                      Defina antecedência, intervalo, janela de agendamento e regras de cancelamento.
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-5">
                      <div className="grid gap-5 lg:grid-cols-2">
                        <MinutesField
                          id="buffer-minutes"
                          label="Tempo de descanso entre atendimentos"
                          help="Ex: 10 minutos entre uma consulta e outra."
                          value={settingsDraft.buffer_minutes}
                          onChange={(value) =>
                            setSettingsDraft((current) => ({ ...current, buffer_minutes: value }))
                          }
                        />
                        <HumanTimeField
                          id="minimum-notice"
                          label="Cliente pode agendar com no mínimo"
                          help="Evita agendamentos muito em cima da hora."
                          value={settingsDraft.minimum_notice_minutes}
                          onChange={(value) =>
                            setSettingsDraft((current) => ({ ...current, minimum_notice_minutes: value }))
                          }
                        />
                        <div className="space-y-2">
                          <div>
                            <Label htmlFor="booking-window">Permitir agendamentos ate</Label>
                            <FieldHelp>
                              Define até quantos dias no futuro o cliente pode escolher um horário.
                            </FieldHelp>
                          </div>
                          <div className="relative">
                            <Input
                              id="booking-window"
                              type="number"
                              min={1}
                              max={365}
                              className="pr-14"
                              value={getNumberInputValue(settingsDraft.booking_window_days)}
                              onFocus={(event) => event.target.select()}
                              onChange={(event) =>
                                setSettingsDraft((current) => ({
                                  ...current,
                                  booking_window_days: Math.max(1, parseNumberInputValue(event.target.value, 1)),
                                }))
                              }
                            />
                            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-muted-foreground">
                              dias
                            </span>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <div>
                            <Label htmlFor="slot-step">Mostrar horários de</Label>
                            <FieldHelp>Ex: 15 em 15 minutos.</FieldHelp>
                          </div>
                          <select
                            id="slot-step"
                            className="h-9 w-full rounded-lg border bg-white px-3 text-sm"
                            value={settingsDraft.slot_step_minutes}
                            onChange={(event) =>
                              setSettingsDraft((current) => ({
                                ...current,
                                slot_step_minutes: Number(event.target.value),
                              }))
                            }
                          >
                            {[5, 10, 15, 20, 30, 60].map((step) => (
                              <option key={step} value={step}>
                                {step} min
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-2">
                          <div>
                            <Label htmlFor="priority-mode">Priorizar preenchimento</Label>
                            <FieldHelp>Direciona o cliente para o dia que você quer preencher primeiro.</FieldHelp>
                          </div>
                          <select
                            id="priority-mode"
                            className="h-9 w-full rounded-lg border bg-white px-3 text-sm"
                            value={settingsDraft.priority_mode}
                            onChange={(event) =>
                              setSettingsDraft((current) => ({
                                ...current,
                                priority_mode: event.target.value as SettingsDraft["priority_mode"],
                                preferred_weekday:
                                  event.target.value === "preferred_day_first" ? current.preferred_weekday ?? 1 : null,
                              }))
                            }
                          >
                            <option value="none">Sem prioridade</option>
                            <option value="preferred_day_first">Mostrar dia preferido primeiro</option>
                          </select>
                        </div>
                        <div className="space-y-2">
                          <div>
                            <Label htmlFor="preferred-weekday">Dia preferido</Label>
                            <FieldHelp>O agendamento público abre primeiro na próxima data deste dia.</FieldHelp>
                          </div>
                          <select
                            id="preferred-weekday"
                            className="h-9 w-full rounded-lg border bg-white px-3 text-sm disabled:bg-secondary disabled:text-muted-foreground"
                            value={settingsDraft.preferred_weekday ?? 1}
                            disabled={settingsDraft.priority_mode !== "preferred_day_first"}
                            onChange={(event) =>
                              setSettingsDraft((current) => ({
                                ...current,
                                preferred_weekday: Number(event.target.value),
                              }))
                            }
                          >
                            {weekdays.map((day, index) => (
                              <option key={day} value={index}>
                                {day}
                              </option>
                            ))}
                          </select>
                        </div>
                        <HumanTimeField
                          id="cancellation-notice"
                          label="Cancelar ate"
                          help="Tempo mínimo antes do atendimento para permitir cancelamento."
                          value={settingsDraft.cancellation_notice_minutes}
                          onChange={(value) =>
                            setSettingsDraft((current) => ({ ...current, cancellation_notice_minutes: value }))
                          }
                        />
                        <HumanTimeField
                          id="reschedule-notice"
                          label="Remarcar ate"
                          help="Tempo mínimo antes do atendimento para permitir remarcação."
                          value={settingsDraft.reschedule_notice_minutes}
                          onChange={(value) =>
                            setSettingsDraft((current) => ({ ...current, reschedule_notice_minutes: value }))
                          }
                        />
                      </div>
                      <SectionSaveFeedback sections={["rules"]} />
                      <Button className="mt-5" onClick={() => saveSettings("rules")} disabled={isSaving}>
                        <Save className="size-4" />
                        Salvar configurações
                      </Button>
                  </CardContent>
                </Card>
                )}

                {settingsSection === "locations" && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <MapPin className="size-5 text-primary" />
                      Locais e formatos de atendimento
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">
                      A agenda continua única; o formato e o local são definidos em cada agendamento.
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <section className="space-y-4 rounded-xl border bg-white p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <h3 className="font-semibold text-slate-950">Formato de atendimento</h3>
                          <p className="text-sm text-muted-foreground">Escolha quais formatos aparecem para o cliente.</p>
                        </div>
                        <Button type="button" variant="outline" onClick={() => saveSettings("format")} disabled={isSaving}>
                          <Save className="size-4" />
                          Salvar formato de atendimento
                        </Button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-3">
                        {([
                          ["in_person", "Presencial", "Atendimentos em locais físicos."],
                          ["online", "Online", "Atendimentos com instruções online."],
                          ["hybrid", "Presencial e online", "O cliente escolhe uma opção."],
                        ] as const).map(([value, title, description]) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() =>
                              setSettingsDraft((current) => ({
                                ...current,
                                attendance_mode: value,
                              }))
                            }
                            className={cn(
                              "rounded-lg border bg-white p-4 text-left transition hover:border-primary/40",
                              settingsDraft.attendance_mode === value && "border-primary bg-secondary ring-2 ring-primary/10",
                            )}
                          >
                            <span className="font-semibold text-slate-950">{title}</span>
                            <span className="mt-1 block text-sm text-muted-foreground">{description}</span>
                          </button>
                        ))}
                      </div>
                      <SectionSaveFeedback sections={["format"]} />
                    </section>

                    {(settingsDraft.attendance_mode === "online" || settingsDraft.attendance_mode === "hybrid") && (
                      <section className="space-y-4 rounded-xl border bg-white p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <h3 className="font-semibold text-slate-950">Instruções para atendimento online</h3>
                            <p className="text-sm text-muted-foreground">Esta mensagem aparece no resumo do agendamento online.</p>
                          </div>
                          <Button type="button" variant="outline" onClick={() => saveSettings("online")} disabled={isSaving}>
                            <Save className="size-4" />
                            Salvar instruções
                          </Button>
                        </div>
                        <div className="space-y-2">
                          <Label>Observação para atendimento online</Label>
                          <Textarea
                            value={settingsDraft.online_meeting_note}
                            placeholder={`Ex: ${businessName} vai enviar o link antes da reunião.`}
                            onChange={(event) =>
                              setSettingsDraft((current) => ({
                                ...current,
                                online_meeting_note: event.target.value,
                              }))
                            }
                          />
                        </div>
                        <SectionSaveFeedback sections={["online"]} />
                      </section>
                    )}

                    {(settingsDraft.attendance_mode === "in_person" || settingsDraft.attendance_mode === "hybrid") && (
                      <section className="space-y-4 rounded-xl border bg-white p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <h3 className="font-semibold text-slate-950">Locais presenciais</h3>
                            <p className="text-sm text-muted-foreground">
                              Locais inativos ficam ocultos na tela pública, mas continuam no histórico de agendamentos.
                            </p>
                          </div>
                          <Button type="button" onClick={() => setIsLocationFormOpen((current) => !current)}>
                            <Plus className="size-4" />
                            Novo local
                          </Button>
                        </div>

                        <div className="grid gap-3 md:grid-cols-2">
                          {selectedProfessionalLocations.length === 0 ? (
                            <p className="rounded-lg bg-secondary p-3 text-sm text-muted-foreground md:col-span-2">
                              Nenhum local cadastrado. Se o atendimento for presencial, o endereço do estabelecimento será usado.
                            </p>
                          ) : (
                            selectedProfessionalLocations.map((location) => (
                              <div
                                key={location.id}
                                className={cn("rounded-xl border bg-white p-4", !location.is_active && "opacity-60")}
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="font-semibold text-slate-950">{location.name}</p>
                                  {location.is_primary && <Badge variant="secondary">Principal</Badge>}
                                  {!location.is_active && <Badge variant="outline">Inativo</Badge>}
                                </div>
                                {location.address && <p className="mt-2 text-sm text-muted-foreground">{location.address}</p>}
                                {location.notes && <p className="mt-1 text-xs text-muted-foreground">{location.notes}</p>}
                                <div className="mt-4 flex flex-wrap gap-2">
                                  {location.is_active && !location.is_primary && (
                                    <Button type="button" variant="outline" onClick={() => markAttendanceLocationAsPrimary(location.id)}>
                                      Marcar como principal
                                    </Button>
                                  )}
                                  {location.is_active ? (
                                    <Button type="button" variant="ghost" onClick={() => deactivateAttendanceLocation(location.id)}>
                                      Desativar
                                    </Button>
                                  ) : (
                                    <Button type="button" variant="outline" onClick={() => activateAttendanceLocation(location.id)}>
                                      Reativar
                                    </Button>
                                  )}
                                </div>
                              </div>
                            ))
                          )}
                        </div>

                        {isLocationFormOpen && (
                          <div className="rounded-xl border border-dashed bg-secondary/50 p-4">
                            <div className="grid gap-3 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end">
                              <div className="space-y-2">
                                <Label>Nome do local</Label>
                                <Input
                                  value={locationDraft.name}
                                  placeholder="Clínica Centro"
                                  onChange={(event) => setLocationDraft((current) => ({ ...current, name: event.target.value }))}
                                />
                              </div>
                              <div className="space-y-2">
                                <Label>Endereço opcional</Label>
                                <Input
                                  value={locationDraft.address}
                                  placeholder="Rua, número, bairro"
                                  onChange={(event) => setLocationDraft((current) => ({ ...current, address: event.target.value }))}
                                />
                              </div>
                              <div className="space-y-2">
                                <Label>Observação opcional</Label>
                                <Input
                                  value={locationDraft.notes}
                                  placeholder="Ex: sala 2"
                                  onChange={(event) => setLocationDraft((current) => ({ ...current, notes: event.target.value }))}
                                />
                              </div>
                              <Button type="button" onClick={addAttendanceLocation} disabled={isSaving}>
                                Adicionar local
                              </Button>
                            </div>
                          </div>
                        )}
                        <SectionSaveFeedback sections={["location"]} />
                      </section>
                    )}
                  </CardContent>
                </Card>
                )}

                {settingsSection === "breaks" && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <CalendarX className="size-5 text-primary" />
                      Pausas e bloqueios
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">
                      Cadastre pausas recorrentes ou bloqueie horários específicos em que você não vai atender.
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    <div className="inline-flex rounded-lg border bg-secondary p-1">
                      <Button
                        type="button"
                        size="sm"
                        variant={unavailabilityMode === "breaks" ? "default" : "ghost"}
                        onClick={() => setUnavailabilityMode("breaks")}
                      >
                        Pausa semanal
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={unavailabilityMode === "blocks" ? "default" : "ghost"}
                        onClick={() => setUnavailabilityMode("blocks")}
                      >
                        Bloquear uma data
                      </Button>
                    </div>

                    {unavailabilityMode === "breaks" ? (
                      <div className="space-y-4">
                        <div>
                          <h3 className="font-semibold text-slate-950">Pausa semanal</h3>
                          <p className="text-sm text-muted-foreground">
                            Use para horários fixos, como almoço ou intervalo.
                          </p>
                        </div>
                        <div className="grid gap-3 md:grid-cols-[1.2fr_1fr_1fr_auto] md:items-end">
                          <div className="space-y-2">
                            <Label>Dia da semana</Label>
                            <select
                              className="h-9 w-full rounded-lg border bg-white px-3 text-sm"
                              value={breakDraft.weekday}
                              onChange={(event) =>
                                setBreakDraft((current) => ({ ...current, weekday: Number(event.target.value) }))
                              }
                            >
                              {weekdays.map((day, index) => (
                                <option key={day} value={index}>
                                  {day}
                                </option>
                              ))}
                            </select>
                            {!selectedBreakDayIsActive && (
                              <p className="text-xs font-medium text-amber-700">Este dia está sem atendimento ativo.</p>
                            )}
                          </div>
                          <div className="space-y-2">
                            <Label>Hora inicial</Label>
                            <Input
                              type="time"
                              value={breakDraft.start_time}
                              onChange={(event) =>
                                setBreakDraft((current) => ({ ...current, start_time: event.target.value }))
                              }
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Hora final</Label>
                            <Input
                              type="time"
                              value={breakDraft.end_time}
                              onChange={(event) =>
                                setBreakDraft((current) => ({ ...current, end_time: event.target.value }))
                              }
                            />
                          </div>
                          <Button onClick={addBreak} disabled={isSaving || !selectedBreakDayIsActive}>
                            Adicionar pausa
                          </Button>
                        </div>
                        <div className="space-y-2">
                          {professionalBreaks.length === 0 ? (
                            <p className="rounded-lg bg-secondary p-3 text-sm text-muted-foreground">
                              Nenhuma pausa semanal cadastrada.
                            </p>
                          ) : (
                            professionalBreaks.map((item) => (
                              <div
                                key={item.id}
                                className="flex flex-col gap-2 rounded-lg border bg-white p-3 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <span className="text-sm">
                                  {weekdays[item.weekday]}: {trimTime(item.start_time)} - {trimTime(item.end_time)}
                                </span>
                                <Button variant="ghost" onClick={() => deactivateBreak(item.id)}>
                                  Remover
                                </Button>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div>
                          <h3 className="font-semibold text-slate-950">Bloquear uma data</h3>
                          <p className="text-sm text-muted-foreground">
                            Use para folgas, compromissos ou horários específicos indisponíveis.
                          </p>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-2">
                            <Label>Data</Label>
                            <Input
                              type="date"
                              value={blockDraft.block_date}
                              onChange={(event) =>
                                setBlockDraft((current) => ({ ...current, block_date: event.target.value }))
                              }
                            />
                          </div>
                          <label className="flex items-center gap-3 rounded-lg border bg-white p-3 text-sm sm:self-end">
                            <input
                              type="checkbox"
                              className="size-4 accent-primary"
                              checked={blockDraft.is_full_day}
                              onChange={(event) =>
                                setBlockDraft((current) => ({ ...current, is_full_day: event.target.checked }))
                              }
                            />
                            Dia inteiro
                          </label>
                          {!blockDraft.is_full_day && (
                            <>
                              <div className="space-y-2">
                                <Label>Hora inicial</Label>
                                <Input
                                  type="time"
                                  value={blockDraft.start_time}
                                  onChange={(event) =>
                                    setBlockDraft((current) => ({ ...current, start_time: event.target.value }))
                                  }
                                />
                              </div>
                              <div className="space-y-2">
                                <Label>Hora final</Label>
                                <Input
                                  type="time"
                                  value={blockDraft.end_time}
                                  onChange={(event) =>
                                    setBlockDraft((current) => ({ ...current, end_time: event.target.value }))
                                  }
                                />
                              </div>
                            </>
                          )}
                          <div className="space-y-2 sm:col-span-2">
                            <Label>Motivo opcional</Label>
                            <Textarea
                              placeholder="Ex: folga, evento externo ou compromisso."
                              value={blockDraft.reason}
                              onChange={(event) =>
                                setBlockDraft((current) => ({ ...current, reason: event.target.value }))
                              }
                            />
                          </div>
                        </div>
                        <Button onClick={addBlock} disabled={isSaving}>
                          Adicionar bloqueio
                        </Button>
                        <div className="space-y-2">
                          {professionalBlocks.length === 0 ? (
                            <p className="rounded-lg bg-secondary p-3 text-sm text-muted-foreground">
                              Nenhum bloqueio futuro cadastrado.
                            </p>
                          ) : (
                            professionalBlocks.map((item) => (
                              <div key={item.id} className="rounded-lg border bg-white p-3">
                                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                  <span className="text-sm">
                                    {item.block_date}{" "}
                                    {item.is_full_day
                                      ? "dia inteiro"
                                      : `${trimTime(item.start_time)} - ${trimTime(item.end_time)}`}
                                  </span>
                                  <Button variant="ghost" onClick={() => deactivateBlock(item.id)}>
                                    Remover
                                  </Button>
                                </div>
                                {item.reason && <p className="mt-1 text-sm text-muted-foreground">{item.reason}</p>}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
                )}

                {settingsSection === "preview" && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <CalendarCheck className="size-5 text-primary" />
                      Pré-visualizar horários disponíveis
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">
                      Veja quais horários aparecerão para o cliente em uma data específica.
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label>Serviço</Label>
                        <select
                          className="h-9 w-full rounded-lg border bg-white px-3 text-sm"
                          value={effectiveSelectedServiceId}
                          onChange={(event) => setSelectedServiceId(event.target.value)}
                        >
                          {linkedServices.map((service) => (
                            <option key={service.id} value={service.id}>
                              {service.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-2">
                        <Label>Data</Label>
                        <Input
                          type="date"
                          value={availabilityDate}
                          onChange={(event) => setAvailabilityDate(event.target.value)}
                        />
                      </div>
                    </div>
                    <Button onClick={testAvailability} disabled={isTesting || linkedServices.length === 0}>
                      <Search className="size-4" />
                      {isTesting ? "Calculando..." : "Ver horários disponíveis"}
                    </Button>
                    {linkedServices.length === 0 && (
                      <p className="text-sm text-muted-foreground">Vincule serviços a este profissional em Serviços.</p>
                    )}
                    {availabilitySlots && (
                      <div className="space-y-3 rounded-lg bg-secondary p-4">
                        <p className="text-sm text-muted-foreground">
                          Duração considerada: {durationMinutes} min. Total encontrado: {availabilitySlots.length}.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {availabilitySlots.length === 0 ? (
                            <p className="text-sm text-muted-foreground">
                              {availabilityEmptyReason || "Nenhum horário disponível."}
                            </p>
                          ) : (
                            availabilitySlots.map((slot) => (
                              <Badge key={`${slot.start_time}-${slot.end_time}`} variant="secondary">
                                {slot.start_time} - {slot.end_time}
                              </Badge>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </AdminShell>
  );
}
