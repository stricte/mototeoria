import { describe, expect, it, vi } from "vitest";
import worker, { parseR2Range, type Env } from "../index";

describe("parseR2Range", () => {
  it("handles workerd R2Range with suffix: undefined alongside offset and length", () => {
    const range = { offset: 0, length: 1024, suffix: undefined } as unknown as R2Range;
    expect(parseR2Range(range, 3271963)).toEqual({ offset: 0, length: 1024 });
  });

  it("handles open-ended range (bytes=0-) with length: undefined and suffix: undefined", () => {
    const range = { offset: 0, length: undefined, suffix: undefined } as unknown as R2Range;
    expect(parseR2Range(range, 3271963)).toEqual({ offset: 0, length: 3271963 });
  });

  it("handles suffix ranges (bytes=-512)", () => {
    const range = { suffix: 512 } as R2Range;
    expect(parseR2Range(range, 3271963)).toEqual({ offset: 3271451, length: 512 });
  });

  it("returns null for out-of-bounds offsets and invalid sizes", () => {
    expect(parseR2Range({ offset: 3271963, length: 10 }, 3271963)).toBeNull();
    expect(parseR2Range({ offset: -1, length: 10 }, 3271963)).toBeNull();
    expect(parseR2Range({ suffix: 0 }, 3271963)).toBeNull();
    expect(parseR2Range({ offset: 0, length: 10 }, 0)).toBeNull();
  });
});

describe("Worker /media/* Range responses", () => {
  it("returns HTTP 206 with valid numeric Content-Range when R2 returns suffix: undefined", async () => {
    const chunk = new Uint8Array(1024).fill(7);
    const mockBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(chunk);
        controller.close();
      },
    });

    const getMock = vi.fn().mockResolvedValue({
      key: "media/6c42e4216527439c.mp4",
      size: 3271963,
      httpEtag: '"e867e6122ab16c66f1977c8623e5ed6a"',
      httpMetadata: { contentType: "video/mp4" },
      range: { offset: 0, length: 1024, suffix: undefined },
      body: mockBody,
    });

    const env = {
      MEDIA_BUCKET: {
        get: getMock,
      } as unknown as R2Bucket,
      ASSETS: {
        fetch: vi.fn(),
      } as unknown as Fetcher,
    } satisfies Env;

    const request = new Request(
      "https://prawo-jazdy-a.kartofel.workers.dev/media/6c42e4216527439c.mp4",
      {
        headers: { Range: "bytes=0-1023" },
      }
    );

    const response = await worker.fetch(request, env);

    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toBe("bytes 0-1023/3271963");
    expect(response.headers.get("Content-Length")).toBe("1024");
    expect(response.headers.get("Accept-Ranges")).toBe("bytes");
    expect(response.headers.get("Content-Type")).toBe("video/mp4");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(response.headers.get("Access-Control-Expose-Headers")).toContain("Content-Range");
  });

  it("handles OPTIONS CORS preflight for /media/* without touching R2", async () => {
    const getMock = vi.fn();
    const headMock = vi.fn();
    const env = {
      MEDIA_BUCKET: {
        get: getMock,
        head: headMock,
      } as unknown as R2Bucket,
      ASSETS: {
        fetch: vi.fn(),
      } as unknown as Fetcher,
    } satisfies Env;

    const request = new Request(
      "https://mototeoria.softica.pl/media/6c42e4216527439c.mp4",
      { method: "OPTIONS" }
    );

    const response = await worker.fetch(request, env);

    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(response.headers.get("Access-Control-Allow-Methods")).toBe("GET, HEAD, OPTIONS");
    expect(response.headers.get("Access-Control-Allow-Headers")).toContain("Range");
    expect(getMock).not.toHaveBeenCalled();
    expect(headMock).not.toHaveBeenCalled();
  });

  it("includes CORS headers on 404 responses for invalid media keys", async () => {
    const env = {
      MEDIA_BUCKET: {} as unknown as R2Bucket,
      ASSETS: { fetch: vi.fn() } as unknown as Fetcher,
    } satisfies Env;

    const response = await worker.fetch(
      new Request("https://mototeoria.softica.pl/media/not-a-valid-key.txt"),
      env
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });
});

describe("Worker /polityka-prywatnosci", () => {
  const createEnv = (): Env => ({
    MEDIA_BUCKET: {} as unknown as R2Bucket,
    ASSETS: { fetch: vi.fn() } as unknown as Fetcher,
  });

  it("serves Polish privacy policy HTML with required Google Play disclosures", async () => {
    const env = createEnv();

    for (const path of ["/polityka-prywatnosci", "/polityka-prywatnosci/"]) {
      const response = await worker.fetch(
        new Request(`https://mototeoria.softica.pl${path}`),
        env
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
      expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");

      const html = await response.text();
      expect(html).toContain("MotoTeoria");
      expect(html).toContain("pl.softica.mototeoria");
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
    expect(await headRes.text()).toBe("");

    const postRes = await worker.fetch(
      new Request("https://mototeoria.softica.pl/polityka-prywatnosci", { method: "POST" }),
      env
    );
    expect(postRes.status).toBe(405);
    expect(postRes.headers.get("Allow")).toBe("GET, HEAD");
  });
});
