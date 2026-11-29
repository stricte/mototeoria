import { formatQuestionPath, resolveMediaUrlWithBase } from "../../../shared/catalog-core";

export const APP_DISPLAY_NAME = "MotoTeoria";
export const APP_PACKAGE_ID = "pl.softica.mototeoria";
export const WEB_APP_BASE_URL = "https://mototeoria.softica.pl";
export const DEFAULT_MEDIA_BASE_URL = "https://mototeoria-media.softica.pl";
export const PRIVACY_POLICY_URL = `${WEB_APP_BASE_URL}/polityka-prywatnosci`;
export const OFFICIAL_SOURCE_URL = "https://www.gov.pl/web/infrastruktura/prawo-jazdy";

export function getMediaBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_MEDIA_BASE_URL?.trim();
  if (!configured) return DEFAULT_MEDIA_BASE_URL;
  try {
    const parsed = new URL(configured);
    if (parsed.protocol === "https:") {
      return configured;
    }
  } catch {
    // Invalid URL falls back to default HTTPS CDN
  }
  return DEFAULT_MEDIA_BASE_URL;
}

export function resolveMobileMediaUrl(mediaPath: string | null): string | null {
  return resolveMediaUrlWithBase(mediaPath, getMediaBaseUrl());
}

export function buildQuestionShareUrl(questionId: string): string {
  return `${WEB_APP_BASE_URL}${formatQuestionPath(questionId)}`;
}
