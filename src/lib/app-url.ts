const officialProductionUrl = "https://agenda.mirevadesign.com.br";

export function getPublicAppUrl() {
  const configuredUrl = normalizeAppUrl(process.env.NEXT_PUBLIC_APP_URL);

  if (configuredUrl) {
    return configuredUrl;
  }

  if (typeof window !== "undefined") {
    const origin = window.location.origin;

    if (origin.includes("mireva-agenda.vercel.app")) {
      return officialProductionUrl;
    }

    return origin.replace(/\/+$/, "");
  }

  return officialProductionUrl;
}

export function buildAppUrl(path = "/") {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${getPublicAppUrl()}${normalizedPath}`;
}

function normalizeAppUrl(value: string | undefined) {
  const trimmed = value?.trim().replace(/\/+$/, "");

  if (!trimmed) {
    return "";
  }

  try {
    const url = new URL(trimmed);
    return url.origin;
  } catch {
    return "";
  }
}
