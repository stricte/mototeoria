import { describe, expect, it, vi } from "vitest";
import worker, { type Env } from "../index";

describe("Worker disabled /media/* route", () => {
  const createEnv = (): Env => ({
    ASSETS: { fetch: vi.fn() } as unknown as Fetcher,
  });

  it("returns 404 with security headers for /media/* without falling back to SPA assets", async () => {
    const env = createEnv();

    const response = await worker.fetch(
      new Request("https://mototeoria.softica.pl/media/6c42e4216527439c.mp4"),
      env
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });
});

describe("Worker /polityka-prywatnosci", () => {
  const createEnv = (): Env => ({
    ASSETS: { fetch: vi.fn() } as unknown as Fetcher,
  });

  it("serves Polish privacy policy HTML with security headers and required Google Play disclosures", async () => {
    const env = createEnv();

    for (const path of ["/polityka-prywatnosci", "/polityka-prywatnosci/"]) {
      const response = await worker.fetch(
        new Request(`https://mototeoria.softica.pl${path}`),
        env
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
      expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(response.headers.get("X-Frame-Options")).toBe("DENY");
      expect(response.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
      expect(response.headers.get("Permissions-Policy")).toContain("camera=()");
      expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
      expect(response.headers.get("Content-Security-Policy")).toContain("default-src 'none'");

      const html = await response.text();
      expect(html).toContain("MotoTeoria");
      expect(html).toContain("pl.softica.mototeoria");
      expect(html).toContain("mototeoria-media.softica.pl");
      expect(html).toContain("https://www.gov.pl/web/infrastruktura/prawo-jazdy");
      expect(html).toContain("nieoficjalną aplikacją edukacyjną");
      expect(html).toContain("Cloudflare");
      expect(html).toContain("Android Vitals");
    }

    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });

  it("supports HEAD and rejects POST on /polityka-prywatnosci", async () => {
    const env = createEnv();

    const headRes = await worker.fetch(
      new Request("https://mototeoria.softica.pl/polityka-prywatnosci", { method: "HEAD" }),
      env
    );
    expect(headRes.status).toBe(200);
    expect(headRes.headers.get("X-Frame-Options")).toBe("DENY");
    expect(await headRes.text()).toBe("");

    const postRes = await worker.fetch(
      new Request("https://mototeoria.softica.pl/polityka-prywatnosci", { method: "POST" }),
      env
    );
    expect(postRes.status).toBe(405);
    expect(postRes.headers.get("Allow")).toBe("GET, HEAD");
    expect(postRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});
