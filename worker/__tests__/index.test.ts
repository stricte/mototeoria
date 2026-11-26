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
  });
});
