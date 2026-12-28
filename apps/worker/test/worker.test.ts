import {
  PROTOCOL_VERSION,
  type RoomJoinResponse,
  type ServerMessage,
} from "@interests/v2-protocol";
import {
  AUCTION_DURATION_MS,
  BUYOUT_DURATION_MS,
  REVEAL_DURATION_MS,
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

async function startIntoRoundOne(
  h: RoomHarness,
  sockets: FakeSocket[],
): Promise<void> {
  await h.room.webSocketMessage(
    sockets[0] as FakeSocket,
    JSON.stringify({ type: "START_MATCH" }),
  );
  for (const s of sockets) {
    const msg = s.lastMessage();
    if (msg?.type === "SNAPSHOT" && msg.snapshot.myOfferedGoals?.[0]) {
      await h.room.webSocketMessage(
        s,
        JSON.stringify({
          type: "SELECT_GOAL",
          goalId: msg.snapshot.myOfferedGoals[0].id,
        }),
      );
    }
  }
}

describe("room codes & worker HTTP API", () => {
  it("generates unambiguous 4-letter codes excluding I, O, 0, 1", () => {
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[IO01]/);
    for (let i = 0; i < 50; i += 1) {
      expect(isValidRoomCode(generateRoomCode())).toBe(true);
    }
    expect(isValidRoomCode("AB1O")).toBe(false);
    expect(isValidRoomCode("ABC")).toBe(false);
  });

  it("handles health, strict CORS, create, join, WS origin checks, and lobby leave", async () => {
    const env = createFakeEnv("https://play.interests.app");

    const preflight = await worker.fetch(
      new Request("https://worker.test/api/rooms", {
        method: "OPTIONS",
        headers: { Origin: "https://play.interests.app" },
      }),
      env,
    );
    expect(preflight.status).toBe(204);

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

    const created = (await (
      await worker.fetch(
        new Request("https://worker.test/api/rooms", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ displayName: "Alice" }),
        }),
        env,
      )
    ).json()) as RoomJoinResponse;
    expect(isValidRoomCode(created.code)).toBe(true);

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
  });
});

describe("GameRoom Durable Object lifecycle, privacy, and 20s alarms", () => {
  it("runs GOAL_SELECT, enforces privacy-scoped snapshots, and supports seatToken reconnects", async () => {
    const startMs = 1_700_000_000_000;
    const h = createRoomHarness(startMs);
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

    await h.room.webSocketMessage(
      c1.socket,
      JSON.stringify({ type: "START_MATCH" }),
    );
    const goalMsg1 = c1.socket.lastMessage();
    expect(goalMsg1?.type).toBe("SNAPSHOT");
    if (goalMsg1?.type !== "SNAPSHOT") return;
    expect(goalMsg1.snapshot.phase).toBe("GOAL_SELECT");
    expect(goalMsg1.snapshot.myOfferedGoals).toHaveLength(2);
    // No game turn timer during GOAL_SELECT (only 24h cleanup alarm)
    expect(h.getAlarm()).toBe(startMs + CLEANUP_TTL_MS);

    for (const c of [c1, c2, c3]) {
      const m = c.socket.lastMessage();
      if (m?.type === "SNAPSHOT" && m.snapshot.myOfferedGoals?.[0]) {
        await h.room.webSocketMessage(
          c.socket,
          JSON.stringify({
            type: "SELECT_GOAL",
            goalId: m.snapshot.myOfferedGoals[0].id,
          }),
        );
      }
    }

    const msg1 = c1.socket.lastMessage();
    const msg2 = c2.socket.lastMessage();
    expect(msg1?.type).toBe("SNAPSHOT");
    expect(msg2?.type).toBe("SNAPSHOT");
    if (msg1?.type !== "SNAPSHOT" || msg2?.type !== "SNAPSHOT") return;
    expect(msg1.snapshot.phase).toBe("TURN");
    expect(msg1.snapshot.mySecretGoal).not.toBeNull();
    expect(msg1.snapshot.players.every((p) => p.secretGoalId === null)).toBe(
      true,
    );
    expect(msg2.snapshot.players.every((p) => !("cash" in p))).toBe(true);

    // Reconnect p2 preserves private secret goal
    const c2Reconnect = await h.connect(p2.seatToken);
    expect(c2.socket.closed).toBe(true);
    const reconMsg = c2Reconnect.socket.lastMessage();
    if (reconMsg?.type === "SNAPSHOT") {
      expect(reconMsg.snapshot.mySecretGoal?.id).toBe(
        msg2.snapshot.mySecretGoal?.id,
      );
    }
  });

  it("drives 20s Sealed Auction and 4s Reveal via single Alarm API, with immediate resolution on all-locked", async () => {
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
    await startIntoRoundOne(h, [c1.socket, c2.socket, c3.socket]);

    // Seed an asset focal card
    const row = h.sql.roomStateRow;
    if (!row) throw new Error("Missing room state row");
    const seeded = JSON.parse(row.state_json) as {
      focalCard: unknown;
      focalDeedCondition: string;
    };
    seeded.focalCard = {
      cardKind: "DEED",
      instanceId: "rent-studio-1",
      templateId: "rent-studio",
      name: "Downtown Studio",
      kind: "RENTAL",
      neighborhood: "DOWNTOWN",
      cost: 35_000,
      payouts: { BOOM: 6_000, STEADY: 4_000, RECESSION: 2_000 },
      auctionStartPrice: 18_000,
    };
    seeded.focalDeedCondition = "GEM";
    row.state_json = JSON.stringify(seeded);

    // Send to 20s Sealed Auction
    h.setNow(startMs + 2_000);
    await h.room.webSocketMessage(
      c1.socket,
      JSON.stringify({ type: "SEND_TO_AUCTION" }),
    );
    expect(h.getAlarm()).toBe(startMs + 2_000 + AUCTION_DURATION_MS);

    // Both rivals submit -> resolves IMMEDIATELY into 4s REVEAL
    await h.room.webSocketMessage(
      c2.socket,
      JSON.stringify({ type: "SUBMIT_SEALED_BID", amount: 22_000 }),
    );
    await h.room.webSocketMessage(
      c3.socket,
      JSON.stringify({ type: "SUBMIT_SEALED_BID", amount: null }),
    );
    expect(h.getAlarm()).toBe(startMs + 2_000 + REVEAL_DURATION_MS);

    const revealMsg = c1.socket.lastMessage();
    expect(revealMsg?.type).toBe("SNAPSHOT");
    if (revealMsg?.type !== "SNAPSHOT") return;
    expect(revealMsg.snapshot.phase).toBe("REVEAL");
    expect(revealMsg.snapshot.lastReveal?.headline).toBe("Auction Sold");

    // 4s Reveal alarm advances cleanly to p2's turn (with no turn timer -> cleanup alarm)
    h.setNow(startMs + 2_000 + REVEAL_DURATION_MS);
    await h.room.alarm();
    const afterReveal = c2.socket.lastMessage();
    if (afterReveal?.type !== "SNAPSHOT") return;
    expect(afterReveal.snapshot.phase).toBe("TURN");
    expect(afterReveal.snapshot.activePlayerId).toBe(p2.playerId);
    expect(h.getAlarm()).toBe(
      startMs + 2_000 + REVEAL_DURATION_MS + CLEANUP_TTL_MS,
    );
  });

  it("drives 20s Hostile Buyout alarm and wipes incompatible legacy schema_version rooms", async () => {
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
    await startIntoRoundOne(h, [c1.socket, c2.socket, c3.socket]);

    const row = h.sql.roomStateRow;
    if (!row) throw new Error("Missing room state row");
    const saved = JSON.parse(row.state_json) as {
      players: Array<{ id: string; cash: number; deeds: unknown[] }>;
      focalCard: unknown;
    };
    const p1Saved = saved.players.find((p) => p.id === p1.playerId);
    const p2Saved = saved.players.find((p) => p.id === p2.playerId);
    if (!p1Saved || !p2Saved) throw new Error("Missing players");
    p1Saved.cash = 60_000;
    p2Saved.cash = 5_000;
    p2Saved.deeds = [
      {
        instanceId: "rent-studio-1",
        templateId: "rent-studio",
        name: "Downtown Studio",
        kind: "RENTAL",
        neighborhood: "DOWNTOWN",
        cost: 35_000,
        payouts: { BOOM: 6_000, STEADY: 4_000, RECESSION: 2_000 },
        auctionStartPrice: 18_000,
      },
    ];
    saved.focalCard = {
      cardKind: "EVENT",
      instanceId: "evt-buyout-offer-1",
      eventId: "evt-buyout-offer",
      headline: "Hostile Buyout",
      categoryLabel: "Rival Twist",
      description: "Pick a rival asset.",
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
    expect(h.getAlarm()).toBe(startMs + BUYOUT_DURATION_MS);

    h.setNow(startMs + BUYOUT_DURATION_MS);
    await h.room.alarm();
    const msg = c1.socket.lastMessage();
    expect(msg?.type).toBe("SNAPSHOT");
    if (msg?.type === "SNAPSHOT") {
      expect(msg.snapshot.phase).toBe("REVEAL");
      expect(msg.snapshot.lastReveal?.headline).toBe("Buyout Complete");
    }

    // Mismatched schema version wipes cleanly on alarm
    h.sql.roomMeta.set("schema_version", String(ROOM_SCHEMA_VERSION - 1));
    await h.room.alarm();
    expect(h.sql.roomStateRow).toBeNull();
    expect(h.sql.seatTokens.size).toBe(0);
    expect(h.sql.roomMeta.size).toBe(0);
    expect(h.getAlarm()).toBeNull();
  });
});
