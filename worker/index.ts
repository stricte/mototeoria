import { PRIVACY_POLICY_HTML } from "./privacy-policy";

export interface Env {
  ASSETS: Fetcher;
}

const PRIVACY_POLICY_PATHS = new Set(["/polityka-prywatnosci", "/polityka-prywatnosci/"]);

const BASE_SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
};

const PRIVACY_POLICY_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

function handlePrivacyPolicyRequest(request: Request): Response {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: {
        ...BASE_SECURITY_HEADERS,
        Allow: "GET, HEAD",
      },
    });
  }

  const headers = new Headers({
    ...BASE_SECURITY_HEADERS,
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=3600",
    "Content-Security-Policy": PRIVACY_POLICY_CSP,
  });

  if (request.method === "HEAD") {
    return new Response(null, { status: 200, headers });
  }

  return new Response(PRIVACY_POLICY_HTML, { status: 200, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/media/")) {
      return new Response("Not Found", {
        status: 404,
        headers: BASE_SECURITY_HEADERS,
      });
    }

    if (PRIVACY_POLICY_PATHS.has(url.pathname)) {
      return handlePrivacyPolicyRequest(request);
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
