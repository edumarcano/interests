import type { RoomSnapshot } from "@interests/v2-protocol";
import { MAX_PLAYERS, MIN_PLAYERS } from "@interests/v2-rules";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { HostMarkIcon, SoundOffIcon, SoundOnIcon } from "./Icons";

interface EntryViewProps {
  initialRoomCode: string;
  initialDisplayName: string;
  submitting: boolean;
  error: string | null;
  onCreate: (displayName: string) => void;
  onJoin: (code: string, displayName: string) => void;
}

export function EntryView({
  initialRoomCode,
  initialDisplayName,
  submitting,
  error,
  onCreate,
  onJoin,
}: EntryViewProps) {
  const [mode, setMode] = useState<"create" | "join">(
    initialRoomCode ? "join" : "create",
  );
  const [name, setName] = useState(initialDisplayName);
  const [code, setCode] = useState(initialRoomCode);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    if (mode === "create") {
      onCreate(name.trim());
    } else if (code.trim().length === 4) {
      onJoin(code.trim().toUpperCase(), name.trim());
    }
  };

  return (
    <div className="lobby-wrap">
      <div className="brand-header">
        <h1 className="brand-title">Interests</h1>
        <p className="brand-sub">
          Cash flow, auctions &amp; cycles · 3–6 players
        </p>
      </div>

      <form className="ivory-card" onSubmit={handleSubmit}>
        <div className="mode-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "create"}
            className={`mode-tab ${mode === "create" ? "active" : ""}`}
            onClick={() => setMode("create")}
          >
            Create Room
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "join"}
            className={`mode-tab ${mode === "join" ? "active" : ""}`}
            onClick={() => setMode("join")}
          >
            Join Room
          </button>
        </div>

        <label className="field-label">
          Your Name
          <input
            className="field-input"
            type="text"
            placeholder="Alex"
            maxLength={24}
            autoComplete="nickname"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>

        {mode === "join" && (
          <label className="field-label">
            Room Code
            <input
              className="field-input code-input"
              type="text"
              placeholder="ABCD"
              maxLength={4}
              autoCapitalize="characters"
              autoCorrect="off"
              value={code}
              onChange={(e) =>
                setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))
              }
              required
            />
          </label>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          className="btn-primary"
          disabled={
            submitting ||
            !name.trim() ||
            (mode === "join" && code.trim().length !== 4)
          }
        >
          {submitting
            ? "Connecting…"
            : mode === "create"
              ? "Create Table"
              : "Join Table"}
        </button>
      </form>
    </div>
  );
}

interface LobbyRoomViewProps {
  snapshot: RoomSnapshot;
  isConnected: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onStartMatch: () => void;
  onLeave: () => void;
}

export function LobbyRoomView({
  snapshot,
  isConnected,
  muted,
  onToggleMute,
  onStartMatch,
  onLeave,
}: LobbyRoomViewProps) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const [showQr, setShowQr] = useState(false);

  const isHost = snapshot.myPlayerId === snapshot.hostPlayerId;
  const playerCount = snapshot.players.length;
  const canStart =
    isHost && playerCount >= MIN_PLAYERS && playerCount <= MAX_PLAYERS;
  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(snapshot.code)}`;

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopyStatus("copied");
      window.setTimeout(() => setCopyStatus("idle"), 1800);
    } catch {
      setCopyStatus("failed");
      window.setTimeout(() => setCopyStatus("idle"), 2400);
    }
  };

  return (
    <>
      <header className="whisper-strip">
        <span className="round-label serif">Interests</span>
        <div className="whisper-right">
          <button
            type="button"
            className="quiet-link-btn"
            style={{
              color: "var(--ivory-card)",
              borderColor: "rgba(210,174,98,0.35)",
            }}
            onClick={onLeave}
          >
            Leave
          </button>
          <button
            type="button"
            className="mute-btn"
            aria-label={muted ? "Unmute sound" : "Mute sound"}
            aria-pressed={muted}
            onClick={onToggleMute}
          >
            {muted ? <SoundOffIcon /> : <SoundOnIcon />}
          </button>
        </div>
      </header>

      {!isConnected && <div className="reconnect-banner">Reconnecting…</div>}

      <main className="lobby-wrap">
        <section className="ivory-card">
          <div className="room-code-box">
            <div className="stat-label">Room Code</div>
            <div className="room-code-value" data-testid="room-code">
              {snapshot.code}
            </div>
          </div>

          <div className="btn-row-2">
            <button
              type="button"
              className="inline-btn"
              onClick={() => void handleCopyInvite()}
            >
              {copyStatus === "copied"
                ? "Copied!"
                : copyStatus === "failed"
                  ? "Copy blocked"
                  : "Copy Invite"}
            </button>
            <button
              type="button"
              className="inline-btn"
              onClick={() => setShowQr((prev) => !prev)}
            >
              {showQr ? "Hide QR" : "Show QR"}
            </button>
          </div>

          {showQr && (
            <div className="qr-box">
              <QRCodeSVG value={inviteUrl} size={120} />
            </div>
          )}

          <div>
            <div className="stat-label" style={{ marginBottom: 5 }}>
              Players ({playerCount}/{MAX_PLAYERS})
            </div>
            <div className="seat-chips">
              {snapshot.players.map((player) => (
                <span
                  key={player.id}
                  className={`seat-chip ${player.id === snapshot.hostPlayerId ? "host" : ""}`}
                >
                  <span
                    className={`seat-dot ${player.connected ? "" : "offline"}`}
                    aria-hidden="true"
                  />
                  {player.name}
                  {player.id === snapshot.hostPlayerId && (
                    <span className="host-badge">
                      <HostMarkIcon size={11} className="host-mark" />
                      <span>Host</span>
                    </span>
                  )}
                </span>
              ))}
            </div>
          </div>

          {isHost ? (
            <button
              type="button"
              className="btn-primary"
              disabled={!canStart}
              onClick={onStartMatch}
            >
              {playerCount < MIN_PLAYERS
                ? `Need ${MIN_PLAYERS - playerCount} more`
                : "Start Match"}
            </button>
          ) : (
            <div
              className="card-meta"
              style={{ textAlign: "center", padding: "4px 0" }}
            >
              Waiting for host to start…
            </div>
          )}
        </section>

        <section className="ivory-card how-to-play-card">
          <div className="stat-label">How to Play</div>
          <ol className="how-to-list">
            <li>Pick 1 of 2 Secret Goals (+$40k)</li>
            <li>Peek &amp; Inspect ($5k) Assets privately</li>
            <li>Buy or Sealed Auction (+20% Broker Cut)</li>
            <li>Survive the Recession (−$4k/Business)</li>
          </ol>
        </section>
      </main>
    </>
  );
}
