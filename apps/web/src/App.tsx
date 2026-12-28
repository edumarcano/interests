import {
  type ClientEvent,
  PROTOCOL_VERSION,
  type RoomSnapshot,
  type ServerMessage,
} from "@interests/v2-protocol";
import {
  BUYOUT_FINDERS_FEE,
  DEED_CONDITION_MODIFIERS,
  FLASH_DIP_PRICE,
  getBrokerCut,
  type LoanPrincipal,
  NEIGHBORHOOD_LABELS,
  type Neighborhood,
  RENOVATION_COST,
  RENOVATION_SKIP_BONUS,
} from "@interests/v2-rules";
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
import { FocalCard, getBuyoutTargetChoices } from "./components/FocalCard";
import {
  ChevronRightIcon,
  FeedCategoryIcon,
  GoalIcon,
  HandIcon,
  RulesIcon,
  SoundOffIcon,
  SoundOnIcon,
  TableIcon,
  TimerIcon,
} from "./components/Icons";
import { EntryView, LobbyRoomView } from "./components/LobbyScreen";
import {
  type HandTab,
  renderStyledLogText,
  SheetDrawer,
  type SheetId,
} from "./components/Sheets";
import {
  formatCountdownSeconds,
  formatEconomyLabel,
  formatEconomyShort,
  formatMoney,
  formatSignedMoney,
} from "./format";
import {
  getAuctionBidImpact,
  getEffectiveAssetPayout,
  getEventPersonalPreview,
  getFreezeChoicePreview,
  getGoalProgress,
  getTierShiftHint,
} from "./previews";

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
  const [toast, setToast] = useState<{
    message: string;
    tone: "error" | "info";
  } | null>(null);
  const [activeSheet, setActiveSheet] = useState<SheetId>(null);
  const [handTab, setHandTab] = useState<HandTab>("assets");
  const [tradeQty, setTradeQty] = useState(1);
  const [feedPulsing, setFeedPulsing] = useState(false);
  const [eventChoice, setEventChoice] = useState<{
    cardId: string | null;
    dipShares: number;
    neighborhood: Neighborhood;
    renovationDeedId: string | null;
    buyoutTarget: { targetPlayerId: string; deedId: string } | null;
  }>({
    cardId: null,
    dipShares: 1,
    neighborhood: "DOWNTOWN",
    renovationDeedId: null,
    buyoutTarget: null,
  });
  const [bidChoice, setBidChoice] = useState<{
    deedId: string | null;
    amount: number;
  }>({ deedId: null, amount: 0 });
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
  const feedPulseTimerRef = useRef<number | null>(null);
  const lastSeenLogIdRef = useRef<number | null>(null);
  const clockOffsetRef = useRef<number>(0);

  const showToast = useCallback(
    (message: string, tone: "error" | "info" = "error") => {
      setToast({ message, tone });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => setToast(null), 2_600);
    },
    [],
  );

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

  // Derive per-card interactive event selections so switching cards auto-resets
  const focalCardId =
    snapshot?.publicEventCard?.instanceId ??
    snapshot?.myPrivateDeed?.instanceId ??
    null;
  const activeChoice =
    eventChoice.cardId === focalCardId
      ? eventChoice
      : {
          cardId: focalCardId,
          dipShares: 1,
          neighborhood: "DOWNTOWN" as Neighborhood,
          renovationDeedId: null,
          buyoutTarget: null,
        };
  const selectedDipShares = activeChoice.dipShares;
  const selectedNeighborhood = activeChoice.neighborhood;
  const selectedRenovationDeedId = activeChoice.renovationDeedId;
  const selectedBuyoutTarget = activeChoice.buyoutTarget;

  const setSelectedDipShares = (dipShares: number) =>
    setEventChoice({ ...activeChoice, cardId: focalCardId, dipShares });
  const setSelectedNeighborhood = (neighborhood: Neighborhood) =>
    setEventChoice({ ...activeChoice, cardId: focalCardId, neighborhood });
  const setSelectedRenovationDeedId = (renovationDeedId: string | null) =>
    setEventChoice({ ...activeChoice, cardId: focalCardId, renovationDeedId });
  const setSelectedBuyoutTarget = (
    buyoutTarget: { targetPlayerId: string; deedId: string } | null,
  ) => setEventChoice({ ...activeChoice, cardId: focalCardId, buyoutTarget });

  const auctionDeedId = snapshot?.activeAuction?.deed.instanceId ?? null;
  const auctionMinBid = snapshot?.activeAuction?.minBid ?? 0;
  const sealedBidAmount =
    bidChoice.deedId === auctionDeedId && bidChoice.amount >= auctionMinBid
      ? bidChoice.amount
      : auctionMinBid;
  const setSealedBidAmount = (amount: number) =>
    setBidChoice({ deedId: auctionDeedId, amount });

  // Tick live countdown every 200ms while an auction, buyout, or reveal timer is active
  const phase = snapshot?.phase;
  useEffect(() => {
    if (phase !== "AUCTION" && phase !== "BUYOUT" && phase !== "REVEAL") {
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

      if (next.phase === "BUYOUT" && prev.phase !== "BUYOUT") {
        sound.play("brassBell");
        return;
      }

      if (next.phase === "REVEAL" && prev.phase !== "REVEAL") {
        if (
          next.lastReveal?.kind === "AUCTION" ||
          next.lastReveal?.kind === "BUYOUT"
        ) {
          sound.play("brassBell");
        } else {
          sound.play("cardSlide");
        }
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
        if (prev.phase !== "AUCTION") {
          sound.play("brassBell");
          return;
        }
      }

      if (next.phase === "TURN") {
        if (
          prev.myInspectedCondition === null &&
          next.myInspectedCondition !== null
        ) {
          sound.play("paperRustle");
          return;
        }
        const deedBought =
          next.players.reduce((s, p) => s + p.deeds.length, 0) >
          prev.players.reduce((s, p) => s + p.deeds.length, 0);
        if (deedBought || loanFunded || next.myCash > prev.myCash) {
          sound.play("coinClink");
          return;
        }
        const enteredTurn = prev.phase !== "TURN";
        const newCard =
          (next.publicEventCard?.instanceId &&
            next.publicEventCard.instanceId !==
              prev.publicEventCard?.instanceId) ||
          (next.myPrivateDeed?.instanceId &&
            next.myPrivateDeed.instanceId !== prev.myPrivateDeed?.instanceId);
        if (enteredTurn || newCard) {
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
          if (msg.snapshot.protocolVersion === PROTOCOL_VERSION) {
            playTransitionCues(prevSnapRef.current, msg.snapshot);
            const newestId =
              msg.snapshot.recentLog[msg.snapshot.recentLog.length - 1]?.id ??
              null;
            if (
              lastSeenLogIdRef.current !== null &&
              newestId !== null &&
              newestId > lastSeenLogIdRef.current
            ) {
              setFeedPulsing(true);
              if (feedPulseTimerRef.current !== null) {
                window.clearTimeout(feedPulseTimerRef.current);
              }
              feedPulseTimerRef.current = window.setTimeout(
                () => setFeedPulsing(false),
                1_500,
              );
            }
            if (newestId !== null) {
              lastSeenLogIdRef.current = newestId;
            }
          }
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
    if (
      session &&
      snapshot?.protocolVersion === PROTOCOL_VERSION &&
      snapshot.phase === "LOBBY"
    ) {
      void leaveRoom(session.code, session.seatToken);
    }
    clearStoredSession();
    prevSnapRef.current = null;
    lastSeenLogIdRef.current = null;
    setActiveSheet(null);
    setHandTab("assets");
    setTradeQty(1);
    setSnapshot(null);
    setSession(null);
  };

  const toggleSheet = useCallback((target: Exclude<SheetId, null>) => {
    setActiveSheet((prev) => {
      const next = prev === target ? null : target;
      if (next !== "hand") {
        setTradeQty(1);
      }
      return next;
    });
  }, []);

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

  if (snapshot.protocolVersion !== PROTOCOL_VERSION) {
    return (
      <div className="app-shell">
        <main className="lobby-wrap">
          <div className="ivory-card" style={{ textAlign: "center" }}>
            <h2 className="card-title">Update Required</h2>
            <p className="card-meta" style={{ margin: 0 }}>
              This app and game server are on different versions. Reload to get
              the latest update, or leave this room.
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleLeave}
              style={{
                color: "var(--ink-primary)",
                borderColor: "rgba(22,30,26,0.2)",
              }}
            >
              Leave Room
            </button>
          </div>
        </main>
      </div>
    );
  }

  if (snapshot.phase === "LOBBY") {
    return (
      <div className="app-shell">
        {toast && (
          <div className={`toast-banner ${toast.tone}`}>{toast.message}</div>
        )}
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
  const buyout = snapshot.activeBuyout;
  const latestEntry = snapshot.recentLog[snapshot.recentLog.length - 1] ?? null;
  const prevEntry =
    snapshot.recentLog.length >= 2
      ? (snapshot.recentLog[snapshot.recentLog.length - 2] ?? null)
      : null;

  const myMaxBid =
    me !== null
      ? Math.floor(
          (snapshot.myCash + me.indexShares * snapshot.indexPrice) / 1_000,
        ) * 1_000
      : 0;
  const canLockBid =
    snapshot.phase === "AUCTION" &&
    auction !== null &&
    me !== null &&
    auction.sellerPlayerId !== me.id &&
    snapshot.myAuctionSubmission === null &&
    myMaxBid >= auction.minBid &&
    sealedBidAmount >= auction.minBid &&
    sealedBidAmount <= myMaxBid;

  const selectedBuyoutChoice =
    snapshot.phase === "TURN" &&
    snapshot.publicEventCard?.eventId === "evt-buyout-offer" &&
    selectedBuyoutTarget !== null
      ? (getBuyoutTargetChoices(snapshot, snapshot.myCash).find(
          (c) =>
            c.playerId === selectedBuyoutTarget.targetPlayerId &&
            c.deedId === selectedBuyoutTarget.deedId &&
            c.affordable,
        ) ?? null)
      : null;

  const economyClass = snapshot.economy.toLowerCase();
  const forecastClass = snapshot.nextEconomyForecast?.toLowerCase();
  const showFeed =
    snapshot.phase !== "GOAL_SELECT" &&
    snapshot.phase !== "ROUND_SLIP" &&
    snapshot.phase !== "FINISHED";

  const activeTimerMs =
    snapshot.phase === "AUCTION" && auction
      ? auction.endsAtMs
      : snapshot.phase === "BUYOUT" && buyout
        ? buyout.endsAtMs
        : null;
  const activeTimerSecs =
    activeTimerMs !== null
      ? formatCountdownSeconds(activeTimerMs, nowMs)
      : null;

  // Contextual "After:" preview beneath Cash for variable steppers & active selections
  let cashPreview: { text: string; tone: "neutral" | "warn" | "neg" } | null =
    null;
  if (
    activeSheet === "hand" &&
    handTab === "assets" &&
    me &&
    isMyTurn &&
    !snapshot.hasTradedIndexThisTurn
  ) {
    const maxBuy = Math.floor(snapshot.myCash / snapshot.indexPrice);
    const maxQty = Math.max(1, maxBuy, me.indexShares);
    const clampedQty = Math.min(Math.max(1, tradeQty), maxQty);
    if (clampedQty > 1) {
      const cost = clampedQty * snapshot.indexPrice;
      if (snapshot.myCash >= cost) {
        cashPreview = {
          text: `Buy ${clampedQty} → ${formatMoney(snapshot.myCash - cost)}`,
          tone: "neutral",
        };
      }
    }
  } else if (
    snapshot.phase === "AUCTION" &&
    auction &&
    me &&
    auction.sellerPlayerId !== me.id &&
    snapshot.myAuctionSubmission === null &&
    myMaxBid >= auction.minBid
  ) {
    const impact = getAuctionBidImpact(snapshot, sealedBidAmount);
    cashPreview = {
      text:
        impact.sharesSold > 0
          ? `After: ${formatMoney(impact.cashAfter)} (−${impact.sharesSold} sh)`
          : `After: ${formatMoney(impact.cashAfter)}${impact.tierShift ? ` (${impact.tierShift})` : ""}`,
      tone: impact.sharesSold > 0 ? "warn" : "neutral",
    };
  } else if (
    snapshot.phase === "TURN" &&
    isMyTurn &&
    snapshot.publicEventCard?.eventId === "evt-flash-dip" &&
    snapshot.myCash >= selectedDipShares * FLASH_DIP_PRICE
  ) {
    const after = snapshot.myCash - selectedDipShares * FLASH_DIP_PRICE;
    cashPreview = {
      text: `After: ${formatMoney(after)}`,
      tone: "neutral",
    };
  } else if (selectedBuyoutChoice) {
    const after = snapshot.myCash - selectedBuyoutChoice.offerPrice;
    const shift = getTierShiftHint(snapshot.myCash, after);
    cashPreview = {
      text: `If sold: ${formatMoney(after)}${shift ? ` (${shift})` : ""}`,
      tone: "neutral",
    };
  }

  const privateDeed = snapshot.myPrivateDeed;
  const privateDeedPayout = privateDeed
    ? getEffectiveAssetPayout(
        privateDeed,
        snapshot.economy,
        snapshot.myInspectedCondition,
      )
    : 0;
  const eventPersonalPreview = getEventPersonalPreview(
    snapshot,
    selectedNeighborhood,
  );
  const freezePreview =
    snapshot.publicEventCard?.eventId === "evt-surprise-bill"
      ? getFreezeChoicePreview(snapshot)
      : null;

  const hasActiveLoan =
    me?.activeLoans.some((l) => l.borrowerId === me.id) ?? false;
  const loanDueNow =
    me?.activeLoans.some(
      (l) => l.borrowerId === me.id && l.dueRound <= snapshot.round,
    ) ?? false;
  const goalProgress = getGoalProgress(snapshot);
  const hasOfflinePlayer = snapshot.players.some((p) => !p.connected);

  return (
    <div className="app-shell" onPointerDown={unlockAudio}>
      <header className="whisper-strip">
        <div className="whisper-left">
          <span className="round-label mono">
            {snapshot.phase === "GOAL_SELECT"
              ? "Setup"
              : `R${snapshot.round}/${snapshot.maxRounds}`}
          </span>
          {activeSheet !== null && activeTimerSecs !== null ? (
            <span
              className={`header-timer-pill mono ${activeTimerSecs <= 4 ? "urgent" : ""}`}
            >
              <TimerIcon size={12} />
              {activeTimerSecs}s
            </span>
          ) : (
            snapshot.phase !== "GOAL_SELECT" && (
              <button
                type="button"
                className={`economy-pill ${economyClass} ${activeSheet === "economy" ? "sheet-open" : ""}`}
                aria-label="Economy reference"
                onClick={() => toggleSheet("economy")}
              >
                <span className="econ-label-full">
                  {formatEconomyLabel(snapshot.economy)}
                </span>
                <span className="econ-label-short">
                  {formatEconomyShort(snapshot.economy)}
                </span>
                {snapshot.nextEconomyForecast && forecastClass && (
                  <span className={`forecast-tag ${forecastClass}`}>
                    → {formatEconomyShort(snapshot.nextEconomyForecast)}
                  </span>
                )}
              </button>
            )
          )}
        </div>

        <div className="whisper-right">
          {snapshot.phase !== "FINISHED" && (
            <div className="player-pips" title="Player progress">
              {snapshot.players.map((player, index) => {
                const isSelf = player.id === snapshot.myPlayerId;
                const isReadyPhase =
                  snapshot.phase === "GOAL_SELECT" ||
                  snapshot.phase === "ROUND_SLIP";
                const isActive =
                  !isReadyPhase && player.id === snapshot.activePlayerId;
                const isDone = isReadyPhase
                  ? player.ready
                  : snapshot.phase === "TURN" &&
                    activeIndex !== -1 &&
                    index < activeIndex;
                return (
                  <span
                    key={player.id}
                    title={player.name}
                    className={[
                      "pip",
                      isActive ? "active" : isDone ? "done" : "",
                      isSelf ? "self" : "",
                      player.connected ? "" : "offline",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  />
                );
              })}
            </div>
          )}
          <button
            type="button"
            className={`mute-btn ${activeSheet === "rules" ? "active" : ""}`}
            aria-label="How to play"
            onClick={() => toggleSheet("rules")}
          >
            <RulesIcon size={16} />
          </button>
          <button
            type="button"
            className="mute-btn"
            aria-label={muted ? "Unmute sound" : "Mute sound"}
            aria-pressed={muted}
            onClick={handleToggleMute}
          >
            {muted ? <SoundOffIcon size={16} /> : <SoundOnIcon size={16} />}
          </button>
        </div>
      </header>

      <div className="stage-viewport">
        {showFeed && (
          <button
            type="button"
            className={`table-feed-ticker ${feedPulsing ? "feed-pulse" : ""}`}
            data-testid="table-feed-ticker"
            aria-label="Open table log"
            onClick={() => toggleSheet("log")}
          >
            <span className="feed-content">
              <span className="feed-line-primary">
                <span className="feed-icon">
                  <FeedCategoryIcon
                    category={latestEntry?.category ?? "ROUND"}
                    size={13}
                  />
                </span>
                <span className="feed-text">
                  {latestEntry
                    ? renderStyledLogText(latestEntry.text)
                    : "Match underway — tap for table log"}
                </span>
              </span>
              <span className="feed-line-secondary">
                {prevEntry
                  ? renderStyledLogText(prevEntry.text)
                  : "Tap feed anytime for round-by-round history"}
              </span>
            </span>
            <span className="feed-chevron" aria-hidden="true">
              <ChevronRightIcon size={14} />
            </span>
          </button>
        )}

        {toast && (
          <div className={`toast-banner ${toast.tone}`} role="status">
            {toast.message}
          </div>
        )}

        {!connected && <div className="reconnect-banner">Reconnecting…</div>}

        <main className="center-stage">
          <FocalCard
            snapshot={snapshot}
            nowMs={nowMs}
            selectedDipShares={selectedDipShares}
            onSelectDipShares={setSelectedDipShares}
            selectedNeighborhood={selectedNeighborhood}
            onSelectNeighborhood={setSelectedNeighborhood}
            selectedRenovationDeedId={selectedRenovationDeedId}
            onSelectRenovationDeedId={setSelectedRenovationDeedId}
            selectedBuyoutTarget={selectedBuyoutTarget}
            onSelectBuyoutTarget={setSelectedBuyoutTarget}
            sealedBidAmount={sealedBidAmount}
            onChangeSealedBid={setSealedBidAmount}
            onSelectGoal={(goalId) =>
              sendEvent({ type: "SELECT_GOAL", goalId })
            }
            onInspectDeed={() => sendEvent({ type: "INSPECT_DEED" })}
            onFundLoan={(loanRequestId) =>
              sendEvent({ type: "FUND_LOAN", loanRequestId })
            }
          />
        </main>

        <SheetDrawer
          sheet={activeSheet}
          handTab={handTab}
          onChangeHandTab={setHandTab}
          tradeQty={tradeQty}
          onChangeTradeQty={setTradeQty}
          snapshot={snapshot}
          onClose={() => {
            setActiveSheet(null);
            setTradeQty(1);
          }}
          onTradeIndex={(deltaShares) =>
            sendEvent({ type: "TRADE_INDEX", deltaShares })
          }
          onSellDeed={(deedId) => sendEvent({ type: "SELL_DEED", deedId })}
          onRequestLoan={handleRequestLoan}
          onHostForceAdvance={() => sendEvent({ type: "HOST_FORCE_ADVANCE" })}
        />
      </div>

      <footer className="bottom-tray">
        <div className="tray-top">
          <div className="cash-display">
            <span className="cash-label">Cash</span>
            <span className="cash-amount" data-testid="my-cash">
              {formatMoney(snapshot.myCash)}
            </span>
          </div>
          <div className="sheet-triggers">
            <button
              type="button"
              className={`sheet-chip ${activeSheet === "hand" ? "active" : ""}`}
              data-testid="sheet-tab-hand"
              aria-label="Hand"
              disabled={snapshot.phase === "GOAL_SELECT"}
              onClick={() => toggleSheet("hand")}
            >
              <HandIcon size={13} />
              <span>Hand</span>
              {hasActiveLoan && (
                <span
                  className={`chip-dot ${loanDueNow ? "warn" : "brass"}`}
                  aria-hidden="true"
                />
              )}
            </button>
            <button
              type="button"
              className={`sheet-chip ${activeSheet === "goal" ? "active" : ""}`}
              data-testid="sheet-tab-goal"
              aria-label="Goal"
              disabled={snapshot.phase === "GOAL_SELECT"}
              onClick={() => toggleSheet("goal")}
            >
              <GoalIcon size={13} />
              <span>Goal</span>
              {goalProgress?.status === "met" && (
                <span className="chip-dot pos" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              className={`sheet-chip ${activeSheet === "table" ? "active" : ""}`}
              data-testid="sheet-tab-table"
              aria-label="Table"
              onClick={() => toggleSheet("table")}
            >
              <TableIcon size={13} />
              <span>Table</span>
              {hasOfflinePlayer && (
                <span className="chip-dot warn" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {cashPreview && (
          <div
            className={`cash-preview-bar mono ${cashPreview.tone}`}
            data-testid="cash-preview"
          >
            {cashPreview.text}
          </div>
        )}

        {snapshot.phase === "GOAL_SELECT" && (
          <div className="waiting-strip">
            {snapshot.mySecretGoal
              ? "Waiting for other players to pick…"
              : "Tap a Secret Goal card above"}
          </div>
        )}

        {snapshot.phase === "TURN" && isMyTurn && privateDeed && (
          <div className="tray-actions">
            <button
              type="button"
              className="btn-primary"
              disabled={snapshot.myCash < privateDeed.cost}
              onClick={() => sendEvent({ type: "BUY_DEED" })}
            >
              <span className="btn-main">
                Buy {formatMoney(privateDeed.cost)}
              </span>
              <span className="btn-sub">
                → {formatMoney(Math.max(0, snapshot.myCash - privateDeed.cost))}{" "}
                · {formatSignedMoney(privateDeedPayout)}/rd
              </span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => sendEvent({ type: "SEND_TO_AUCTION" })}
            >
              <span className="btn-main">Auction (20s)</span>
              <span className="btn-sub">
                +{formatMoney(getBrokerCut(privateDeed.auctionStartPrice))}+ cut
                if sold
              </span>
            </button>
          </div>
        )}

        {snapshot.phase === "TURN" &&
          isMyTurn &&
          snapshot.publicEventCard &&
          !snapshot.publicEventCard.interactive && (
            <div className="tray-actions single">
              <button
                type="button"
                className="btn-primary"
                onClick={() => sendEvent({ type: "RESOLVE_EVENT" })}
              >
                <span className="btn-main">Resolve Event</span>
                <span className="btn-sub">
                  {eventPersonalPreview
                    ? `You: ${eventPersonalPreview.label}`
                    : "Apply to whole table"}
                </span>
              </button>
            </div>
          )}

        {snapshot.phase === "TURN" &&
          isMyTurn &&
          snapshot.publicEventCard?.eventId === "evt-flash-dip" && (
            <div className="tray-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={snapshot.myCash < selectedDipShares * FLASH_DIP_PRICE}
                onClick={() =>
                  sendEvent({
                    type: "RESOLVE_FLASH_DIP",
                    shares: selectedDipShares,
                  })
                }
              >
                <span className="btn-main">
                  Buy {selectedDipShares} (
                  {formatMoney(selectedDipShares * FLASH_DIP_PRICE)})
                </span>
                <span className="btn-sub">
                  →{" "}
                  {formatMoney(
                    Math.max(
                      0,
                      snapshot.myCash - selectedDipShares * FLASH_DIP_PRICE,
                    ),
                  )}
                </span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() =>
                  sendEvent({ type: "RESOLVE_FLASH_DIP", shares: 0 })
                }
              >
                <span className="btn-main">Skip Dip</span>
                <span className="btn-sub">
                  Keep {formatMoney(snapshot.myCash)}
                </span>
              </button>
            </div>
          )}

        {snapshot.phase === "TURN" &&
          isMyTurn &&
          snapshot.publicEventCard?.eventId === "evt-district-grant" && (
            <div className="tray-actions single">
              <button
                type="button"
                className="btn-primary"
                onClick={() =>
                  sendEvent({
                    type: "RESOLVE_DISTRICT_GRANT",
                    neighborhood: selectedNeighborhood,
                  })
                }
              >
                <span className="btn-main">
                  Grant {NEIGHBORHOOD_LABELS[selectedNeighborhood]}
                </span>
                <span className="btn-sub">
                  {eventPersonalPreview
                    ? `You: ${eventPersonalPreview.label}`
                    : "+$4k per Asset there"}
                </span>
              </button>
            </div>
          )}

        {snapshot.phase === "TURN" &&
          isMyTurn &&
          snapshot.publicEventCard?.eventId === "evt-surprise-bill" && (
            <div className="tray-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() =>
                  sendEvent({ type: "RESOLVE_SURPRISE_BILL", decision: "PAY" })
                }
              >
                <span className="btn-main">Pay $8k</span>
                <span className="btn-sub">
                  →{" "}
                  {formatMoney(
                    eventPersonalPreview?.cashAfter ?? snapshot.myCash,
                  )}
                  {eventPersonalPreview && eventPersonalPreview.sharesSold > 0
                    ? ` (−${eventPersonalPreview.sharesSold} sh)`
                    : ""}
                </span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={freezePreview === null}
                onClick={() =>
                  sendEvent({
                    type: "RESOLVE_SURPRISE_BILL",
                    decision: "FREEZE",
                  })
                }
              >
                <span className="btn-main">
                  {freezePreview
                    ? `Freeze ${freezePreview.deed.name}`
                    : "Freeze"}
                </span>
                <span className="btn-sub">
                  {freezePreview
                    ? `Lose ${formatMoney(freezePreview.payoutLost)} this slip`
                    : "No Asset to freeze"}
                </span>
              </button>
            </div>
          )}

        {snapshot.phase === "TURN" &&
          isMyTurn &&
          snapshot.publicEventCard?.eventId === "evt-renovation" && (
            <div className="tray-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={
                  !selectedRenovationDeedId || snapshot.myCash < RENOVATION_COST
                }
                onClick={() =>
                  sendEvent({
                    type: "RESOLVE_RENOVATION",
                    deedId: selectedRenovationDeedId,
                  })
                }
              >
                <span className="btn-main">Upgrade $10k</span>
                <span className="btn-sub">
                  →{" "}
                  {formatMoney(Math.max(0, snapshot.myCash - RENOVATION_COST))}{" "}
                  · +$3k/rd
                </span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() =>
                  sendEvent({ type: "RESOLVE_RENOVATION", deedId: null })
                }
              >
                <span className="btn-main">Skip (+$4k)</span>
                <span className="btn-sub">
                  → {formatMoney(snapshot.myCash + RENOVATION_SKIP_BONUS)}
                </span>
              </button>
            </div>
          )}

        {snapshot.phase === "TURN" &&
          isMyTurn &&
          snapshot.publicEventCard?.eventId === "evt-buyout-offer" && (
            <div
              className={`tray-actions ${selectedBuyoutChoice ? "" : "single"}`}
            >
              {selectedBuyoutChoice && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() =>
                    sendEvent({
                      type: "INITIATE_BUYOUT",
                      targetPlayerId: selectedBuyoutChoice.playerId,
                      deedId: selectedBuyoutChoice.deedId,
                    })
                  }
                >
                  <span className="btn-main">
                    Offer {formatMoney(selectedBuyoutChoice.offerPrice)}
                  </span>
                  <span className="btn-sub">
                    →{" "}
                    {formatMoney(
                      Math.max(
                        0,
                        snapshot.myCash - selectedBuyoutChoice.offerPrice,
                      ),
                    )}{" "}
                    if accepted
                  </span>
                </button>
              )}
              <button
                type="button"
                className={
                  selectedBuyoutChoice ? "btn-secondary" : "btn-primary"
                }
                onClick={() => sendEvent({ type: "SKIP_BUYOUT" })}
              >
                <span className="btn-main">Skip (+$8k)</span>
                <span className="btn-sub">
                  → {formatMoney(snapshot.myCash + BUYOUT_FINDERS_FEE)}
                </span>
              </button>
            </div>
          )}

        {snapshot.phase === "TURN" &&
          isMyTurn &&
          !privateDeed &&
          !snapshot.publicEventCard && (
            <div className="tray-actions single">
              <button
                type="button"
                className="btn-primary"
                onClick={() => sendEvent({ type: "PASS_TURN" })}
              >
                <span className="btn-main">Pass Turn</span>
                <span className="btn-sub">No cards left to flip</span>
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
            &apos;s turn
          </div>
        )}

        {snapshot.phase === "AUCTION" &&
          auction &&
          (auction.sellerPlayerId === me?.id ? (
            <div className="waiting-strip">
              Waiting for rivals&apos; sealed bids…
            </div>
          ) : snapshot.myAuctionSubmission ? (
            <div className="waiting-strip">
              {snapshot.myAuctionSubmission.amount !== null
                ? `Locked ${formatMoney(snapshot.myAuctionSubmission.amount)} — waiting for rivals…`
                : "Passed — waiting for rivals…"}
            </div>
          ) : (
            <div className="tray-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={!canLockBid}
                onClick={() =>
                  sendEvent({
                    type: "SUBMIT_SEALED_BID",
                    amount: sealedBidAmount,
                  })
                }
              >
                <span className="btn-main">
                  Lock {formatMoney(sealedBidAmount)}
                </span>
                <span className="btn-sub">
                  {(() => {
                    const impact = getAuctionBidImpact(
                      snapshot,
                      sealedBidAmount,
                    );
                    return impact.sharesSold > 0
                      ? `→ ${formatMoney(impact.cashAfter)} (−${impact.sharesSold} sh)`
                      : `→ ${formatMoney(impact.cashAfter)} if won`;
                  })()}
                </span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() =>
                  sendEvent({ type: "SUBMIT_SEALED_BID", amount: null })
                }
              >
                <span className="btn-main">Pass</span>
                <span className="btn-sub">Skip this auction</span>
              </button>
            </div>
          ))}

        {snapshot.phase === "BUYOUT" &&
          buyout &&
          (buyout.targetPlayerId === me?.id ? (
            <div className="tray-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={snapshot.myCash < buyout.defenseCost}
                onClick={() =>
                  sendEvent({ type: "RESPOND_BUYOUT", decision: "DEFEND" })
                }
              >
                <span className="btn-main">
                  Defend {formatMoney(buyout.defenseCost)}
                </span>
                <span className="btn-sub">
                  →{" "}
                  {formatMoney(
                    Math.max(0, snapshot.myCash - buyout.defenseCost),
                  )}{" "}
                  · keep asset
                </span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() =>
                  sendEvent({ type: "RESPOND_BUYOUT", decision: "ACCEPT" })
                }
              >
                <span className="btn-main">
                  Accept {formatMoney(buyout.offerPrice)}
                </span>
                <span className="btn-sub">
                  → {formatMoney(snapshot.myCash + buyout.offerPrice)} · lose{" "}
                  {formatSignedMoney(
                    buyout.deed.payouts[snapshot.economy] +
                      DEED_CONDITION_MODIFIERS[
                        snapshot.myDeedConditions[buyout.deed.instanceId] ??
                          "STANDARD"
                      ],
                  )}
                  /rd
                </span>
              </button>
            </div>
          ) : (
            <div className="waiting-strip">
              Waiting for{" "}
              <strong>
                {snapshot.players.find((p) => p.id === buyout.targetPlayerId)
                  ?.name ?? "owner"}
              </strong>{" "}
              to respond…
            </div>
          ))}

        {snapshot.phase === "REVEAL" &&
          (snapshot.activePlayerId === me?.id ? (
            <div className="tray-actions single">
              <button
                type="button"
                className="btn-primary"
                onClick={() => sendEvent({ type: "DISMISS_REVEAL" })}
              >
                <span className="btn-main">Continue</span>
                <span className="btn-sub">Next player&apos;s turn</span>
              </button>
            </div>
          ) : (
            <div className="waiting-strip">Revealing outcome…</div>
          ))}

        {snapshot.phase === "ROUND_SLIP" && (
          <div className="tray-actions single">
            <button
              type="button"
              className="btn-primary"
              disabled={me?.ready ?? false}
              onClick={() => sendEvent({ type: "READY_NEXT_ROUND" })}
            >
              <span className="btn-main">
                {me?.ready ? "Waiting for others…" : "Ready for Next Round"}
              </span>
              <span className="btn-sub">
                {me?.ready ? "Ready confirmed" : "Advance when all ready"}
              </span>
            </button>
          </div>
        )}

        {snapshot.phase === "FINISHED" && (
          <div className="tray-actions single">
            <button type="button" className="btn-primary" onClick={handleLeave}>
              <span className="btn-main">New Room</span>
              <span className="btn-sub">Return to lobby</span>
            </button>
          </div>
        )}
      </footer>
    </div>
  );
}
