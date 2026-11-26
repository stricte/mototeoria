export interface Env {
  ASSETS: Fetcher;
  MEDIA_BUCKET: R2Bucket;
}

const MEDIA_KEY_PATTERN = /^media\/[a-f0-9]+\.(mp4|jpg)$/;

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
  const headers = new Headers();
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

async function handleMediaRequest(request: Request, env: Env, key: string): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { Allow: "GET, HEAD" },
    });
  }

  if (!MEDIA_KEY_PATTERN.test(key)) {
    return new Response("Not Found", { status: 404 });
  }

  if (request.method === "HEAD") {
    const headObj = await env.MEDIA_BUCKET.head(key);
    if (!headObj) {
      return new Response("Not Found", { status: 404 });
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
    return new Response("Range Not Satisfiable", {
      status: 416,
      headers: { "Content-Range": `bytes */${totalSize}` },
    });
  }

  if (!object) {
    return new Response("Not Found", { status: 404 });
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

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
