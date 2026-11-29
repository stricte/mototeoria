import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_MEDIA_BASE_URL, getMediaBaseUrl, resolveMobileMediaUrl } from "../config";

describe("mobile config HTTPS media enforcement", () => {
  const originalEnv = process.env.EXPO_PUBLIC_MEDIA_BASE_URL;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.EXPO_PUBLIC_MEDIA_BASE_URL;
    } else {
      process.env.EXPO_PUBLIC_MEDIA_BASE_URL = originalEnv;
    }
  });

  it("returns default HTTPS CDN URL when env var is unset or empty", () => {
    delete process.env.EXPO_PUBLIC_MEDIA_BASE_URL;
    expect(getMediaBaseUrl()).toBe(DEFAULT_MEDIA_BASE_URL);

    process.env.EXPO_PUBLIC_MEDIA_BASE_URL = "   ";
    expect(getMediaBaseUrl()).toBe(DEFAULT_MEDIA_BASE_URL);
  });

  it("accepts valid https:// media base URLs", () => {
    process.env.EXPO_PUBLIC_MEDIA_BASE_URL = "https://cdn.example.com";
    expect(getMediaBaseUrl()).toBe("https://cdn.example.com");
    expect(resolveMobileMediaUrl("media/abc.mp4")).toBe("https://cdn.example.com/media/abc.mp4");
  });

  it("rejects cleartext http:// and malformed URLs by falling back to default HTTPS CDN", () => {
    process.env.EXPO_PUBLIC_MEDIA_BASE_URL = "http://insecure.example.com";
    expect(getMediaBaseUrl()).toBe(DEFAULT_MEDIA_BASE_URL);

    process.env.EXPO_PUBLIC_MEDIA_BASE_URL = "javascript:alert(1)";
    expect(getMediaBaseUrl()).toBe(DEFAULT_MEDIA_BASE_URL);

    process.env.EXPO_PUBLIC_MEDIA_BASE_URL = "not a url";
    expect(getMediaBaseUrl()).toBe(DEFAULT_MEDIA_BASE_URL);
  });
});
