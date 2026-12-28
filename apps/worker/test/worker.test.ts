import {
  PROTOCOL_VERSION,
  type RoomJoinResponse,
  type ServerMessage,
} from "@interests/v2-protocol";
import {
  AUCTION_ANTI_SNIPE_WINDOW_MS,
  AUCTION_DURATION_MS,
  ROUND_SLIP_DURATION_MS,
  TURN_AFK_TIMEOUT_MS,
} from "@interests/v2-rules";
import { describe, expect, it } from "vitest";
import {
  generateRoomCode,
  isValidRoomCode,
  ROOM_CODE_ALPHABET,
} from "../src/code";
import {
  CLEANUP_TTL_MS,
  GameRoom,
  type MinimalDurableObjectContext,
  ROOM_SCHEMA_VERSION,
  type WebSocketPairFactory,
} from "../src/gameRoom";
import worker, { type Env } from "../src/index";

class FakeSocket {
  readonly sent: string[] = [];
  closed = false;
  closeCode: number | undefined;
  closeReason: string | undefined;
  private attachment: unknown = null;

  send(message: string): void {
    this.sent.push(message);
  }

  close(code?: number, reason?: string): void {
    this.closed = true;
    this.closeCode = code;
    this.closeReason = reason;
  }

  serializeAttachment(attachment: unknown): void {
    this.attachment = structuredClone(attachment);
  }

  deserializeAttachment(): unknown {
    return this.attachment;
  }

  lastMessage(): ServerMessage | undefined {
    const raw = this.sent[this.sent.length - 1];
    return raw ? (JSON.parse(raw) as ServerMessage) : undefined;
  }
}

class FakeRoomSql {
  roomStateRow: {
    state_json: string;
    cleanup_at_ms: number | null;
    last_activity_ms: number;
  } | null = null;
  readonly seatTokens = new Map<string, string>();
  readonly roomMeta = new Map<string, string>();

  exec(query: string, ...bindings: unknown[]) {
    const normalized = query.trim().replace(/\s+/g, " ");
    if (normalized.startsWith("CREATE TABLE")) {
      return { toArray: () => [] };
    }
    if (normalized.startsWith("SELECT state_json")) {
      return {
        toArray: () => (this.roomStateRow ? [this.roomStateRow] : []),
      };
    }
    if (normalized.startsWith("SELECT value FROM room_meta")) {
      const val = this.roomMeta.get("schema_version");
      return {
        toArray: () => (val !== undefined ? [{ value: val }] : []),
      };
    }
    if (normalized.startsWith("SELECT token, player_id")) {
      return {
        toArray: () =>
          Array.from(this.seatTokens.entries()).map(([token, player_id]) => ({
            token,
            player_id,
          })),
      };
    }
    if (normalized.startsWith("INSERT INTO room_state")) {
      this.roomStateRow = {
        state_json: bindings[0] as string,
        cleanup_at_ms: (bindings[1] as number | null) ?? null,
        last_activity_ms: bindings[2] as number,
      };
      return { toArray: () => [] };
    }
    if (normalized.startsWith("INSERT INTO room_meta")) {
      this.roomMeta.set("schema_version", bindings[0] as string);
      return { toArray: () => [] };
    }
    if (normalized.startsWith("INSERT INTO seat_tokens")) {
      this.seatTokens.set(bindings[0] as string, bindings[1] as string);
      return { toArray: () => [] };
    }
    if (normalized.startsWith("DELETE FROM room_state")) {
      this.roomStateRow = null;
      return { toArray: () => [] };
    }
    if (normalized.startsWith("DELETE FROM room_meta")) {
      this.roomMeta.clear();
      return { toArray: () => [] };
    }
    if (normalized.startsWith("DELETE FROM seat_tokens")) {
      if (bindings.length === 1) {
        this.seatTokens.delete(bindings[0] as string);
      } else {
        this.seatTokens.clear();
      }
      return { toArray: () => [] };
    }
    throw new Error(`Unexpected SQL query in test harness: ${normalized}`);
  }
}

interface RoomHarness {
  room: GameRoom;
  sql: FakeRoomSql;
  getAlarm: () => number | null;
  setNow: (ms: number) => void;
  connect: (
    token: string,
  ) => Promise<{ socket: FakeSocket; response: Response }>;
  activeSockets: () => FakeSocket[];
}

function createRoomHarness(initialNow = 1_700_000_000_000): RoomHarness {
  let now = initialNow;
  let idCounter = 1;
  let scheduledAlarm: number | null = null;
  const sql = new FakeRoomSql();
  const sockets: Array<{ ws: FakeSocket; tags: string[] }> = [];
  const lastCreated = { server: null as FakeSocket | null };

  const wsPairFactory: WebSocketPairFactory = {
    create() {
      const client = new FakeSocket();
      const server = new FakeSocket();
      lastCreated.server = server;
      return { client, server };
    },
    toResponse() {
      return new Response("upgraded", { status: 200 });
    },
  };

  const ctx: MinimalDurableObjectContext = {
    storage: {
      sql,
      async setAlarm(time: number) {
        scheduledAlarm = time;
      },
      async deleteAlarm() {
        scheduledAlarm = null;
      },
    },
    acceptWebSocket(ws, tags = []) {
      sockets.push({ ws: ws as unknown as FakeSocket, tags });
    },
    getWebSockets(tag?: string) {
      return sockets
        .filter(
          (entry) => !entry.ws.closed && (!tag || entry.tags.includes(tag)),
        )
        .map((entry) => entry.ws);
    },
  };

  const room = new GameRoom(
    ctx,
    {},
    {
      now: () => now,
      createId: () => `id-${idCounter++}`,
      createSeed: () => 4242,
      wsPairFactory,
    },
  );

  return {
    room,
    sql,
    getAlarm: () => scheduledAlarm,
    setNow: (ms: number) => {
      now = ms;
    },
    async connect(token: string) {
      const req = new Request(`https://room.internal/ws?token=${token}`, {
        headers: { Upgrade: "websocket" },
      });
      const response = await room.fetch(req);
      const server = lastCreated.server;
      if (!server) throw new Error("Expected server socket to be created");
      lastCreated.server = null;
      return { socket: server, response };
    },
    activeSockets: () => sockets.filter((s) => !s.ws.closed).map((s) => s.ws),
  };
}

function createFakeEnv(allowedOrigin = "*"): Env {
  const rooms = new Map<string, RoomHarness>();
  const namespace = {
    idFromName(name: string) {
      return name as unknown as DurableObjectId;
    },
    get(id: DurableObjectId) {
      const key = String(id);
      let harness = rooms.get(key);
      if (!harness) {
        harness = createRoomHarness();
        rooms.set(key, harness);
      }
      return {
        fetch: (input: RequestInfo | URL, init?: RequestInit) =>
          harness.room.fetch(
            input instanceof Request ? input : new Request(input, init),
          ),
      } as unknown as DurableObjectStub;
    },
  } as unknown as DurableObjectNamespace;

  return {
    GAME_ROOM: namespace,
    ALLOWED_ORIGIN: allowedOrigin,
  };
}

describe("room codes & worker HTTP API", () => {
  it("generates unambiguous 4-letter codes excluding I, O, 0, 1", () => {
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[IO01]/);
    for (let i = 0; i < 50; i += 1) {
      const code = generateRoomCode();
      expect(isValidRoomCode(code)).toBe(true);
    }
    expect(isValidRoomCode("AB1O")).toBe(false);
    expect(isValidRoomCode("ABC")).toBe(false);
  });

  it("handles health, CORS preflight, create room, and join validation", async () => {
    const env = createFakeEnv("https://play.interests.app");

    const preflight = await worker.fetch(
      new Request("https://worker.test/api/rooms", {
        method: "OPTIONS",
        headers: { Origin: "https://play.interests.app" },
      }),
      env,
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://play.interests.app",
    );

    const badPreflight = await worker.fetch(
      new Request("https://worker.test/api/rooms", {
        method: "OPTIONS",
        headers: { Origin: "https://preview.interests.vercel.app" },
      }),
      env,
    );
    expect(badPreflight.status).toBe(403);
    expect(badPreflight.headers.get("Access-Control-Allow-Origin")).toBeNull();

    const badOriginPost = await worker.fetch(
      new Request("https://worker.test/api/rooms", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://preview.interests.vercel.app",
        },
        body: JSON.stringify({ displayName: "Alice" }),
      }),
      env,
    );
    expect(badOriginPost.status).toBe(403);
    expect(badOriginPost.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(await badOriginPost.json()).toEqual({
      error: "FORBIDDEN_ORIGIN",
      message: "Origin not allowed. Open the app at its production URL.",
    });

    const health = await worker.fetch(
      new Request("https://worker.test/api/health"),
      env,
    );
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({
      ok: true,
      service: "interests-v2-worker",
      protocolVersion: PROTOCOL_VERSION,
    });

    const createdRes = await worker.fetch(
      new Request("https://worker.test/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: "Alice" }),
      }),
      env,
    );
    expect(createdRes.status).toBe(201);
    const created = (await createdRes.json()) as RoomJoinResponse;
    expect(isValidRoomCode(created.code)).toBe(true);
    expect(created.seatToken).toBeTruthy();

    const joinedRes = await worker.fetch(
      new Request(
        `https://worker.test/api/rooms/${created.code.toLowerCase()}/join`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ displayName: "Bob" }),
        },
      ),
      env,
    );
    expect(joinedRes.status).toBe(200);
    const joined = (await joinedRes.json()) as RoomJoinResponse;
    expect(joined.code).toBe(created.code);

    const badJoin = await worker.fetch(
      new Request("https://worker.test/api/rooms/ABCD/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: "Ghost" }),
      }),
      env,
    );
    expect(badJoin.status).toBe(404);

    const badCode = await worker.fetch(
      new Request("https://worker.test/api/rooms/IO01/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: "Ghost" }),
      }),
      env,
    );
    expect(badCode.status).toBe(400);

    const missingWsToken = await worker.fetch(
      new Request(`https://worker.test/api/rooms/${created.code}/ws`, {
        headers: { Upgrade: "websocket" },
      }),
      env,
    );
    expect(missingWsToken.status).toBe(401);

    // Malformed percent-encoding returns 400 instead of unhandled URIError 500
    const badEncodingJoin = await worker.fetch(
      new Request("https://worker.test/api/rooms/%E0%A4%A/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: "Bad" }),
      }),
      env,
    );
    expect(badEncodingJoin.status).toBe(400);

    const badEncodingWs = await worker.fetch(
      new Request("https://worker.test/api/rooms/%ZZ/ws?token=abc", {
        headers: { Upgrade: "websocket" },
      }),
      env,
    );
    expect(badEncodingWs.status).toBe(400);

    // Prototype token lookup returns 401 instead of 500
    const protoTokenWs = await worker.fetch(
      new Request(
        `https://worker.test/api/rooms/${created.code}/ws?token=toString`,
        {
          headers: { Upgrade: "websocket" },
        },
      ),
      env,
    );
    expect(protoTokenWs.status).toBe(401);

    // Disallowed Origin header on WS upgrade returns 403
    const badOriginWs = await worker.fetch(
      new Request(
        `https://worker.test/api/rooms/${created.code}/ws?token=${created.seatToken}`,
        {
          headers: {
            Upgrade: "websocket",
            Origin: "https://evil.example",
          },
        },
      ),
      env,
    );
    expect(badOriginWs.status).toBe(403);

    // Allowed Origin header passes origin guard
    const goodOriginWs = await worker.fetch(
      new Request(
        `https://worker.test/api/rooms/${created.code}/ws?token=${created.seatToken}`,
        {
          headers: {
            Upgrade: "websocket",
            Origin: "https://play.interests.app",
          },
        },
      ),
      env,
    );
    expect(goodOriginWs.status).toBe(200);

    // Leaving the lobby frees the seat and invalidates token
    const leaveRes = await worker.fetch(
      new Request(`https://worker.test/api/rooms/${created.code}/leave`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatToken: created.seatToken }),
      }),
      env,
    );
    expect(leaveRes.status).toBe(200);
    // Token is invalidated after leaving
    const reusedTokenWs = await worker.fetch(
      new Request(
        `https://worker.test/api/rooms/${created.code}/ws?token=${created.seatToken}`,
        {
          headers: { Upgrade: "websocket" },
        },
      ),
      env,
    );
    expect(reusedTokenWs.status).toBe(401);
  });
});

describe("GameRoom Durable Object lifecycle, privacy, and alarms", () => {
  it("broadcasts privacy-scoped snapshots and supports seatToken reconnects", async () => {
    const h = createRoomHarness();

    const p1 = (await (
      await h.room.fetch(
        new Request("https://room.internal/init", {
          method: "POST",
          body: JSON.stringify({ code: "TEST", displayName: "Alice" }),
        }),
      )
    ).json()) as RoomJoinResponse;
    const p2 = (await (
      await h.room.fetch(
        new Request("https://room.internal/join", {
          method: "POST",
          body: JSON.stringify({ displayName: "Bob" }),
        }),
      )
    ).json()) as RoomJoinResponse;
    const p3 = (await (
      await h.room.fetch(
        new Request("https://room.internal/join", {
          method: "POST",
          body: JSON.stringify({ displayName: "Carol" }),
        }),
      )
    ).json()) as RoomJoinResponse;

    const c1 = await h.connect(p1.seatToken);
    const c2 = await h.connect(p2.seatToken);
    const c3 = await h.connect(p3.seatToken);

    // Reject invalid token on WS upgrade
    const badWs = await h.room.fetch(
      new Request("https://room.internal/ws?token=invalid", {
        headers: { Upgrade: "websocket" },
      }),
    );
    expect(badWs.status).toBe(401);

    // Start match as host
    await h.room.webSocketMessage(
      c1.socket,
      JSON.stringify({ type: "START_MATCH" }),
    );

    const msg1 = c1.socket.lastMessage();
    const msg2 = c2.socket.lastMessage();
    const msg3 = c3.socket.lastMessage();
    expect(msg1?.type).toBe("SNAPSHOT");
    expect(msg2?.type).toBe("SNAPSHOT");
    expect(msg3?.type).toBe("SNAPSHOT");
    if (
      msg1?.type !== "SNAPSHOT" ||
      msg2?.type !== "SNAPSHOT" ||
      msg3?.type !== "SNAPSHOT"
    ) {
      return;
    }

    expect(msg1.snapshot.phase).toBe("TURN");
    expect(msg1.snapshot.mySecretGoal).not.toBeNull();
    expect(msg2.snapshot.mySecretGoal).not.toBeNull();
    expect(msg1.snapshot.mySecretGoal?.id).not.toBe(
      msg2.snapshot.mySecretGoal?.id,
    );
    // Rivals' goals remain null in public players[] array
    expect(msg1.snapshot.players.every((p) => p.secretGoalId === null)).toBe(
      true,
    );
    expect(msg2.snapshot.players.every((p) => p.secretGoalId === null)).toBe(
      true,
    );

    // PING -> PONG
    await h.room.webSocketMessage(c1.socket, JSON.stringify({ type: "PING" }));
    expect(c1.socket.lastMessage()?.type).toBe("PONG");

    // Reconnect p2 with same seatToken closes stale socket and preserves private goal
    const c2Reconnect = await h.connect(p2.seatToken);
    expect(c2.socket.closed).toBe(true);
    const reconMsg = c2Reconnect.socket.lastMessage();
    expect(reconMsg?.type).toBe("SNAPSHOT");
    if (reconMsg?.type === "SNAPSHOT") {
      expect(reconMsg.snapshot.myPlayerId).toBe(p2.playerId);
      expect(reconMsg.snapshot.mySecretGoal?.id).toBe(
        msg2.snapshot.mySecretGoal?.id,
      );
    }

    // Disconnecting p3 marks p3 connected: false
    await h.room.webSocketClose(c3.socket);
    const afterDc = c1.socket.lastMessage();
    if (afterDc?.type === "SNAPSHOT") {
      expect(
        afterDc.snapshot.players.find((p) => p.id === p3.playerId)?.connected,
      ).toBe(false);
    }

    // Post-start /leave returns 409
    const lateLeave = await h.room.fetch(
      new Request("https://room.internal/leave", {
        method: "POST",
        body: JSON.stringify({ seatToken: p2.seatToken }),
      }),
    );
    expect(lateLeave.status).toBe(409);
  });

  it("transfers host on lobby leave, closes socket, and wipes empty lobby", async () => {
    const h = createRoomHarness();
    const p1 = (await (
      await h.room.fetch(
        new Request("https://room.internal/init", {
          method: "POST",
          body: JSON.stringify({ code: "LEAV", displayName: "Alice" }),
        }),
      )
    ).json()) as RoomJoinResponse;
    const p2 = (await (
      await h.room.fetch(
        new Request("https://room.internal/join", {
          method: "POST",
          body: JSON.stringify({ displayName: "Bob" }),
        }),
      )
    ).json()) as RoomJoinResponse;

    const c1 = await h.connect(p1.seatToken);
    const c2 = await h.connect(p2.seatToken);

    const leave1 = await h.room.fetch(
      new Request("https://room.internal/leave", {
        method: "POST",
        body: JSON.stringify({ seatToken: p1.seatToken }),
      }),
    );
    expect(leave1.status).toBe(200);
    expect(c1.socket.closed).toBe(true);
    const snap = c2.socket.lastMessage();
    expect(snap?.type).toBe("SNAPSHOT");
    if (snap?.type === "SNAPSHOT") {
      expect(snap.snapshot.hostPlayerId).toBe(p2.playerId);
      expect(snap.snapshot.players).toHaveLength(1);
    }

    const leave2 = await h.room.fetch(
      new Request("https://room.internal/leave", {
        method: "POST",
        body: JSON.stringify({ seatToken: p2.seatToken }),
      }),
    );
    expect(leave2.status).toBe(200);
    expect(h.sql.roomStateRow).toBeNull();
    expect(h.sql.seatTokens.size).toBe(0);
    expect(h.getAlarm()).toBeNull();
  });

  it("drives 15s auction (with 3s anti-snipe), 45s AFK, and 10s Round Slip via single Alarm API", async () => {
    const startMs = 1_700_000_000_000;
    const h = createRoomHarness(startMs);

    const p1 = (await (
      await h.room.fetch(
        new Request("https://room.internal/init", {
          method: "POST",
          body: JSON.stringify({ code: "ALRM", displayName: "Alice" }),
        }),
      )
    ).json()) as RoomJoinResponse;
    const p2 = (await (
      await h.room.fetch(
        new Request("https://room.internal/join", {
          method: "POST",
          body: JSON.stringify({ displayName: "Bob" }),
        }),
      )
    ).json()) as RoomJoinResponse;
    const p3 = (await (
      await h.room.fetch(
        new Request("https://room.internal/join", {
          method: "POST",
          body: JSON.stringify({ displayName: "Carol" }),
        }),
      )
    ).json()) as RoomJoinResponse;

    const c1 = await h.connect(p1.seatToken);
    const c2 = await h.connect(p2.seatToken);
    const c3 = await h.connect(p3.seatToken);

    await h.room.webSocketMessage(
      c1.socket,
      JSON.stringify({ type: "START_MATCH" }),
    );
    expect(h.getAlarm()).toBe(startMs + TURN_AFK_TIMEOUT_MS);

    // Ensure the focal card is a deed so SEND_TO_AUCTION starts an auction deterministically
    const row = h.sql.roomStateRow;
    if (!row) throw new Error("Missing room state row");
    const seeded = JSON.parse(row.state_json) as { focalCard: unknown };
    seeded.focalCard = {
      cardKind: "DEED",
      instanceId: "rent-studio-1",
      templateId: "rent-studio",
      name: "Downtown Studio",
      kind: "RENTAL",
      neighborhood: "DOWNTOWN",
      cost: 35_000,
      payouts: { BOOM: 8_000, STEADY: 6_000, CRUNCH: 5_000 },
      auctionStartPrice: 21_000,
    };
    row.state_json = JSON.stringify(seeded);

    // Send deed to auction -> 15s alarm scheduled
    h.setNow(startMs + 2_000);
    await h.room.webSocketMessage(
      c1.socket,
      JSON.stringify({ type: "SEND_TO_AUCTION" }),
    );
    const initialAuctionEnd = startMs + 2_000 + AUCTION_DURATION_MS;
    expect(h.getAlarm()).toBe(initialAuctionEnd);

    // Bid in final 1s -> anti-snipe extends alarm by 3s
    const snipeMs = initialAuctionEnd - 1_000;
    h.setNow(snipeMs);
    await h.room.webSocketMessage(
      c2.socket,
      JSON.stringify({ type: "PLACE_BID" }),
    );
    const extendedEnd = snipeMs + AUCTION_ANTI_SNIPE_WINDOW_MS;
    expect(h.getAlarm()).toBe(extendedEnd);

    // Alarm fires at extendedEnd -> awards deed to p2 and advances to p2's turn
    h.setNow(extendedEnd);
    await h.room.alarm();
    let snap = c2.socket.lastMessage();
    expect(snap?.type).toBe("SNAPSHOT");
    if (snap?.type !== "SNAPSHOT") return;
    expect(snap.snapshot.phase).toBe("TURN");
    expect(snap.snapshot.activePlayerId).toBe(p2.playerId);
    expect(
      snap.snapshot.players.find((p) => p.id === p2.playerId)?.deeds,
    ).toHaveLength(1);

    // 45s AFK alarm auto-passes p2's turn
    const afkDeadline = extendedEnd + TURN_AFK_TIMEOUT_MS;
    expect(h.getAlarm()).toBe(afkDeadline);
    h.setNow(afkDeadline);
    await h.room.alarm();
    snap = c3.socket.lastMessage();
    if (snap?.type !== "SNAPSHOT") return;
    expect(snap.snapshot.activePlayerId).toBe(p3.playerId);

    // p3 passes (ensure focal card is a deed) -> ROUND_SLIP with 10s auto-advance alarm
    const row2 = h.sql.roomStateRow;
    if (!row2) throw new Error("Missing room state row");
    const seeded2 = JSON.parse(row2.state_json) as { focalCard: unknown };
    seeded2.focalCard = {
      cardKind: "DEED",
      instanceId: "rent-cottage-1",
      templateId: "rent-cottage",
      name: "Parkside Cottage",
      kind: "RENTAL",
      neighborhood: "HARBOR",
      cost: 40_000,
      payouts: { BOOM: 9_000, STEADY: 7_000, CRUNCH: 6_000 },
      auctionStartPrice: 24_000,
    };
    row2.state_json = JSON.stringify(seeded2);
    await h.room.webSocketMessage(
      c3.socket,
      JSON.stringify({ type: "PASS_TURN" }),
    );
    expect(h.getAlarm()).toBe(afkDeadline + ROUND_SLIP_DURATION_MS);

    // Alarm auto-advances into Round 2
    h.setNow(afkDeadline + ROUND_SLIP_DURATION_MS);
    await h.room.alarm();
    snap = c1.socket.lastMessage();
    if (snap?.type !== "SNAPSHOT") return;
    expect(snap.snapshot.phase).toBe("TURN");
    expect(snap.snapshot.round).toBe(2);
  });

  it("wipes SQLite room state after 24-hour cleanup alarm when abandoned", async () => {
    const startMs = 1_700_000_000_000;
    const h = createRoomHarness(startMs);
    await h.room.fetch(
      new Request("https://room.internal/init", {
        method: "POST",
        body: JSON.stringify({ code: "GONE", displayName: "Alice" }),
      }),
    );

    expect(h.sql.roomStateRow).not.toBeNull();
    expect(h.sql.roomMeta.get("schema_version")).toBe(
      String(ROOM_SCHEMA_VERSION),
    );
    expect(h.getAlarm()).toBe(startMs + CLEANUP_TTL_MS);

    h.setNow(startMs + CLEANUP_TTL_MS);
    await h.room.alarm();
    expect(h.sql.roomStateRow).toBeNull();
    expect(h.sql.seatTokens.size).toBe(0);
    expect(h.sql.roomMeta.size).toBe(0);
    expect(h.getAlarm()).toBeNull();
  });

  it("wipes incompatible legacy room state missing or mismatched schema_version", async () => {
    const startMs = 1_700_000_000_000;
    const h = createRoomHarness(startMs);
    const created = (await (
      await h.room.fetch(
        new Request("https://room.internal/init", {
          method: "POST",
          body: JSON.stringify({ code: "OLD1", displayName: "Alice" }),
        }),
      )
    ).json()) as RoomJoinResponse;

    // Simulate a pre-versioned room persisted without room_meta schema_version
    h.sql.roomMeta.clear();
    const wsRes = await h.room.fetch(
      new Request(`https://room.internal/ws?token=${created.seatToken}`, {
        headers: { Upgrade: "websocket" },
      }),
    );
    expect(wsRes.status).toBe(404);
    expect(h.sql.roomStateRow).toBeNull();
    expect(h.sql.seatTokens.size).toBe(0);
    expect(h.sql.roomMeta.size).toBe(0);

    // Simulate a mismatched schema_version room with an active alarm
    const created2 = (await (
      await h.room.fetch(
        new Request("https://room.internal/init", {
          method: "POST",
          body: JSON.stringify({ code: "OLD2", displayName: "Alice" }),
        }),
      )
    ).json()) as RoomJoinResponse;
    expect(created2.seatToken).toBeTruthy();
    expect(h.getAlarm()).not.toBeNull();
    h.sql.roomMeta.set("schema_version", "1");
    await h.room.alarm();
    expect(h.sql.roomStateRow).toBeNull();
    expect(h.sql.seatTokens.size).toBe(0);
    expect(h.sql.roomMeta.size).toBe(0);
    expect(h.getAlarm()).toBeNull();
  });

  it("broadcasts recentLog and schedules 15s Durable Object alarm for Hostile Buyout", async () => {
    const startMs = 1_700_000_000_000;
    const h = createRoomHarness(startMs);

    const p1 = (await (
      await h.room.fetch(
        new Request("https://room.internal/init", {
          method: "POST",
          body: JSON.stringify({ code: "BYOT", displayName: "Alice" }),
        }),
      )
    ).json()) as RoomJoinResponse;
    const p2 = (await (
      await h.room.fetch(
        new Request("https://room.internal/join", {
          method: "POST",
          body: JSON.stringify({ displayName: "Bob" }),
        }),
      )
    ).json()) as RoomJoinResponse;
    await h.room.fetch(
      new Request("https://room.internal/join", {
        method: "POST",
        body: JSON.stringify({ displayName: "Carol" }),
      }),
    );

    const c1 = await h.connect(p1.seatToken);
    const c2 = await h.connect(p2.seatToken);

    await h.room.webSocketMessage(
      c1.socket,
      JSON.stringify({ type: "START_MATCH" }),
    );
    const startedMsg = c1.socket.lastMessage();
    expect(startedMsg?.type).toBe("SNAPSHOT");
    if (startedMsg?.type !== "SNAPSHOT") return;
    expect(startedMsg.snapshot.recentLog.length).toBeGreaterThanOrEqual(1);

    // Seed a controlled Hostile Buyout card + owned rival deed into SQLite state
    const row = h.sql.roomStateRow;
    if (!row) throw new Error("Missing room state row");
    const saved = JSON.parse(row.state_json) as {
      players: Array<{
        id: string;
        cash: number;
        deeds: Array<{
          instanceId: string;
          templateId: string;
          name: string;
          kind: "RENTAL";
          neighborhood: "DOWNTOWN";
          cost: number;
          payouts: { BOOM: number; STEADY: number; CRUNCH: number };
          auctionStartPrice: number;
        }>;
      }>;
      focalCard: unknown;
      activePlayerId: string;
    };
    const p1Saved = saved.players.find((p) => p.id === p1.playerId);
    const p2Saved = saved.players.find((p) => p.id === p2.playerId);
    if (!p1Saved || !p2Saved) throw new Error("Missing seeded players");
    p1Saved.cash = 60_000;
    p2Saved.cash = 5_000; // < $10k defense cost -> auto-accept buyout on timeout
    p2Saved.deeds = [
      {
        instanceId: "rent-studio-1",
        templateId: "rent-studio",
        name: "Downtown Studio",
        kind: "RENTAL",
        neighborhood: "DOWNTOWN",
        cost: 35_000,
        payouts: { BOOM: 8_000, STEADY: 6_000, CRUNCH: 5_000 },
        auctionStartPrice: 21_000,
      },
    ];
    saved.focalCard = {
      cardKind: "EVENT",
      instanceId: "evt-buyout-offer-1",
      eventId: "evt-buyout-offer",
      headline: "Hostile Buyout",
      categoryLabel: "Rival Twist",
      description: "Pick a rival deed.",
      interactive: true,
    };
    row.state_json = JSON.stringify(saved);

    await h.room.webSocketMessage(
      c1.socket,
      JSON.stringify({
        type: "INITIATE_BUYOUT",
        targetPlayerId: p2.playerId,
        deedId: "rent-studio-1",
      }),
    );
    expect(h.getAlarm()).toBe(startMs + 15_000);
    const buyoutSnap = c2.socket.lastMessage();
    expect(buyoutSnap?.type).toBe("SNAPSHOT");
    if (buyoutSnap?.type !== "SNAPSHOT") return;
    expect(buyoutSnap.snapshot.phase).toBe("BUYOUT");
    expect(buyoutSnap.snapshot.activeBuyout?.offerPrice).toBe(45_000);

    // Alarm expires -> auto-accepts since p2 has $5k < $10k
    h.setNow(startMs + 15_000);
    await h.room.alarm();
    const afterSnap = c1.socket.lastMessage();
    expect(afterSnap?.type).toBe("SNAPSHOT");
    if (afterSnap?.type !== "SNAPSHOT") return;
    expect(afterSnap.snapshot.phase).toBe("TURN");
    expect(
      afterSnap.snapshot.players.find((p) => p.id === p1.playerId)?.deeds,
    ).toHaveLength(1);
    expect(
      afterSnap.snapshot.recentLog[afterSnap.snapshot.recentLog.length - 1]
        ?.text,
    ).toContain("bought out");
  });
});
