import type {
  ClientEvent,
  RoomSnapshot,
  ServerMessage,
} from "@interests/v2-protocol";
import type { LoanPrincipal } from "@interests/v2-rules";
import { useCallback, useEffect, useRef, useState } from "react";
import { SoundKit } from "./audio";
import {
  buildWebSocketUrl,
  clearStoredSession,
  createRoom,
  joinRoom,
  leaveRoom,
  loadStoredSession,
  type StoredSession,
  saveStoredSession,
} from "./client";
import { FocalCard } from "./components/FocalCard";
import { EntryView, LobbyRoomView } from "./components/LobbyScreen";
import { SheetDrawer, type SheetId } from "./components/Sheets";
import { formatEconomyLabel, formatMoney } from "./format";

const ROOM_CODE_PATTERN = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;

function getInitialRoomParam(): string {
  try {
    const raw = new URLSearchParams(window.location.search).get("room") ?? "";
    return raw
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 4);
  } catch {
    return "";
  }
}

export function App() {
  const [session, setSession] = useState<StoredSession | null>(() => {
    const inviteCode = getInitialRoomParam();
    const stored = loadStoredSession();
    if (
      ROOM_CODE_PATTERN.test(inviteCode) &&
      stored &&
      stored.code !== inviteCode
    ) {
      clearStoredSession();
      return null;
    }
    return stored;
  });
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [activeSheet, setActiveSheet] = useState<SheetId>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const soundRef = useRef<SoundKit | null>(null);
  if (!soundRef.current) {
    soundRef.current = new SoundKit();
  }
  const [muted, setMuted] = useState(
    () => soundRef.current?.isMuted() ?? false,
  );

  const wsRef = useRef<WebSocket | null>(null);
  const prevSnapRef = useRef<RoomSnapshot | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const clockOffsetRef = useRef<number>(0);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2_600);
  }, []);

  const unlockAudio = useCallback(() => {
    soundRef.current?.unlock();
  }, []);

  const handleToggleMute = useCallback(() => {
    const nextMuted = soundRef.current?.toggleMute() ?? false;
    setMuted(nextMuted);
    if (!nextMuted) {
      soundRef.current?.unlock();
      soundRef.current?.play("coinClink");
    }
  }, []);

  // Tick live countdown every 200ms while an auction or round slip is active
  const phase = snapshot?.phase;
  useEffect(() => {
    if (phase !== "AUCTION" && phase !== "ROUND_SLIP") {
      return;
    }
    setNowMs(Date.now() + clockOffsetRef.current);
    const id = window.setInterval(
      () => setNowMs(Date.now() + clockOffsetRef.current),
      200,
    );
    return () => window.clearInterval(id);
  }, [phase]);

  // Play tactile audio cues on authoritative state transitions
  const playTransitionCues = useCallback(
    (prev: RoomSnapshot | null, next: RoomSnapshot) => {
      const sound = soundRef.current;
      if (!sound || !prev) return;

      if (next.phase === "ROUND_SLIP" && prev.phase !== "ROUND_SLIP") {
        sound.play("paperRustle");
        return;
      }

      const prevLoanIds = new Set(
        prev.players.flatMap((p) => p.activeLoans.map((l) => l.id)),
      );
      const loanFunded = next.players.some((p) =>
        p.activeLoans.some((l) => !prevLoanIds.has(l.id)),
      );

      if (next.phase === "AUCTION") {
        if (loanFunded) {
          sound.play("coinClink");
          return;
        }
        const started = prev.phase !== "AUCTION";
        const bidIncreased =
          (next.activeAuction?.bidCount ?? 0) >
          (prev.activeAuction?.bidCount ?? 0);
        if (started || bidIncreased) {
          sound.play("brassBell");
          return;
        }
      }

      if (next.phase === "TURN") {
        const deedBought =
          next.players.reduce((s, p) => s + p.deeds.length, 0) >
          prev.players.reduce((s, p) => s + p.deeds.length, 0);
        if (deedBought || loanFunded) {
          sound.play("coinClink");
          return;
        }
        const enteredTurn = prev.phase !== "TURN";
        const newDeed =
          next.focalCard?.instanceId &&
          next.focalCard.instanceId !== prev.focalCard?.instanceId;
        if (enteredTurn || newDeed) {
          sound.play("cardSlide");
        }
      }
    },
    [],
  );

  // WebSocket lifecycle with exponential-backoff reconnect using seatToken
  useEffect(() => {
    if (!session) return;

    let cancelled = false;
    let reconnectAttempt = 0;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    const connect = () => {
      if (cancelled) return;
      const ws = new WebSocket(
        buildWebSocketUrl(session.code, session.seatToken),
      );
      wsRef.current = ws;

      ws.addEventListener("open", () => {
        if (cancelled) {
          ws.close();
          return;
        }
        reconnectAttempt = 0;
        setConnected(true);
        ws.send(JSON.stringify({ type: "PING" }));
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "PING" }));
          }
        }, 25_000);
      });

      ws.addEventListener("message", (event) => {
        if (typeof event.data !== "string") return;
        let msg: ServerMessage;
        try {
          msg = JSON.parse(event.data) as ServerMessage;
        } catch {
          return;
        }
        if (msg.type === "SNAPSHOT") {
          playTransitionCues(prevSnapRef.current, msg.snapshot);
          prevSnapRef.current = msg.snapshot;
          setSnapshot(msg.snapshot);
          setNowMs(Date.now() + clockOffsetRef.current);
        } else if (msg.type === "PONG") {
          clockOffsetRef.current = msg.serverNowMs - Date.now();
        } else if (msg.type === "ERROR") {
          showToast(msg.message);
        }
      });

      ws.addEventListener("close", () => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        setConnected(false);
        if (!cancelled) {
          const delay = Math.min(5_000, 500 * 2 ** reconnectAttempt);
          reconnectAttempt += 1;
          reconnectTimer = window.setTimeout(connect, delay);
        }
      });
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      wsRef.current?.close();
      wsRef.current = null;
      setConnected(false);
    };
  }, [session, playTransitionCues, showToast]);

  const sendEvent = useCallback(
    (event: ClientEvent) => {
      unlockAudio();
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        showToast("Reconnecting to table…");
        return;
      }
      ws.send(JSON.stringify(event));
    },
    [showToast, unlockAudio],
  );

  const handleCreate = async (displayName: string) => {
    unlockAudio();
    setSubmitting(true);
    setEntryError(null);
    try {
      const joined = await createRoom(displayName);
      const nextSession: StoredSession = {
        code: joined.code,
        playerId: joined.playerId,
        seatToken: joined.seatToken,
        displayName,
      };
      saveStoredSession(nextSession);
      setSession(nextSession);
    } catch (err) {
      setEntryError(
        err instanceof Error ? err.message : "Could not create room",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoin = async (code: string, displayName: string) => {
    unlockAudio();
    setSubmitting(true);
    setEntryError(null);
    try {
      const joined = await joinRoom(code, displayName);
      const nextSession: StoredSession = {
        code: joined.code,
        playerId: joined.playerId,
        seatToken: joined.seatToken,
        displayName,
      };
      saveStoredSession(nextSession);
      setSession(nextSession);
    } catch (err) {
      setEntryError(err instanceof Error ? err.message : "Could not join room");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLeave = () => {
    if (session && snapshot?.phase === "LOBBY") {
      void leaveRoom(session.code, session.seatToken);
    }
    clearStoredSession();
    prevSnapRef.current = null;
    setActiveSheet(null);
    setSnapshot(null);
    setSession(null);
  };

  const handleRequestLoan = (principal: LoanPrincipal) => {
    sendEvent({ type: "REQUEST_LOAN", principal });
  };

  if (!session) {
    return (
      <div className="app-shell">
        <EntryView
          initialRoomCode={getInitialRoomParam()}
          initialDisplayName=""
          submitting={submitting}
          error={entryError}
          onCreate={(name) => void handleCreate(name)}
          onJoin={(code, name) => void handleJoin(code, name)}
        />
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="app-shell">
        <main className="lobby-wrap">
          <div className="ivory-card" style={{ textAlign: "center" }}>
            <h2 className="card-title">Room {session.code}</h2>
            <p className="card-meta" style={{ margin: 0 }}>
              {connected ? "Loading table…" : "Connecting to table…"}
            </p>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleLeave}
              style={{
                color: "var(--ink-primary)",
                borderColor: "rgba(22,30,26,0.2)",
              }}
            >
              Back
            </button>
          </div>
        </main>
      </div>
    );
  }

  if (snapshot.phase === "LOBBY") {
    return (
      <div className="app-shell">
        {toast && <div className="toast-banner">{toast}</div>}
        <LobbyRoomView
          snapshot={snapshot}
          isConnected={connected}
          muted={muted}
          onToggleMute={handleToggleMute}
          onStartMatch={() => sendEvent({ type: "START_MATCH" })}
          onLeave={handleLeave}
        />
      </div>
    );
  }

  const me = snapshot.players.find((p) => p.id === snapshot.myPlayerId) ?? null;
  const isMyTurn =
    snapshot.phase === "TURN" &&
    snapshot.activePlayerId === snapshot.myPlayerId;
  const activeIndex = snapshot.players.findIndex(
    (p) => p.id === snapshot.activePlayerId,
  );
  const auction = snapshot.activeAuction;
  const myBuyingPower = me ? me.cash + me.indexShares * snapshot.indexPrice : 0;
  const canBid =
    snapshot.phase === "AUCTION" &&
    auction !== null &&
    me !== null &&
    auction.sellerPlayerId !== me.id &&
    auction.highBidderId !== me.id &&
    myBuyingPower >= auction.nextBid;

  const economyClass = snapshot.economy.toLowerCase();
  const forecastClass = snapshot.nextEconomyForecast?.toLowerCase();

  return (
    <div className="app-shell" onPointerDown={unlockAudio}>
      {toast && <div className="toast-banner">{toast}</div>}

      <header className="whisper-strip">
        <div className="whisper-left">
          <span className="round-label mono">
            R{snapshot.round}/{snapshot.maxRounds}
          </span>
          <span className={`economy-pill ${economyClass}`}>
            {formatEconomyLabel(snapshot.economy)}
            {forecastClass && (
              <span
                className={`forecast-dot ${forecastClass}`}
                title={`Next round: ${snapshot.nextEconomyForecast}`}
              />
            )}
          </span>
        </div>

        <div className="whisper-right">
          <div className="player-pips" title="Player turn progress">
            {snapshot.players.map((player, index) => {
              const isActive = player.id === snapshot.activePlayerId;
              const isDone =
                snapshot.phase === "TURN" &&
                activeIndex !== -1 &&
                index < activeIndex;
              return (
                <span
                  key={player.id}
                  title={player.name}
                  className={[
                    "pip",
                    isActive ? "active" : isDone ? "done" : "",
                    player.connected ? "" : "offline",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                />
              );
            })}
          </div>
          <button
            type="button"
            className="mute-btn"
            aria-label={muted ? "Unmute sound" : "Mute sound"}
            aria-pressed={muted}
            onClick={handleToggleMute}
          >
            {muted ? "🔇" : "🔔"}
          </button>
        </div>
      </header>

      {!connected && <div className="reconnect-banner">Reconnecting…</div>}

      <main className="center-stage">
        <FocalCard
          snapshot={snapshot}
          nowMs={nowMs}
          onFundLoan={(loanRequestId) =>
            sendEvent({ type: "FUND_LOAN", loanRequestId })
          }
          onOpenLoanSheet={() => setActiveSheet("hand")}
          onPassTurn={() => sendEvent({ type: "PASS_TURN" })}
          onLeave={handleLeave}
        />
      </main>

      <footer className="bottom-tray">
        <div className="tray-top">
          <div className="cash-display">
            <span className="cash-label">Cash</span>
            <span className="cash-amount" data-testid="my-cash">
              {formatMoney(me?.cash ?? 0)}
            </span>
          </div>
          <div className="sheet-triggers">
            {(["hand", "goal", "table", "economy"] as const).map((sheetId) => (
              <button
                key={sheetId}
                type="button"
                className={`sheet-chip ${activeSheet === sheetId ? "active" : ""}`}
                onClick={() =>
                  setActiveSheet((prev) => (prev === sheetId ? null : sheetId))
                }
              >
                {sheetId === "hand"
                  ? "Hand"
                  : sheetId === "goal"
                    ? "Goal"
                    : sheetId === "table"
                      ? "Table"
                      : "Econ"}
              </button>
            ))}
          </div>
        </div>

        {snapshot.phase === "TURN" && isMyTurn && snapshot.focalCard && (
          <div className="tray-actions">
            <button
              type="button"
              className="btn-primary"
              disabled={(me?.cash ?? 0) < snapshot.focalCard.cost}
              onClick={() => sendEvent({ type: "BUY_DEED" })}
            >
              Buy {formatMoney(snapshot.focalCard.cost)}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => sendEvent({ type: "SEND_TO_AUCTION" })}
            >
              Auction 15s
            </button>
          </div>
        )}

        {snapshot.phase === "TURN" && isMyTurn && !snapshot.focalCard && (
          <div className="tray-actions single">
            <button
              type="button"
              className="btn-primary"
              onClick={() => sendEvent({ type: "PASS_TURN" })}
            >
              Pass Turn
            </button>
          </div>
        )}

        {snapshot.phase === "TURN" && !isMyTurn && (
          <div className="waiting-strip">
            Watching{" "}
            <strong>
              {snapshot.players.find((p) => p.id === snapshot.activePlayerId)
                ?.name ?? "player"}
            </strong>
            's turn
          </div>
        )}

        {snapshot.phase === "AUCTION" &&
          auction &&
          (auction.sellerPlayerId === me?.id ? (
            <div className="waiting-strip">You sent this deed to auction</div>
          ) : (
            <div className="tray-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={!canBid}
                onClick={() => sendEvent({ type: "PLACE_BID" })}
              >
                {auction.highBidderId === me?.id
                  ? "High Bidder"
                  : `Bid ${formatMoney(auction.nextBid)}`}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setActiveSheet("hand")}
              >
                Hand
              </button>
            </div>
          ))}

        {snapshot.phase === "ROUND_SLIP" && (
          <div className="tray-actions single">
            <button
              type="button"
              className="btn-primary"
              disabled={me?.ready ?? false}
              onClick={() => sendEvent({ type: "READY_NEXT_ROUND" })}
            >
              {me?.ready ? "Waiting for others…" : "Ready for Next Round"}
            </button>
          </div>
        )}

        {snapshot.phase === "FINISHED" && (
          <div className="waiting-strip">Game over — thanks for playing</div>
        )}
      </footer>

      <SheetDrawer
        sheet={activeSheet}
        snapshot={snapshot}
        onClose={() => setActiveSheet(null)}
        onTradeIndex={(deltaShares) =>
          sendEvent({ type: "TRADE_INDEX", deltaShares })
        }
        onSellDeed={(deedId) => sendEvent({ type: "SELL_DEED", deedId })}
        onRequestLoan={handleRequestLoan}
      />
    </div>
  );
}
