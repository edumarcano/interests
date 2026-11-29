import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  asPlayerId,
  type CommandAckResult,
  type MatchPlayerView,
} from "@interests/shared";
import { type Socket as ClientSocket, io as ioClient } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer } from "../src/createServer.js";
import { runMigrations } from "../src/persistence/sqlite/migrations.js";
import { openDatabase } from "../src/persistence/sqlite/openDatabase.js";
import { SqliteLobbyRepository } from "../src/persistence/sqlite/SqliteLobbyRepository.js";
import { SqliteMatchRepository } from "../src/persistence/sqlite/SqliteMatchRepository.js";
import {
  SOCKET_CLIENT_EVENTS,
  SOCKET_ERROR_CODES,
  SOCKET_SERVER_EVENTS,
} from "../src/realtime/socketProtocol.js";
import type { BootstrapPayload } from "../src/realtime/types.js";

const engineFault = vi.hoisted(() => ({ armed: false }));

vi.mock("@interests/engine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@interests/engine")>();
  return {
    ...actual,
    applyPlayerCommand: (
      ...args: Parameters<typeof actual.applyPlayerCommand>
    ) => {
      if (engineFault.armed)
        throw new Error("Invalid executive ownership position");
      return actual.applyPlayerCommand(...args);
    },
  };
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(__dirname, "../migrations");

describe("MatchService engine transition fault boundary", () => {
  let tempDbPath: string;
  let db: ReturnType<typeof openDatabase>;
  let lobbyRepo: SqliteLobbyRepository;
  let matchRepo: SqliteMatchRepository;
  let server: ReturnType<typeof createServer>;
  let serverPort: number;
  const sockets: ClientSocket[] = [];

  beforeEach(async () => {
    engineFault.armed = false;
    tempDbPath = path.join(
      os.tmpdir(),
      `interests-engine-fault-test-${Date.now()}-${Math.random().toString(36).substring(2)}.sqlite`,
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
    });
    await server.fastify.listen({ host: "127.0.0.1", port: 0 });
    const address = server.fastify.server.address();
    serverPort = typeof address === "object" && address ? address.port : 3000;
  });

  afterEach(async () => {
    engineFault.armed = false;
    vi.restoreAllMocks();
    for (const socket of sockets) if (socket.connected) socket.disconnect();
    sockets.length = 0;
    await server.close();
    db.close();
    for (const file of [tempDbPath, `${tempDbPath}-wal`, `${tempDbPath}-shm`])
      try {
        if (fs.existsSync(file)) fs.unlinkSync(file);
      } catch {
        // ignore temporary file cleanup errors
      }
  });

  async function startedMatch() {
    const host = await server.fastify.inject({
      method: "POST",
      url: "/api/rooms",
      payload: { nickname: "Host" },
    });
    const roomCode = JSON.parse(host.body).room.code as string;
    const cookies = [
      host.cookies.find((c) => c.name === "interests_session")!.value,
    ];
    for (const nickname of ["Player2", "Player3", "Player4"]) {
      const joined = await server.fastify.inject({
        method: "POST",
        url: `/api/rooms/${roomCode}/join`,
        payload: { nickname },
      });
      cookies.push(
        joined.cookies.find((c) => c.name === "interests_session")!.value,
      );
    }
    const clients: ClientSocket[] = [];
    for (const cookie of cookies) {
      const { socket, bootstrap } = await new Promise<{
        socket: ClientSocket;
        bootstrap: BootstrapPayload;
      }>((resolve, reject) => {
        const socket = ioClient(`http://127.0.0.1:${serverPort}`, {
          transports: ["websocket"],
          extraHeaders: {
            cookie: `interests_session=${cookie}`,
            origin: `http://127.0.0.1:${serverPort}`,
          },
          auth: { protocolVersion: "1", roomCode },
          forceNew: true,
        });
        sockets.push(socket);
        socket.once(SOCKET_SERVER_EVENTS.BOOTSTRAP, (bootstrap) =>
          resolve({ socket, bootstrap }),
        );
        socket.once("connect_error", reject);
      });
      await new Promise<void>((resolve, reject) =>
        socket.emit(
          SOCKET_CLIENT_EVENTS.SYNCHRONIZE,
          { connectionGeneration: bootstrap.self.connectionGeneration },
          (res: { ok: boolean }) =>
            res?.ok ? resolve() : reject(new Error("Sync failed")),
        ),
      );
      clients.push(socket);
    }
    const started = await server.fastify.inject({
      method: "POST",
      url: `/api/rooms/${roomCode}/start`,
      cookies: { interests_session: cookies[0]! },
    });
    expect(started.statusCode).toBe(200);
    const views: MatchPlayerView[] = [];
    for (const cookie of cookies) {
      const view = await server.fastify.inject({
        method: "GET",
        url: `/api/rooms/${roomCode}/match`,
        cookies: { interests_session: cookie },
      });
      views.push(JSON.parse(view.body).match as MatchPlayerView);
    }
    return { roomCode, clients, views };
  }

  function emit(socket: ClientSocket, envelope: unknown) {
    return new Promise<CommandAckResult>((resolve) =>
      socket.emit(SOCKET_CLIENT_EVENTS.COMMAND, envelope, resolve),
    );
  }

  it("contains an unexpected engine throw without a gameplay rejection, receipt, commit or leaked detail", async () => {
    const { roomCode, clients, views } = await startedMatch();
    const first = await emit(clients[0]!, {
      commandId: "11111111-1111-4111-8111-111111111111",
      expectedRevision: 0,
      command: {
        type: "CHOOSE_OBJECTIVE",
        objectiveId: views[0]!.self.offeredObjectiveIds[0],
      },
    });
    expect(first).toMatchObject({ ok: true, revision: 1 });
    const before = matchRepo.findMatchByRoomCode(roomCode)!;
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const envelope = {
      commandId: "22222222-2222-4222-8222-222222222222",
      expectedRevision: 1,
      command: {
        type: "CHOOSE_OBJECTIVE",
        objectiveId: views[1]!.self.offeredObjectiveIds[0],
      },
    };
    engineFault.armed = true;
    const fault = await emit(clients[1]!, envelope);
    expect(fault).toEqual({
      ok: false,
      commandId: envelope.commandId,
      error: {
        code: SOCKET_ERROR_CODES.INTERNAL_ERROR,
        message: "An internal error occurred while executing command",
      },
      revision: 1,
    });
    expect(JSON.stringify(fault)).not.toContain("executive");
    expect(logged).toHaveBeenCalledWith(
      "Engine command transition fault",
      expect.objectContaining({
        roomCode,
        matchId: before.match.id,
        actorPlayerId: "player-2",
        commandId: envelope.commandId,
        commandType: "CHOOSE_OBJECTIVE",
        revision: 1,
        error: expect.objectContaining({
          message: "Invalid executive ownership position",
        }),
      }),
    );
    const after = matchRepo.findMatchByRoomCode(roomCode)!;
    expect(after.match.revision).toBe(1);
    expect(after.match.snapshotJson).toBe(before.match.snapshotJson);
    expect(
      matchRepo.findCommandReceipt(
        after.match.id,
        asPlayerId("player-2"),
        envelope.commandId,
      ),
    ).toBeNull();
    expect(lobbyRepo.getPauseReasons(roomCode)).toEqual([]);

    engineFault.armed = false;
    const retried = await emit(clients[1]!, envelope);
    expect(retried).toMatchObject({ ok: true, revision: 2 });
  });
});
