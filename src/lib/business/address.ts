import { onlyDigits } from "@/lib/formatters";

export type BusinessAddressFields = {
  postal_code?: string | null;
  street?: string | null;
  number?: string | null;
  complement?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  state?: string | null;
};

export function normalizeAddressField(value: string | null | undefined, maxLength = 120) {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

export function normalizePostalCode(value: string | null | undefined) {
  const digits = onlyDigits(value).slice(0, 8);
  return digits.length === 8 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : null;
}

export function normalizeState(value: string | null | undefined) {
  const normalized = value?.trim().toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2);
  return normalized?.length === 2 ? normalized : null;
}

export function buildBusinessAddress(fields: BusinessAddressFields) {
  const streetLine = [fields.street, fields.number].map((item) => item?.trim()).filter(Boolean).join(", ");
  const complement = fields.complement?.trim();
  const neighborhood = fields.neighborhood?.trim();
  const cityState = [fields.city, fields.state].map((item) => item?.trim()).filter(Boolean).join(" - ");
  const postalCode = fields.postal_code?.trim();

  return [streetLine, complement, neighborhood, cityState, postalCode ? `CEP ${postalCode}` : ""]
    .filter(Boolean)
    .join(" - ")
    .slice(0, 180);
}
