import type { AttendanceLocationRecord, BookingSettingsRecord } from "@/lib/business/types";

export type AttendanceFormat = "in_person" | "online";

export type AttendanceChoice = {
  key: string;
  format: AttendanceFormat;
  locationId: string | null;
  title: string;
  description: string;
};

type BusinessFallback = {
  name?: string | null;
  address?: string | null;
};

export function buildAttendanceChoices({
  setting,
  locations,
  business,
}: {
  setting?: Pick<BookingSettingsRecord, "attendance_mode" | "online_meeting_note"> | null;
  locations: AttendanceLocationRecord[];
  business?: BusinessFallback;
}): AttendanceChoice[] {
  const mode = setting?.attendance_mode ?? "in_person";
  const allowsInPerson = mode === "in_person" || mode === "hybrid";
  const allowsOnline = mode === "online" || mode === "hybrid";
  const sortedLocations = [...locations]
    .filter((location) => location.is_active)
    .sort((a, b) => {
      if (a.is_primary !== b.is_primary) {
        return a.is_primary ? -1 : 1;
      }

      return a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at);
    });
  const choices: AttendanceChoice[] = [];

  if (allowsInPerson) {
    if (sortedLocations.length > 0) {
      sortedLocations.forEach((location) => {
        choices.push({
          key: `location:${location.id}`,
          format: "in_person",
          locationId: location.id,
          title: location.name,
          description: location.address || "Atendimento presencial.",
        });
      });
    } else {
      choices.push({
        key: "in_person:fallback",
        format: "in_person",
        locationId: null,
        title: business?.address ? "Endereço do estabelecimento" : "Atendimento presencial",
        description: business?.address || "O local será confirmado pelo profissional.",
      });
    }
  }

  if (allowsOnline) {
    choices.push({
      key: "online",
      format: "online",
      locationId: null,
      title: "Online",
      description: setting?.online_meeting_note?.trim() || "As informações de acesso serão enviadas pelo profissional.",
    });
  }

  return choices;
}

export function getAttendanceChoiceValue(format: AttendanceFormat, locationId?: string | null) {
  return format === "online" ? "online" : `location:${locationId ?? "fallback"}`;
}

