import {
  CREATE_ROOM_REQUEST_SCHEMA,
  JOIN_ROOM_REQUEST_SCHEMA,
  PROTOCOL_VERSION,
} from "@interests/v2-protocol";
import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from "./code";
import { getCorsHeaders, isOriginAllowed, jsonResponse } from "./cors";
import { GameRoom, type GameRoomEnv } from "./gameRoom";

export { GameRoom };

export interface Env extends GameRoomEnv {
  GAME_ROOM: DurableObjectNamespace;
}

const MAX_ROOM_CODE_ATTEMPTS = 10;

async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function safeDecodeRoomCode(raw: string): string | null {
  try {
    return normalizeRoomCode(decodeURIComponent(raw));
  } catch {
    return null;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = getCorsHeaders(request, env.ALLOWED_ORIGIN);
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      if (!isOriginAllowed(request, env.ALLOWED_ORIGIN)) {
        return new Response(null, { status: 403, headers: cors });
      }
      return new Response(null, { status: 204, headers: cors });
    }

    if (request.method === "GET" && url.pathname === "/api/health") {
      return jsonResponse(
        {
          ok: true,
          service: "interests-v2-worker",
          protocolVersion: PROTOCOL_VERSION,
        },
        200,
        cors,
      );
    }

    if (request.method === "POST" && url.pathname === "/api/rooms") {
      if (!isOriginAllowed(request, env.ALLOWED_ORIGIN)) {
        return jsonResponse(
          {
            error: "FORBIDDEN_ORIGIN",
            message: "Origin not allowed. Open the app at its production URL.",
          },
          403,
          cors,
        );
      }
      const parsed = CREATE_ROOM_REQUEST_SCHEMA.safeParse(
        await readJsonBody(request),
      );
      if (!parsed.success) {
        return jsonResponse(
          {
            error: "INVALID_NAME",
            message: "Display name is required (1–24 chars)",
          },
          400,
          cors,
        );
      }

      for (let attempt = 0; attempt < MAX_ROOM_CODE_ATTEMPTS; attempt += 1) {
        const code = generateRoomCode();
        const id = env.GAME_ROOM.idFromName(code);
        const stub = env.GAME_ROOM.get(id);
        const initResponse = await stub.fetch("https://room.internal/init", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code,
            displayName: parsed.data.displayName,
          }),
        });

        if (initResponse.status === 409) {
          continue;
        }
        const data = await initResponse.json();
        return jsonResponse(data, initResponse.status, cors);
      }

      return jsonResponse(
        {
          error: "CODE_ALLOCATION_FAILED",
          message: "Unable to allocate unique room code",
        },
        503,
        cors,
      );
    }

    const joinMatch = /^\/api\/rooms\/([^/]+)\/join$/.exec(url.pathname);
    if (request.method === "POST" && joinMatch?.[1]) {
      if (!isOriginAllowed(request, env.ALLOWED_ORIGIN)) {
        return jsonResponse(
          {
            error: "FORBIDDEN_ORIGIN",
            message: "Origin not allowed. Open the app at its production URL.",
          },
          403,
          cors,
        );
      }
      const code = safeDecodeRoomCode(joinMatch[1]);
      if (!code || !isValidRoomCode(code)) {
        return jsonResponse(
          {
            error: "INVALID_ROOM_CODE",
            message: "Room code must be 4 valid characters",
          },
          400,
          cors,
        );
      }

      const parsed = JOIN_ROOM_REQUEST_SCHEMA.safeParse(
        await readJsonBody(request),
      );
      if (!parsed.success) {
        return jsonResponse(
          {
            error: "INVALID_NAME",
            message: "Display name is required (1–24 chars)",
          },
          400,
          cors,
        );
      }

      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(code));
      const joinResponse = await stub.fetch("https://room.internal/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: parsed.data.displayName }),
      });
      const data = await joinResponse.json();
      return jsonResponse(data, joinResponse.status, cors);
    }

    const leaveMatch = /^\/api\/rooms\/([^/]+)\/leave$/.exec(url.pathname);
    if (request.method === "POST" && leaveMatch?.[1]) {
      if (!isOriginAllowed(request, env.ALLOWED_ORIGIN)) {
        return jsonResponse(
          {
            error: "FORBIDDEN_ORIGIN",
            message: "Origin not allowed. Open the app at its production URL.",
          },
          403,
          cors,
        );
      }
      const code = safeDecodeRoomCode(leaveMatch[1]);
      if (!code || !isValidRoomCode(code)) {
        return jsonResponse(
          {
            error: "INVALID_ROOM_CODE",
            message: "Room code must be 4 valid characters",
          },
          400,
          cors,
        );
      }
      const body = (await readJsonBody(request)) as {
        seatToken?: unknown;
      } | null;
      const seatToken =
        typeof body?.seatToken === "string" ? body.seatToken.trim() : "";
      if (!seatToken) {
        return jsonResponse(
          { error: "INVALID_TOKEN", message: "Missing seat token" },
          401,
          cors,
        );
      }
      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(code));
      const leaveResponse = await stub.fetch("https://room.internal/leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatToken }),
      });
      const data = await leaveResponse.json();
      return jsonResponse(data, leaveResponse.status, cors);
    }

    const wsMatch = /^\/api\/rooms\/([^/]+)\/ws$/.exec(url.pathname);
    if (request.method === "GET" && wsMatch?.[1]) {
      if (!isOriginAllowed(request, env.ALLOWED_ORIGIN)) {
        return new Response("Forbidden origin", { status: 403, headers: cors });
      }
      const code = safeDecodeRoomCode(wsMatch[1]);
      if (!code || !isValidRoomCode(code)) {
        return new Response("Invalid room code", {
          status: 400,
          headers: cors,
        });
      }
      const token = url.searchParams.get("token")?.trim() ?? "";
      if (!token) {
        return new Response("Missing seat token", {
          status: 401,
          headers: cors,
        });
      }

      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(code));
      const forwardUrl = new URL("https://room.internal/ws");
      forwardUrl.searchParams.set("token", token);
      return stub.fetch(
        new Request(forwardUrl.toString(), {
          method: "GET",
          headers: request.headers,
        }),
      );
    }

    return jsonResponse(
      { error: "NOT_FOUND", message: "Route not found" },
      404,
      cors,
    );
  },
};
