import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  asMatchId,
  type CommandAckResult,
  type MatchPlayerView,
} from "@interests/shared";
import { type Socket as ClientSocket, io as ioClient } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createServer } from "../src/createServer.js";
import { recoverActiveMatchesOnStartup } from "../src/match/startupRecovery.js";
import { runMigrations } from "../src/persistence/sqlite/migrations.js";
import { openDatabase } from "../src/persistence/sqlite/openDatabase.js";
import { SqliteLobbyRepository } from "../src/persistence/sqlite/SqliteLobbyRepository.js";
import { SqliteMatchRepository } from "../src/persistence/sqlite/SqliteMatchRepository.js";
import {
  SOCKET_CLIENT_EVENTS,
  SOCKET_SERVER_EVENTS,
} from "../src/realtime/socketProtocol.js";
import type { BootstrapPayload } from "../src/realtime/types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(__dirname, "../migrations");

describe("M7 transaction server loop", () => {
  let tempDbPath: string;
  let db: ReturnType<typeof openDatabase>;
  let lobbyRepo: SqliteLobbyRepository;
  let matchRepo: SqliteMatchRepository;
  let server: ReturnType<typeof createServer>;
  let serverPort: number;
  const clientSockets: ClientSocket[] = [];

  beforeEach(async () => {
    tempDbPath = path.join(
      os.tmpdir(),
      `interests-txloop-test-${Date.now()}-${Math.random().toString(36).substring(2)}.sqlite`,
    );
    db = openDatabase({ dbPath: tempDbPath });
    runMigrations(db, migrationsDir);
    lobbyRepo = new SqliteLobbyRepository(db);
    matchRepo = new SqliteMatchRepository(db);
    server = createServer({
      config: {
        host: "127.0.0.1",
        port: 0,
        dbPath: tempDbPath,
        cookieSecure: false,
        rateLimitDisabled: true,
      },
      repository: lobbyRepo,
      matchRepository: matchRepo,
      matchSeedSource: () => "match-tx-loop-seed-1",
    });
    await server.fastify.listen({ host: "127.0.0.1", port: 0 });
    const address = server.fastify.server.address();
    serverPort = typeof address === "object" && address ? address.port : 3000;
  });

  afterEach(async () => {
    for (const socket of clientSockets) {
      if (socket.connected) socket.disconnect();
    }
    clientSockets.length = 0;
    await server.close();
    db.close();
    for (const suffix of ["", "-wal", "-shm"]) {
      const file = `${tempDbPath}${suffix}`;
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
  });

  async function createAndFillRoom() {
    const hostRes = await server.fastify.inject({
      method: "POST",
      url: "/api/rooms",
      payload: { nickname: "Host" },
    });
    const roomCode = JSON.parse(hostRes.body).room.code as string;
    const cookies = [
      hostRes.cookies.find((c) => c.name === "interests_session")!.value,
    ];
    for (let i = 2; i <= 4; i++) {
      const joinRes = await server.fastify.inject({
        method: "POST",
        url: `/api/rooms/${roomCode}/join`,
        payload: { nickname: `Player${i}` },
      });
      cookies.push(
        joinRes.cookies.find((c) => c.name === "interests_session")!.value,
      );
    }
    return { roomCode, cookies };
  }

  function connectSocket(cookieVal: string, roomCode: string) {
    return new Promise<{ socket: ClientSocket; bootstrap: BootstrapPayload }>(
      (resolve, reject) => {
        const socket = ioClient(`http://127.0.0.1:${serverPort}`, {
          transports: ["websocket"],
          extraHeaders: {
            cookie: `interests_session=${cookieVal}`,
            origin: `http://127.0.0.1:${serverPort}`,
          },
          auth: { protocolVersion: "1", roomCode },
          forceNew: true,
        });
        clientSockets.push(socket);
        socket.once(
          SOCKET_SERVER_EVENTS.BOOTSTRAP,
          (bootstrap: BootstrapPayload) => resolve({ socket, bootstrap }),
        );
        socket.once("connect_error", reject);
      },
    );
  }

  function syncSocket(socket: ClientSocket, generation: number) {
    return new Promise<void>((resolve, reject) => {
      socket.emit(
        SOCKET_CLIENT_EVENTS.SYNCHRONIZE,
        { connectionGeneration: generation },
        (res: { ok: boolean; error?: { message: string } }) => {
          if (res?.ok) resolve();
          else reject(new Error(res?.error?.message ?? "Sync failed"));
        },
      );
    });
  }

  function sendCommand(socket: ClientSocket, envelope: unknown) {
    return new Promise<CommandAckResult>((resolve) => {
      socket.emit(SOCKET_CLIENT_EVENTS.COMMAND, envelope, resolve);
    });
  }

  async function view(roomCode: string, cookie: string) {
    const result = await server.fastify.inject({
      method: "GET",
      url: `/api/rooms/${roomCode}/match`,
      cookies: { interests_session: cookie },
    });
    expect(result.statusCode).toBe(200);
    return JSON.parse(result.body).match as MatchPlayerView;
  }

  async function readyMatch() {
    const { roomCode, cookies } = await createAndFillRoom();
    const clients = [];
    for (const cookie of cookies) {
      const client = await connectSocket(cookie, roomCode);
      await syncSocket(
        client.socket,
        client.bootstrap.self.connectionGeneration,
      );
      clients.push(client);
    }
    const start = await server.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/start`,
      cookies: { interests_session: cookies[0]! },
    });
    const matchId = JSON.parse(start.body).match.matchId as string;
    for (let index = 0; index < 4; index++) {
      const current = await view(roomCode, cookies[index]!);
      const ack = await sendCommand(clients[index]!.socket, {
        commandId: randomUUID(),
        expectedRevision: index,
        command: {
          type: "CHOOSE_OBJECTIVE",
          objectiveId: current.self.offeredObjectiveIds[0],
        },
      });
      expect(ack.ok).toBe(true);
    }
    return { roomCode, cookies, clients, matchId };
  }

  it("keeps each recurring card private to its owner", async () => {
    const { roomCode, cookies } = await readyMatch();
    const views = await Promise.all(
      cookies.map((cookie) => view(roomCode, cookie)),
    );
    const ids = views.map((item) => item.self.recurringOpportunity!.id);
    expect(new Set(ids).size).toBe(4);
    for (const item of views) {
      const serialized = JSON.stringify(item);
      for (const other of ids)
        if (other !== item.self.recurringOpportunity!.id)
          expect(serialized).not.toContain(other);
    }
  });

  it("rejects injected authority fields without changing revision", async () => {
    const { roomCode, cookies, clients } = await readyMatch();
    const before = await view(roomCode, cookies[0]!);
    const rejected = await sendCommand(clients[0]!.socket, {
      commandId: randomUUID(),
      expectedRevision: before.revision,
      command: {
        type: "PASS_SPOTLIGHT",
        playerId: "player-9",
        isHost: true,
      },
    });
    expect(rejected.ok).toBe(false);
    expect((await view(roomCode, cookies[0]!)).revision).toBe(before.revision);
  });

  it("persists an open capital proposal across restart and cancels it once", async () => {
    const { roomCode, cookies, clients, matchId } = await readyMatch();
    const begun = await sendCommand(clients[0]!.socket, {
      commandId: randomUUID(),
      expectedRevision: 4,
      command: { type: "BEGIN_ROUND" },
    });
    expect(begun.ok).toBe(true);
    const snapshot = JSON.parse(
      matchRepo.findMatchById(asMatchId(matchId))!.match.snapshotJson,
    ) as {
      playerOrder: string[];
      finance: {
        assetsById: Record<
          string,
          { kind: string; ownershipByPlayerPpm: Record<string, number> }
        >;
      };
      round: { activeSpotlightPlayerId?: string; spotlightsCompleted: number };
    };
    const asset = Object.values(snapshot.finance.assetsById).find(
      (item) =>
        item.kind === "business" &&
        Object.values(item.ownershipByPlayerPpm).some((share) => share > 0),
    );
    if (!asset) throw new Error("Missing company");
    const assetId = Object.keys(snapshot.finance.assetsById).find(
      (id) => snapshot.finance.assetsById[id] === asset,
    )!;
    const sellerId = Object.keys(asset.ownershipByPlayerPpm)[0]!;
    const buyerId = snapshot.playerOrder.find((id) => id !== sellerId)!;
    for (let turn = 0; turn < 8; turn++) {
      const current = await view(roomCode, cookies[0]!);
      if (current.round?.activeSpotlightPlayerId === sellerId) break;
      const passer =
        current.round?.stage === "round-start"
          ? 0
          : snapshot.playerOrder.indexOf(
              current.round?.activeSpotlightPlayerId ?? "",
            );
      const passed = await sendCommand(clients[passer]!.socket, {
        commandId: randomUUID(),
        expectedRevision: current.revision,
        command:
          current.round?.stage === "round-start"
            ? { type: "BEGIN_ROUND" }
            : { type: "PASS_SPOTLIGHT" },
      });
      expect(passed.ok).toBe(true);
    }
    const sellerIndex = snapshot.playerOrder.indexOf(sellerId);
    expect(sellerIndex).toBeGreaterThanOrEqual(0);
    expect(
      (await view(roomCode, cookies[sellerIndex]!)).round
        ?.activeSpotlightPlayerId,
    ).toBe(sellerId);
    const openedView = await view(roomCode, cookies[sellerIndex]!);
    const opened = await sendCommand(clients[sellerIndex]!.socket, {
      commandId: randomUUID(),
      expectedRevision: openedView.revision,
      command: {
        type: "OPEN_BUSINESS_CAPITAL",
        assetId,
        terms: {
          kind: "secondary-stake-sale",
          sellerPlayerId: openedView.self.playerId,
          buyerPlayerId: buyerId,
          ownershipPpm: 100_000,
          priceCents: 100_000,
        },
      },
    });
    expect(opened.ok).toBe(true);
    if (!opened.ok) throw new Error(opened.error.message);
    const proposal = await view(roomCode, cookies[sellerIndex]!);
    expect(proposal.businessCapital?.assetId).toBe(assetId);
    const rivalIndex = snapshot.playerOrder.findIndex(
      (id) => id !== sellerId && id !== buyerId,
    );
    const rival = cookies[rivalIndex]!;
    expect((await view(roomCode, rival)).businessCapital ?? null).toBeNull();
    const committed = matchRepo.findMatchById(asMatchId(matchId))!.match
      .snapshotJson;

    for (const client of clients) client.socket.disconnect();
    await server.close();
    db.close();
    db = openDatabase({ dbPath: tempDbPath });
    runMigrations(db, migrationsDir);
    lobbyRepo = new SqliteLobbyRepository(db);
    matchRepo = new SqliteMatchRepository(db);
    recoverActiveMatchesOnStartup(matchRepo, lobbyRepo);
    server = createServer({
      config: {
        host: "127.0.0.1",
        port: 0,
        dbPath: tempDbPath,
        cookieSecure: false,
        rateLimitDisabled: true,
      },
      repository: lobbyRepo,
      matchRepository: matchRepo,
      matchSeedSource: () => "match-tx-loop-seed-1",
    });
    await server.fastify.listen({ host: "127.0.0.1", port: 0 });
    const address = server.fastify.server.address();
    if (!address || typeof address !== "object")
      throw new Error("Missing port");
    serverPort = address.port;
    expect(
      matchRepo.findMatchById(asMatchId(matchId))!.match.snapshotJson,
    ).toBe(committed);

    const restored: Array<{
      socket: ClientSocket;
      bootstrap: BootstrapPayload;
    }> = [];
    for (const cookie of cookies) {
      const client = await connectSocket(cookie, roomCode);
      restored.push(client);
      await syncSocket(
        client.socket,
        client.bootstrap.self.connectionGeneration,
      );
    }
    expect(
      (await view(roomCode, cookies[sellerIndex]!)).businessCapital?.id,
    ).toBe(proposal.businessCapital!.id);
    const resumed = await new Promise<{ ok: boolean }>((resolve) =>
      restored[0]!.socket.emit(SOCKET_CLIENT_EVENTS.RESUME, resolve),
    );
    expect(resumed.ok).toBe(true);
    const cancelled = await sendCommand(restored[sellerIndex]!.socket, {
      commandId: randomUUID(),
      expectedRevision: proposal.revision,
      command: {
        type: "CANCEL_ACTIVE_TRANSACTION",
        transactionId: proposal.businessCapital!.id,
      },
    });
    expect(cancelled).toMatchObject({
      ok: true,
      revision: proposal.revision + 1,
    });
    const after = await view(roomCode, cookies[sellerIndex]!);
    expect(after.businessCapital ?? null).toBeNull();
    expect(after.hasActiveTransaction).toBe(false);
    if ((proposal.round?.spotlightsCompleted ?? 0) === 3) {
      expect(after.currentQuarter).toBe(proposal.currentQuarter + 1);
      expect(after.round?.stage).toBe("round-start");
    } else {
      expect(after.round?.spotlightsCompleted).toBe(
        (proposal.round?.spotlightsCompleted ?? 0) + 1,
      );
    }
  });
});
