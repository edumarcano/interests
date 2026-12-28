import type { RoomJoinResponse } from "@interests/v2-protocol";

export interface StoredSession {
  code: string;
  playerId: string;
  seatToken: string;
  displayName: string;
}

const SESSION_STORAGE_KEY = "interests.v2.session";

export function getApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL ?? "").trim();
  return configured.replace(/\/+$/, "");
}

export function buildWebSocketUrl(code: string, seatToken: string): string {
  const base = getApiBaseUrl();
  const path = `/api/rooms/${encodeURIComponent(code)}/ws?token=${encodeURIComponent(seatToken)}`;
  if (base) {
    const wsBase = base.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:");
    return `${wsBase}${path}`;
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}${path}`;
}

export function loadStoredSession(): StoredSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed.code === "string" &&
      typeof parsed.playerId === "string" &&
      typeof parsed.seatToken === "string" &&
      typeof parsed.displayName === "string"
    ) {
      return {
        code: parsed.code,
        playerId: parsed.playerId,
        seatToken: parsed.seatToken,
        displayName: parsed.displayName,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: StoredSession): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors.
  }
}

export function clearStoredSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      message?: string;
      error?: string;
    };
    return body.message ?? body.error ?? `Request failed (${response.status})`;
  } catch {
    return `Request failed (${response.status})`;
  }
}

export async function createRoom(
  displayName: string,
): Promise<RoomJoinResponse> {
  const response = await fetch(`${getApiBaseUrl()}/api/rooms`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ displayName: displayName.trim() }),
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }
  return (await response.json()) as RoomJoinResponse;
}

export async function joinRoom(
  code: string,
  displayName: string,
): Promise<RoomJoinResponse> {
  const normalized = code.trim().toUpperCase();
  const response = await fetch(
    `${getApiBaseUrl()}/api/rooms/${encodeURIComponent(normalized)}/join`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ displayName: displayName.trim() }),
    },
  );
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }
  return (await response.json()) as RoomJoinResponse;
}

export async function leaveRoom(
  code: string,
  seatToken: string,
): Promise<void> {
  try {
    await fetch(
      `${getApiBaseUrl()}/api/rooms/${encodeURIComponent(code.trim().toUpperCase())}/leave`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatToken }),
      },
    );
  } catch {
    // Best-effort cleanup when leaving lobby.
  }
}
