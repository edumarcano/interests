import {
  addPlayer,
  applyClientEvent,
  createLobbyState,
  type GameState,
  getNextAlarmMs,
  projectRoomSnapshot,
  removePlayer,
  resolveExpiredTimers,
  setPlayerConnected,
} from "@interests/v2-engine";
import {
  type ErrorCode,
  parseClientEvent,
  type RoomJoinResponse,
  type ServerMessage,
} from "@interests/v2-protocol";
import { generateSeed } from "./code";

export const CLEANUP_TTL_MS = 24 * 60 * 60 * 1000;
export const ROOM_SCHEMA_VERSION = 4;

export interface SocketAttachment {
  playerId: string;
  seatToken: string;
}

export interface RoomRecord {
  state: GameState;
  seatTokens: Record<string, string>;
  cleanupAtMs: number | null;
  lastActivityMs: number;
}

export interface GameRoomEnv {
  ALLOWED_ORIGIN?: string;
}

interface SqlExecCursor {
  toArray(): Array<Record<string, unknown>>;
}

interface RoomSqlStorage {
  exec(query: string, ...bindings: unknown[]): SqlExecCursor;
}

interface MinimalStorage {
  sql: RoomSqlStorage;
  setAlarm(scheduledTime: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}

interface MinimalSocket {
  send(message: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(attachment: unknown): void;
  deserializeAttachment(): unknown;
}

export interface MinimalDurableObjectContext {
  storage: MinimalStorage;
  acceptWebSocket(ws: MinimalSocket, tags?: string[]): void;
  getWebSockets(tag?: string): MinimalSocket[];
}

export interface WebSocketPairFactory {
  create(): { client: MinimalSocket; server: MinimalSocket };
  toResponse(client: MinimalSocket): Response;
}

const defaultWebSocketPairFactory: WebSocketPairFactory = {
  create() {
    const pair = new WebSocketPair();
    return {
      client: pair[0] as unknown as MinimalSocket,
      server: pair[1] as unknown as MinimalSocket,
    };
  },
  toResponse(client: MinimalSocket) {
    return new Response(null, {
      status: 101,
      webSocket: client as unknown as WebSocket,
    });
  },
};

function readAttachment(ws: MinimalSocket): SocketAttachment | null {
  try {
    const raw = ws.deserializeAttachment();
    if (
      typeof raw === "object" &&
      raw !== null &&
      "playerId" in raw &&
      "seatToken" in raw &&
      typeof raw.playerId === "string" &&
      typeof raw.seatToken === "string"
    ) {
      return { playerId: raw.playerId, seatToken: raw.seatToken };
    }
    return null;
  } catch {
    return null;
  }
}

function sendJson(ws: MinimalSocket, message: ServerMessage): void {
  try {
    ws.send(JSON.stringify(message));
  } catch {
    // Ignore closed sockets during broadcast; close hook reconciles state.
  }
}

export class GameRoom {
  private readonly ctx: MinimalDurableObjectContext;
  private readonly nowFn: () => number;
  private readonly idFn: () => string;
  private readonly seedFn: () => number;
  private readonly wsPairFactory: WebSocketPairFactory;
  private schemaReady = false;

  constructor(
    ctx: DurableObjectState | MinimalDurableObjectContext,
    _env?: GameRoomEnv,
    options?: {
      now?: () => number;
      createId?: () => string;
      createSeed?: () => number;
      wsPairFactory?: WebSocketPairFactory;
    },
  ) {
    this.ctx = ctx as MinimalDurableObjectContext;
    this.nowFn = options?.now ?? (() => Date.now());
    this.idFn = options?.createId ?? (() => crypto.randomUUID());
    this.seedFn = options?.createSeed ?? generateSeed;
    this.wsPairFactory = options?.wsPairFactory ?? defaultWebSocketPairFactory;
  }

  private ensureSchema(): void {
    if (this.schemaReady) return;
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS room_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        state_json TEXT NOT NULL,
        cleanup_at_ms INTEGER,
        last_activity_ms INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS seat_tokens (
        token TEXT PRIMARY KEY,
        player_id TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS room_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
    this.schemaReady = true;
  }

  private loadRoom(): RoomRecord | null {
    this.ensureSchema();
    const rows = this.ctx.storage.sql
      .exec(
        "SELECT state_json, cleanup_at_ms, last_activity_ms FROM room_state WHERE id = 1",
      )
      .toArray();
    const row = rows[0];
    if (!row || typeof row.state_json !== "string") {
      return null;
    }

    const metaRows = this.ctx.storage.sql
      .exec("SELECT value FROM room_meta WHERE key = 'schema_version'")
      .toArray();
    const version =
      metaRows[0] && typeof metaRows[0].value === "string"
        ? metaRows[0].value
        : null;
    if (version !== String(ROOM_SCHEMA_VERSION)) {
      this.wipeRoom();
      return null;
    }

    let parsed: GameState;
    try {
      parsed = JSON.parse(row.state_json) as GameState;
    } catch {
      this.wipeRoom();
      return null;
    }

    const tokenRows = this.ctx.storage.sql
      .exec("SELECT token, player_id FROM seat_tokens")
      .toArray();
    const seatTokens: Record<string, string> = {};
    for (const tokenRow of tokenRows) {
      if (
        typeof tokenRow.token === "string" &&
        typeof tokenRow.player_id === "string"
      ) {
        seatTokens[tokenRow.token] = tokenRow.player_id;
      }
    }

    return {
      state: parsed,
      seatTokens,
      cleanupAtMs:
        typeof row.cleanup_at_ms === "number" ? row.cleanup_at_ms : null,
      lastActivityMs:
        typeof row.last_activity_ms === "number"
          ? row.last_activity_ms
          : this.nowFn(),
    };
  }

  private saveRoom(record: RoomRecord): void {
    this.ensureSchema();
    this.ctx.storage.sql.exec(
      `INSERT INTO room_state (id, state_json, cleanup_at_ms, last_activity_ms)
       VALUES (1, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         state_json = excluded.state_json,
         cleanup_at_ms = excluded.cleanup_at_ms,
         last_activity_ms = excluded.last_activity_ms`,
      JSON.stringify(record.state),
      record.cleanupAtMs,
      record.lastActivityMs,
    );
    this.ctx.storage.sql.exec(
      `INSERT INTO room_meta (key, value)
       VALUES ('schema_version', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      String(ROOM_SCHEMA_VERSION),
    );
  }

  private saveSeatToken(token: string, playerId: string): void {
    this.ensureSchema();
    this.ctx.storage.sql.exec(
      `INSERT INTO seat_tokens (token, player_id)
       VALUES (?, ?)
       ON CONFLICT(token) DO UPDATE SET player_id = excluded.player_id`,
      token,
      playerId,
    );
  }

  private deleteSeatToken(token: string): void {
    this.ensureSchema();
    this.ctx.storage.sql.exec("DELETE FROM seat_tokens WHERE token = ?", token);
  }

  private wipeRoom(): void {
    this.ensureSchema();
    this.ctx.storage.sql.exec("DELETE FROM room_state");
    this.ctx.storage.sql.exec("DELETE FROM seat_tokens");
    this.ctx.storage.sql.exec("DELETE FROM room_meta");
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(1000, "Room expired");
      } catch {
        // Ignore already-closed sockets.
      }
    }
  }

  private async syncAlarm(record: RoomRecord): Promise<void> {
    const gameAlarm = getNextAlarmMs(record.state);
    const cleanupAlarm = record.cleanupAtMs;
    const candidates = [gameAlarm, cleanupAlarm].filter(
      (value): value is number => value !== null,
    );
    if (candidates.length === 0) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    const earliest = Math.min(...candidates);
    await this.ctx.storage.setAlarm(earliest);
  }

  private broadcastSnapshots(state: GameState): void {
    for (const ws of this.ctx.getWebSockets()) {
      const attachment = readAttachment(ws);
      if (!attachment) continue;
      sendJson(ws, {
        type: "SNAPSHOT",
        snapshot: projectRoomSnapshot(state, attachment.playerId),
      });
    }
  }

  private sendError(ws: MinimalSocket, code: ErrorCode, message: string): void {
    sendJson(ws, { type: "ERROR", code, message });
  }

  private async applyStateUpdate(
    record: RoomRecord,
    nextState: GameState,
    now: number,
  ): Promise<RoomRecord> {
    const isFinished = nextState.phase === "FINISHED";
    const nextCleanup = isFinished
      ? (record.cleanupAtMs ?? now + CLEANUP_TTL_MS)
      : now + CLEANUP_TTL_MS;
    const updated: RoomRecord = {
      ...record,
      state: nextState,
      lastActivityMs: now,
      cleanupAtMs: nextCleanup,
    };
    this.saveRoom(updated);
    await this.syncAlarm(updated);
    this.broadcastSnapshots(updated.state);
    return updated;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const now = this.nowFn();

    if (request.method === "POST" && url.pathname === "/init") {
      const existing = this.loadRoom();
      if (existing) {
        return new Response(JSON.stringify({ error: "ROOM_EXISTS" }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        });
      }

      const body = (await request.json()) as {
        code: string;
        displayName: string;
      };
      const playerId = this.idFn();
      const seatToken = this.idFn();
      const state = createLobbyState({
        roomCode: body.code,
        seed: this.seedFn(),
        hostPlayer: { id: playerId, name: body.displayName },
      });
      // Host is not connected via WS yet until socket opens.
      const disconnectedState = setPlayerConnected(state, playerId, false);
      const record: RoomRecord = {
        state: disconnectedState.state,
        seatTokens: { [seatToken]: playerId },
        cleanupAtMs: now + CLEANUP_TTL_MS,
        lastActivityMs: now,
      };
      this.saveRoom(record);
      this.saveSeatToken(seatToken, playerId);
      await this.syncAlarm(record);

      const response: RoomJoinResponse = {
        code: body.code,
        playerId,
        seatToken,
      };
      return new Response(JSON.stringify(response), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (request.method === "POST" && url.pathname === "/join") {
      const record = this.loadRoom();
      if (!record) {
        return new Response(JSON.stringify({ error: "ROOM_NOT_FOUND" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }
      const body = (await request.json()) as { displayName: string };
      const playerId = this.idFn();
      const added = addPlayer(record.state, {
        id: playerId,
        name: body.displayName,
      });
      if (!added.ok) {
        const status = added.error.code === "TOO_MANY_PLAYERS" ? 409 : 400;
        return new Response(
          JSON.stringify({
            error: added.error.code,
            message: added.error.message,
          }),
          {
            status,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
      const seatToken = this.idFn();
      const disconnected = setPlayerConnected(added.state, playerId, false);
      const updatedRecord: RoomRecord = {
        state: disconnected.state,
        seatTokens: { ...record.seatTokens, [seatToken]: playerId },
        cleanupAtMs: now + CLEANUP_TTL_MS,
        lastActivityMs: now,
      };
      this.saveRoom(updatedRecord);
      this.saveSeatToken(seatToken, playerId);
      await this.syncAlarm(updatedRecord);
      this.broadcastSnapshots(updatedRecord.state);

      const response: RoomJoinResponse = {
        code: record.state.code,
        playerId,
        seatToken,
      };
      return new Response(JSON.stringify(response), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (request.method === "POST" && url.pathname === "/leave") {
      const record = this.loadRoom();
      if (!record) {
        return new Response(JSON.stringify({ error: "ROOM_NOT_FOUND" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }
      const body = (await request.json()) as { seatToken?: string };
      const token =
        typeof body.seatToken === "string" ? body.seatToken.trim() : "";
      const playerId = Object.hasOwn(record.seatTokens, token)
        ? record.seatTokens[token]
        : undefined;
      if (!playerId) {
        return new Response(JSON.stringify({ error: "INVALID_TOKEN" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }

      const removed = removePlayer(record.state, playerId);
      if (!removed.ok) {
        return new Response(
          JSON.stringify({
            error: removed.error.code,
            message: removed.error.message,
          }),
          {
            status: 409,
            headers: { "Content-Type": "application/json" },
          },
        );
      }

      for (const existingWs of this.ctx.getWebSockets(playerId)) {
        try {
          existingWs.close(1000, "Left lobby");
        } catch {
          // Ignore close errors.
        }
      }

      this.deleteSeatToken(token);
      if (removed.state.players.length === 0) {
        this.wipeRoom();
        await this.ctx.storage.deleteAlarm();
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      const nextSeatTokens = { ...record.seatTokens };
      delete nextSeatTokens[token];
      const updatedRecord: RoomRecord = {
        ...record,
        seatTokens: nextSeatTokens,
      };
      await this.applyStateUpdate(updatedRecord, removed.state, now);
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (request.method === "GET" && url.pathname === "/ws") {
      const upgradeHeader = request.headers.get("Upgrade");
      if (upgradeHeader?.toLowerCase() !== "websocket") {
        return new Response("Expected Upgrade: websocket", { status: 426 });
      }
      const record = this.loadRoom();
      if (!record) {
        return new Response("Room not found", { status: 404 });
      }
      const token = url.searchParams.get("token")?.trim() ?? "";
      const playerId = Object.hasOwn(record.seatTokens, token)
        ? record.seatTokens[token]
        : undefined;
      if (!playerId) {
        return new Response("Invalid seat token", { status: 401 });
      }

      // Close stale sockets for the same player so reconnects take over cleanly.
      for (const existingWs of this.ctx.getWebSockets(playerId)) {
        try {
          existingWs.close(1000, "Replaced by newer connection");
        } catch {
          // Ignore close errors.
        }
      }

      const { client, server } = this.wsPairFactory.create();
      this.ctx.acceptWebSocket(server, [playerId]);
      const attachment: SocketAttachment = { playerId, seatToken: token };
      server.serializeAttachment(attachment);

      const reconnected = setPlayerConnected(record.state, playerId, true);
      const advanced = resolveExpiredTimers(reconnected.state, now);
      if (advanced !== record.state) {
        await this.applyStateUpdate(record, advanced, now);
      } else {
        sendJson(server, {
          type: "SNAPSHOT",
          snapshot: projectRoomSnapshot(record.state, playerId),
        });
      }

      return this.wsPairFactory.toResponse(client);
    }

    return new Response("Not found", { status: 404 });
  }

  async webSocketMessage(
    ws: WebSocket | MinimalSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    const socket = ws as MinimalSocket;
    const attachment = readAttachment(socket);
    if (!attachment) {
      this.sendError(socket, "PLAYER_NOT_FOUND", "Missing seat identity");
      return;
    }

    const record = this.loadRoom();
    if (!record) {
      this.sendError(socket, "ROOM_NOT_OPEN", "Room no longer exists");
      return;
    }

    if (typeof message !== "string") {
      this.sendError(socket, "INVALID_EVENT", "Expected JSON text frame");
      return;
    }

    let payload: unknown;
    try {
      payload = JSON.parse(message);
    } catch {
      this.sendError(socket, "INVALID_EVENT", "Malformed JSON message");
      return;
    }

    if (
      typeof payload === "object" &&
      payload !== null &&
      "type" in payload &&
      payload.type === "PING"
    ) {
      sendJson(socket, { type: "PONG", serverNowMs: this.nowFn() });
      return;
    }

    const parsed = parseClientEvent(payload);
    if (!parsed.ok) {
      this.sendError(socket, "INVALID_EVENT", parsed.message);
      return;
    }

    const now = this.nowFn();
    // Settle any overdue timer before evaluating the incoming event.
    const currentState = resolveExpiredTimers(record.state, now);
    const result = applyClientEvent(
      currentState,
      attachment.playerId,
      parsed.event,
      now,
    );

    if (!result.ok) {
      if (currentState !== record.state) {
        await this.applyStateUpdate(record, currentState, now);
      }
      this.sendError(socket, result.error.code, result.error.message);
      return;
    }

    await this.applyStateUpdate(record, result.state, now);
  }

  async webSocketClose(ws: WebSocket | MinimalSocket): Promise<void> {
    await this.handleSocketDisconnect(ws as MinimalSocket);
  }

  async webSocketError(ws: WebSocket | MinimalSocket): Promise<void> {
    await this.handleSocketDisconnect(ws as MinimalSocket);
  }

  private async handleSocketDisconnect(socket: MinimalSocket): Promise<void> {
    const attachment = readAttachment(socket);
    if (!attachment) return;

    const record = this.loadRoom();
    if (!record) return;

    const remaining = this.ctx
      .getWebSockets(attachment.playerId)
      .filter((candidate) => candidate !== socket);
    if (remaining.length > 0) {
      return;
    }

    const updated = setPlayerConnected(
      record.state,
      attachment.playerId,
      false,
    );
    if (updated.ok && updated.state !== record.state) {
      await this.applyStateUpdate(record, updated.state, this.nowFn());
    }
  }

  async alarm(): Promise<void> {
    const record = this.loadRoom();
    if (!record) {
      await this.ctx.storage.deleteAlarm();
      return;
    }

    const now = this.nowFn();
    const gameAlarm = getNextAlarmMs(record.state);
    if (gameAlarm !== null && now >= gameAlarm) {
      const advanced = resolveExpiredTimers(record.state, now);
      if (advanced !== record.state) {
        await this.applyStateUpdate(record, advanced, now);
        return;
      }
    }

    if (record.cleanupAtMs !== null && now >= record.cleanupAtMs) {
      const hasConnected = this.ctx.getWebSockets().length > 0;
      if (record.state.phase === "FINISHED" || !hasConnected) {
        this.wipeRoom();
        await this.ctx.storage.deleteAlarm();
        return;
      }
      const extended: RoomRecord = {
        ...record,
        cleanupAtMs: now + CLEANUP_TTL_MS,
      };
      this.saveRoom(extended);
      await this.syncAlarm(extended);
      return;
    }

    await this.syncAlarm(record);
  }
}
