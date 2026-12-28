export function isOriginAllowed(
  request: Request,
  allowedOriginConfig: string | undefined,
): boolean {
  const origin = request.headers.get("Origin");
  const config = (allowedOriginConfig ?? "*").trim();
  if (config === "*" || !origin) {
    return true;
  }
  const allowedList = config
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  return allowedList.includes(origin);
}

export function getCorsHeaders(
  request: Request,
  allowedOriginConfig: string | undefined,
): Record<string, string> {
  const origin = request.headers.get("Origin");
  const config = (allowedOriginConfig ?? "*").trim();

  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };

  if (config === "*") {
    headers["Access-Control-Allow-Origin"] = origin ?? "*";
    return headers;
  }

  const allowedList = config
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  if (origin && allowedList.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  return headers;
}

export function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...corsHeaders,
    },
  });
}
