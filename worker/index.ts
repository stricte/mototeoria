import { PRIVACY_POLICY_HTML } from "./privacy-policy";

export interface Env {
  ASSETS: Fetcher;
  MEDIA_BUCKET: R2Bucket;
}

const MEDIA_KEY_PATTERN = /^media\/[a-f0-9]+\.(mp4|jpg)$/;
const PRIVACY_POLICY_PATHS = new Set(["/polityka-prywatnosci", "/polityka-prywatnosci/"]);

const MEDIA_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Expose-Headers": "Content-Range, Content-Length, Accept-Ranges, ETag",
};

function applyMediaCorsHeaders(headers: Headers): Headers {
  for (const [name, value] of Object.entries(MEDIA_CORS_HEADERS)) {
    headers.set(name, value);
  }
  return headers;
}

function getContentType(key: string): string {
  return key.endsWith(".mp4") ? "video/mp4" : "image/jpeg";
}

export function parseR2Range(
  range: R2Range | undefined,
  totalSize: number
): { offset: number; length: number } | null {
  if (!range || totalSize <= 0) return null;
  const r = range as { offset?: number; length?: number; suffix?: number };
  if (typeof r.suffix === "number" && Number.isFinite(r.suffix)) {
    const length = Math.min(Math.max(0, r.suffix), totalSize);
    if (length <= 0) return null;
    return { offset: totalSize - length, length };
  }
  const offset = typeof r.offset === "number" && Number.isFinite(r.offset) ? r.offset : 0;
  if (offset < 0 || offset >= totalSize) return null;
  const maxLen = totalSize - offset;
  const length =
    typeof r.length === "number" && Number.isFinite(r.length)
      ? Math.min(r.length, maxLen)
      : maxLen;
  if (length <= 0) return null;
  return { offset, length };
}

function buildMediaHeaders(key: string, object: R2Object): Headers {
  const headers = applyMediaCorsHeaders(new Headers());
  headers.set("Content-Type", object.httpMetadata?.contentType ?? getContentType(key));
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  if (object.httpEtag) {
    headers.set("ETag", object.httpEtag);
  }
  return headers;
}

function matchesIfNoneMatch(request: Request, httpEtag: string | undefined): boolean {
  if (!httpEtag) return false;
  const header = request.headers.get("If-None-Match");
  if (!header) return false;
  const normalizedEtag = httpEtag.replace(/^W\//, "");
  return header
    .split(",")
    .map((part) => part.trim().replace(/^W\//, ""))
    .some((part) => part === "*" || part === normalizedEtag);
}

function handlePrivacyPolicyRequest(request: Request): Response {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { Allow: "GET, HEAD" },
    });
  }

  const headers = new Headers({
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  });

  if (request.method === "HEAD") {
    return new Response(null, { status: 200, headers });
  }

  return new Response(PRIVACY_POLICY_HTML, { status: 200, headers });
}

async function handleMediaRequest(request: Request, env: Env, key: string): Promise<Response> {
  if (request.method === "OPTIONS") {
    const headers = applyMediaCorsHeaders(new Headers());
    headers.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Range, If-None-Match");
    headers.set("Access-Control-Max-Age", "86400");
    return new Response(null, { status: 204, headers });
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    const headers = applyMediaCorsHeaders(new Headers({ Allow: "GET, HEAD, OPTIONS" }));
    return new Response("Method Not Allowed", {
      status: 405,
      headers,
    });
  }

  if (!MEDIA_KEY_PATTERN.test(key)) {
    return new Response("Not Found", {
      status: 404,
      headers: applyMediaCorsHeaders(new Headers()),
    });
  }

  if (request.method === "HEAD") {
    const headObj = await env.MEDIA_BUCKET.head(key);
    if (!headObj) {
      return new Response("Not Found", {
        status: 404,
        headers: applyMediaCorsHeaders(new Headers()),
      });
    }
    if (matchesIfNoneMatch(request, headObj.httpEtag)) {
      return new Response(null, { status: 304, headers: buildMediaHeaders(key, headObj) });
    }
    const headers = buildMediaHeaders(key, headObj);
    headers.set("Content-Length", String(headObj.size));
    return new Response(null, { status: 200, headers });
  }

  const hasRangeHeader = request.headers.has("Range");
  let object: R2ObjectBody | null;

  try {
    object = await env.MEDIA_BUCKET.get(
      key,
      hasRangeHeader ? { range: request.headers } : undefined
    );
  } catch {
    const headObj = await env.MEDIA_BUCKET.head(key);
    const totalSize = headObj ? headObj.size : "*";
    const headers = applyMediaCorsHeaders(
      new Headers({ "Content-Range": `bytes */${totalSize}` })
    );
    return new Response("Range Not Satisfiable", {
      status: 416,
      headers,
    });
  }

  if (!object) {
    return new Response("Not Found", {
      status: 404,
      headers: applyMediaCorsHeaders(new Headers()),
    });
  }

  if (!hasRangeHeader && matchesIfNoneMatch(request, object.httpEtag)) {
    object.body.cancel().catch(() => {});
    return new Response(null, { status: 304, headers: buildMediaHeaders(key, object) });
  }

  const headers = buildMediaHeaders(key, object);

  if (hasRangeHeader) {
    const resolved = parseR2Range(object.range, object.size);
    if (resolved) {
      const start = resolved.offset;
      const end = resolved.offset + resolved.length - 1;
      headers.set("Content-Range", `bytes ${start}-${end}/${object.size}`);
      headers.set("Content-Length", String(resolved.length));
      return new Response(object.body, { status: 206, headers });
    }
  }

  headers.set("Content-Length", String(object.size));
  return new Response(object.body, { status: 200, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/media/")) {
      const key = url.pathname.slice(1);
      return handleMediaRequest(request, env, key);
    }

    if (PRIVACY_POLICY_PATHS.has(url.pathname)) {
      return handlePrivacyPolicyRequest(request);
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
