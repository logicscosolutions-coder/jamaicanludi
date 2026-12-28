import { useEffect, useMemo, useState } from "react";
import { Platform, Share, View } from "react-native";
import Svg, { Circle, G, Rect, Text as SvgText } from "react-native-svg";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams } from "expo-router";
import { TableAlerts } from "@/components/table-alerts";
import * as SecureStore from "expo-secure-store";
import {
  applyDraftAction,
  chooseDraftCpuMove,
  countPieces,
  createDraftGame,
  DRAFT_DIFFICULTIES,
  executeDraftMove,
  isDarkSquare,
  publicDraftRoom,
  type DraftAction,
  type DraftBoard,
  type DraftCoord,
  type DraftDifficulty,
  type DraftGame,
  type DraftMove,
  type DraftSquareLayout,
  type PublicDraftRoom,
} from "@workspace/ludi-engine/draft";
import { useDevice } from "@/lib/device";
import { useColors } from "@/hooks/useColors";
import { Button, Card, Copy, Field, Notice, Page, Row } from "@/components/ui";

const apiBase = () => `https://${process.env.EXPO_PUBLIC_DOMAIN}/api/draft-rooms`;

function drawResultLabel(reason?: PublicDraftRoom["drawReason"]) {
  switch (reason) {
    case "expired": return "No one played for a week. No winner.";
    case "agreement": return "Draw agreed by both players.";
    case "threefold_repetition": return "Draw by threefold repetition.";
    case "three_kings_limit": return "Draw: the lone king survived the 13-move limit.";
    case "king_only_limit": return "Draw after 15 king-only moves without a capture.";
    case "bare_kings": return "Draw: one king remains on each side.";
    default: return "Game drawn.";
  }
}

async function draftFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {};
  if (init?.body) headers["Content-Type"] = "application/json";
  if (Platform.OS !== "web") {
    const token = await SecureStore.getItemAsync("ludi.native.guest.v1").catch(() => null);
    if (token) headers["X-Ludi-Guest"] = token;
  }
  const res = await fetch(`${apiBase()}${path}`, {
    ...init,
    headers,
    credentials: Platform.OS === "web" ? "include" : "omit",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || "Could not reach the Draughts table.");
  return data as T;
}

export function NativeDraftBoard({
  board, legalMoves, selected, mustContinueAt, lastMove, pendingCpuMove = null, showLastMoveHint = false, huffSquares = [], selectedHuffTarget = null, flipped = false, squareLayout = "traditional", disabled = false, preview = false, onSelect, onMove, onHuffTarget,
}: {
  board: DraftBoard;
  legalMoves: DraftMove[];
  selected: DraftCoord | null;
  mustContinueAt: DraftCoord | null;
  lastMove: DraftMove | null;
  pendingCpuMove?: DraftMove | null;
  showLastMoveHint?: boolean;
  huffSquares?: DraftCoord[];
  selectedHuffTarget?: DraftCoord | null;
  flipped?: boolean;
  squareLayout?: DraftSquareLayout;
  disabled?: boolean;
  preview?: boolean;
  onSelect?: (c: DraftCoord | null) => void;
  onMove?: (m: DraftMove) => void;
  onHuffTarget?: (c: DraftCoord) => void;
}) {
  const c = useColors();
  const cell = 44;
  const size = cell * 8;
  const selectable = new Set(legalMoves.map(m => `${m.from.r},${m.from.c}`));
  const selMoves = selected ? legalMoves.filter(m => m.from.r === selected.r && m.from.c === selected.c) : [];
  const targets = new Map(selMoves.map(m => [`${m.to.r},${m.to.c}`, m]));
  const huffSet = new Set(huffSquares.map(s => `${s.r},${s.c}`));

  return (
    <View style={{ width: "100%", maxWidth: 380, aspectRatio: 1, alignSelf: "center", borderRadius: 20, borderWidth: 4, borderColor: c.primary, backgroundColor: c.primary, padding: 6 }}>
      <Svg viewBox={`0 0 ${size} ${size}`} width="100%" height="100%">
        {Array.from({ length: 8 }, (_, vr) =>
          Array.from({ length: 8 }, (_, vc) => {
            const r = flipped ? 7 - vr : vr;
            const col = flipped ? 7 - vc : vc;
            const darkSq = isDarkSquare(r, col, squareLayout);
            const piece = board[r][col];
            const key = `${r},${col}`;
            const target = !disabled && !preview ? targets.get(key) : undefined;
            const canSel = !disabled && !preview && selectable.has(key);
            const isSel = (selected?.r === r && selected?.c === col) || (mustContinueAt?.r === r && mustContinueAt?.c === col);
            const isCpuFrom = pendingCpuMove?.from.r === r && pendingCpuMove?.from.c === col;
            const isLastFrom = showLastMoveHint && !pendingCpuMove && lastMove?.from.r === r && lastMove?.from.c === col;
            const isLastTo = showLastMoveHint && !pendingCpuMove && lastMove?.to.r === r && lastMove?.to.c === col;
            const isHuff = huffSet.has(key);
            const isSelectedHuffTarget = selectedHuffTarget?.r === r && selectedHuffTarget?.c === col;
            const canSelectHuffTarget = !disabled && !preview && isHuff && Boolean(onHuffTarget);
            const x = vc * cell;
            const y = vr * cell;
            const fill = !darkSq ? "#f2ead3" : isLastTo ? "#267357" : isLastFrom ? "#1e5c46" : "#174838";

            return (
              <G key={key} onPress={() => {
                if (preview || disabled) return;
                if (canSelectHuffTarget) onHuffTarget?.({ r, c: col });
                else if (target) onMove?.(target);
                else if (canSel) onSelect?.(isSel && !mustContinueAt ? null : { r, c: col });
                else if (selected && !mustContinueAt) onSelect?.(null);
              }}>
                <Rect x={x} y={y} width={cell} height={cell} fill={fill} />
                {isLastFrom && !piece && (
                  <Circle cx={x + cell / 2} cy={y + cell / 2} r={cell * 0.14} fill="rgba(246,194,24,0.45)" />
                )}
                {isHuff && <Rect x={x + 2} y={y + 2} width={cell - 4} height={cell - 4} fill="none" stroke={isSelectedHuffTarget ? c.destructive : c.gold} strokeWidth={isSelectedHuffTarget ? 4 : 2.5} strokeDasharray={isSelectedHuffTarget ? undefined : "4,3"} />}
                {target && (
                  <Circle
                    cx={x + cell / 2}
                    cy={y + cell / 2}
                    r={target.captured ? cell * 0.24 : cell * 0.18}
                    fill={target.captured ? c.destructive : "rgba(246,194,24,0.85)"}
                    stroke={target.captured ? "#fff6e6" : "none"}
                    strokeWidth={target.captured ? 2 : 0}
                  />
                )}
                {piece && (
                  <G>
                    {(isSel || isCpuFrom) && (
                      <Circle cx={x + cell / 2} cy={y + cell / 2} r={cell * 0.44} fill="none" stroke="#f6c218" strokeWidth={3} />
                    )}
                    <Circle
                      cx={x + cell / 2}
                      cy={y + cell / 2}
                      r={isCpuFrom ? cell * 0.40 : cell * 0.37}
                      fill={piece.side === "dark" ? "#1e1b18" : "#d9342b"}
                      stroke={piece.side === "dark" ? "#e8b952" : "#fff6e6"}
                      strokeWidth={2.5}
                    />
                    {piece.king && (
                      <SvgText x={x + cell / 2} y={y + cell * 0.63} textAnchor="middle" fontSize={18} fontWeight="bold" fill={piece.side === "dark" ? "#f6c218" : "#fff6e6"}>
                        ♛
                      </SvgText>
                    )}
                  </G>
                )}
              </G>
            );
          }),
        )}
      </Svg>
    </View>
  );
}

export default function DraftScreen() {
  const d = useDevice();
  const [view, setView] = useState<"hub" | "solo" | "room">("hub");
  const [difficulty, setDifficulty] = useState<DraftDifficulty>("standard");
  const [huffRule, setHuffRule] = useState(true);
  const [soloGame, setSoloGame] = useState<DraftGame>(() =>
    createDraftGame("SOLO", "You", "solo-human", { solo: true, huffRule: true, cpuDifficulty: "standard" }),
  );
  const [room, setRoom] = useState<PublicDraftRoom | null>(null);
  const [roomCode, setRoomCode] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [name, setName] = useState(d.prefs.name || "");
  const [selected, setSelected] = useState<DraftCoord | null>(null);
  const [selectedHuffTarget, setSelectedHuffTarget] = useState<DraftCoord | null>(null);
  const [pendingCpuMove, setPendingCpuMove] = useState<DraftMove | null>(null);
  const [showLastMoveHint, setShowLastMoveHint] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const soloRoom = useMemo(() => publicDraftRoom(soloGame, "solo-human"), [soloGame]);

  useEffect(() => {
    if (view !== "room" || !room?.canHuff) setSelectedHuffTarget(null);
  }, [view, room?.canHuff]);

  // Auto-select ONLY during an active mid-turn multi-jump
  useEffect(() => {
    if (view !== "solo") return;
    if (soloRoom.status !== "playing" || soloRoom.turn !== "dark") { setSelected(null); return; }
    if (soloRoom.mustContinueAt) setSelected(soloRoom.mustContinueAt);
  }, [view, soloRoom.status, soloRoom.turn, soloRoom.mustContinueAt]);

  // Fade the quiet last-move square tint after 3.5s
  useEffect(() => {
    if (!showLastMoveHint) return;
    const t = setTimeout(() => setShowLastMoveHint(false), 3500);
    return () => clearTimeout(t);
  }, [showLastMoveHint, soloRoom.lastMove]);

  // Clean 2-stage CPU move: lift spotlight (620ms) -> commit with haptics & fading square tint
  useEffect(() => {
    if (view !== "solo" || soloGame.status !== "playing" || soloGame.turn !== "light") {
      setPendingCpuMove(null);
      return;
    }
    let cancelled = false;
    let commitTimer: ReturnType<typeof setTimeout> | null = null;
    const t = setTimeout(() => {
      if (cancelled) return;
      const missedCaptureTarget = soloGame.pendingHuff?.bySide === soloGame.turn
        ? soloGame.pendingHuff.squares[0]
        : undefined;
      if (missedCaptureTarget) {
        setSoloGame(prev => {
          if (prev.status !== "playing" || prev.turn !== "light" || !prev.pendingHuff) return prev;
          const next = structuredClone(prev);
          const cpu = next.players.find(p => p.side === "light")!;
          return applyDraftAction(next, cpu.id, { type: "huff", target: missedCaptureTarget });
        });
        return;
      }
      const mv = chooseDraftCpuMove(soloGame, difficulty);
      if (!mv) return;
      setPendingCpuMove(mv);
      commitTimer = setTimeout(() => {
        if (cancelled) return;
        setPendingCpuMove(null);
        setShowLastMoveHint(true);
        if (Platform.OS !== "web") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setSoloGame(prev => {
          if (prev.status !== "playing" || prev.turn !== "light") return prev;
          const next = structuredClone(prev);
          const cpu = next.players.find(p => p.side === "light")!;
          return executeDraftMove(next, cpu, mv.from, mv.to);
        });
      }, 620);
    }, 320);
    return () => {
      cancelled = true;
      clearTimeout(t);
      if (commitTimer) clearTimeout(commitTimer);
    };
  }, [view, soloGame, difficulty]);

  // Opened from a table alert.
  const { room: alertRoom } = useLocalSearchParams<{ room?: string }>();
  useEffect(() => {
    if (typeof alertRoom !== "string" || !/^[A-Z0-9]{6}$/.test(alertRoom)) return;
    setRoom(prev => prev?.code === alertRoom ? prev : null);
    setRoomCode(alertRoom); setView("room");
  }, [alertRoom]);

  // Poll private Draughts room
  useEffect(() => {
    if (view !== "room" || !roomCode) return;
    let alive = true;
    const load = async () => {
      try {
        const next = await draftFetch<PublicDraftRoom>(`/${roomCode}`);
        if (alive) setRoom(next);
      } catch { /* retry on next tick */ }
    };
    void load();
    const timer = setInterval(load, 1500);
    return () => { alive = false; clearInterval(timer); };
  }, [view, roomCode]);

  const startSolo = () => {
    setSelected(null);
    setSelectedHuffTarget(null);
    setSoloGame(createDraftGame("SOLO", "You", "solo-human", { solo: true, huffRule, cpuDifficulty: difficulty }));
    setView("solo");
  };

  const createOnline = async () => {
    if (!name.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      const created = await draftFetch<PublicDraftRoom>("", {
        method: "POST", body: JSON.stringify({ name: name.trim(), huffRule }),
      });
      setRoom(created); setRoomCode(created.code); setSelected(null); setSelectedHuffTarget(null); setView("room");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not open Draughts room."); }
    finally { setBusy(false); }
  };

  const joinOnline = async () => {
    const code = joinCode.trim().toUpperCase();
    if (!name.trim() || code.length !== 6 || busy) return;
    setBusy(true); setError(null);
    try {
      const joined = await draftFetch<PublicDraftRoom>(`/${code}/join`, {
        method: "POST", body: JSON.stringify({ name: name.trim() }),
      });
      setRoom(joined); setRoomCode(joined.code); setSelected(null); setSelectedHuffTarget(null); setView("room");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not join Draughts room."); }
    finally { setBusy(false); }
  };

  const actOnline = async (action: DraftAction) => {
    if (!room || busy) return;
    setBusy(true); setError(null);
    try {
      const updated = await draftFetch<PublicDraftRoom>(`/${room.code}/actions`, {
        method: "POST", body: JSON.stringify(action),
      });
      setRoom(updated);
      if (action.type === "move") setSelected(null);
      if (action.type === "move" || action.type === "huff") setSelectedHuffTarget(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Action failed."); }
    finally { setBusy(false); }
  };

  if (view === "solo") {
    const myTurn = soloRoom.status === "playing" && soloRoom.turn === "dark";
    const counts = countPieces(soloRoom.board);
    const statusText = soloRoom.status === "finished"
      ? soloRoom.winner
        ? (soloRoom.winner === "dark" ? "You win!" : "Computer wins!")
        : drawResultLabel(soloRoom.drawReason)
      : soloRoom.canHuff && !myTurn
        ? "Computer removes a missed-capture piece…"
      : pendingCpuMove
        ? (pendingCpuMove.captured ? "Computer jumping…" : "Computer moving…")
        : !myTurn
          ? "Computer thinking…"
          : soloRoom.mustContinueAt
            ? "Multi-jump — continue capturing."
            : "Your turn (Dark)";
    return (
      <Page title="Jamaican Draughts · Solo" back>
        <Card>
          <Copy large>{statusText}</Copy>
          <Copy muted>Dark {counts.dark} · Light {counts.light} · {huffRule ? "Mandatory capture · missed-piece penalty on" : "Strict mandatory capture"}</Copy>
        </Card>
        <NativeDraftBoard
          board={soloRoom.board}
          legalMoves={myTurn ? soloRoom.legalMoves : []}
          selected={selected ?? soloRoom.mustContinueAt}
          mustContinueAt={soloRoom.mustContinueAt}
          lastMove={soloRoom.lastMove}
          pendingCpuMove={pendingCpuMove}
          showLastMoveHint={showLastMoveHint}
          huffSquares={soloRoom.canHuff ? soloRoom.pendingHuff?.squares : []}
          selectedHuffTarget={!myTurn && soloRoom.canHuff ? soloRoom.pendingHuff?.squares[0] ?? null : null}
          squareLayout={soloRoom.squareLayout ?? "legacy"}
          disabled={!myTurn}
          onSelect={coord => {
            if (coord) setShowLastMoveHint(false);
            setSelected(coord);
          }}
          onMove={m => {
            setSelected(null);
            setShowLastMoveHint(true);
            if (Platform.OS !== "web") void Haptics.selectionAsync().catch(() => {});
            setSoloGame(p => applyDraftAction(structuredClone(p), "solo-human", { type: "move", from: m.from, to: m.to }));
          }}
        />
        <Row>
          <Button secondary title="New game" onPress={startSolo} />
          <Button secondary title="Draughts menu" onPress={() => setView("hub")} />
        </Row>
      </Page>
    );
  }

  if (view === "room" && room) {
    const me = room.players.find(p => p.id === room.meId) ?? null;
    const isHost = Boolean(me && me.id === room.hostId);
    const myTurn = Boolean(me && room.status === "playing" && room.turn === me.side);
    const counts = countPieces(room.board);
    return (
      <Page title={`Draughts · ${room.code}`} back>
        <Row>
          <Button secondary icon="share-outline" title="Share invite" onPress={() => void Share.share({ message: `Come play Jamaican Draughts! Room ${room.code}: https://playjamaicanludi.com/draft/${room.code}` })} />
          <Button secondary title="Draughts menu" onPress={() => setView("hub")} />
        </Row>
        {error && <Notice error>{error}</Notice>}
        {room.status === "lobby" ? (
          <Card>
            <Copy large>Waiting for players ({room.players.length}/2)</Copy>
            {room.players.map(p => <Copy key={p.id}>{p.name} · {p.side === "dark" ? "Dark" : "Light"}</Copy>)}
            {!!room.meId && <TableAlerts key={room.code} game="draughts" code={room.code} />}
            {isHost && <Button title={room.players.length < 2 ? "Waiting for player 2…" : "Start Jamaican Draughts"} disabled={busy || room.players.length < 2} onPress={() => void actOnline({ type: "start" })} />}
          </Card>
        ) : (
          <>
            <Card>
              <Copy large>{room.status === "finished"
                ? room.winner
                  ? `${room.players.find(p => p.side === room.winner)?.name ?? "Winner"} wins!`
                  : drawResultLabel(room.drawReason)
                : myTurn
                  ? (room.mustContinueAt ? "Multi-jump — continue capturing." : "Your turn")
                  : "Opponent’s turn"}</Copy>
              <Copy muted>Dark {counts.dark} · Light {counts.light}</Copy>
              {room.canHuff && <>
                <Copy>Choose one of the highlighted capturers. Other pieces cannot be removed.</Copy>
                <Button title="Remove selected piece" disabled={busy || !selectedHuffTarget} onPress={() => {
                  if (selectedHuffTarget) void actOnline({ type: "huff", target: selectedHuffTarget });
                }} />
              </>}
              {room.status === "playing" && room.drawOfferBy && room.drawOfferBy !== me?.side && <>
                <Copy>Your opponent offered a draw.</Copy>
                <Row>
                  <Button title="Accept draw" disabled={busy} onPress={() => void actOnline({ type: "accept_draw" })} />
                  <Button secondary title="Decline" disabled={busy} onPress={() => void actOnline({ type: "decline_draw" })} />
                </Row>
              </>}
              {room.status === "playing" && room.drawOfferBy === me?.side && <Copy muted>Draw offer sent. Your opponent can accept or decline.</Copy>}
              {room.status === "playing" && myTurn && !room.drawOfferBy && <Button secondary title="Offer a draw" disabled={busy} onPress={() => void actOnline({ type: "offer_draw" })} />}
              {room.status === "finished" && <Button title="Rematch (swap sides)" disabled={busy} onPress={() => void actOnline({ type: "rematch" })} />}
            </Card>
            <NativeDraftBoard
              board={room.board}
              legalMoves={myTurn ? room.legalMoves : []}
              selected={selected ?? room.mustContinueAt}
              mustContinueAt={room.mustContinueAt}
              lastMove={room.lastMove}
              huffSquares={room.canHuff ? room.pendingHuff?.squares : []}
              selectedHuffTarget={selectedHuffTarget}
              flipped={me?.side === "light"}
              squareLayout={room.squareLayout ?? "legacy"}
              disabled={!myTurn || busy}
              onHuffTarget={room.canHuff ? setSelectedHuffTarget : undefined}
              onSelect={setSelected}
              onMove={m => {
                if (Platform.OS !== "web") void Haptics.selectionAsync().catch(() => {});
                void actOnline({ type: "move", from: m.from, to: m.to });
              }}
            />
          </>
        )}
      </Page>
    );
  }

  return (
    <Page title="Jamaican Draughts" back>
      <Copy muted>8×8 black squares, with Black’s bottom-right playable and bottom-left light; 12 men each, Black starts. Men capture forward and backward, with flying kings. Once a piece starts capturing, it must continue while another capture is available from its landing square; this applies to kings too. Mandatory capture starts on: if a player skips an available capture, the opponent may remove one piece that could have captured, including a king. Turn it off to have the game block non-capturing moves directly.</Copy>
      <Copy muted>Draws: bare king vs bare king, threefold repetition, 13-move 3+ kings vs 1 king (no men), or 15 king-only moves without capture. No legal move is a loss.</Copy>
      <Card>
        <Copy large>Play Draughts Solo vs Computer</Copy>
        <Row>{DRAFT_DIFFICULTIES.slice(0, 2).map(level => (
          <Button key={level.id} title={level.label} secondary={difficulty !== level.id} onPress={() => setDifficulty(level.id)} />
        ))}</Row>
        <Row>{DRAFT_DIFFICULTIES.slice(2).map(level => (
          <Button key={level.id} title={level.id === "champion" ? `♛ ${level.label}` : level.label} secondary={difficulty !== level.id} onPress={() => setDifficulty(level.id)} />
        ))}</Row>
        <Copy muted>{DRAFT_DIFFICULTIES.find(l => l.id === difficulty)?.tagline}{difficulty === "champion" ? " · Extreme difficulty" : ""}</Copy>
        <Row>
          <Button secondary={!huffRule} title="Mandatory capture · on" onPress={() => setHuffRule(true)} />
          <Button secondary={huffRule} title="Strict capture enforcement" onPress={() => setHuffRule(false)} />
        </Row>
        <Button title="Play Draughts Solo" icon="play-outline" onPress={startSolo} />
      </Card>
      <Card>
        <Copy large>Private 2-Player Draughts Table</Copy>
        <Field label="Your name" value={name} onChangeText={setName} maxLength={24} />
        <Copy muted>For new tables, Mandatory capture is on by default. If a player skips an available capture, the opponent may remove one piece that could have captured. Strict mode blocks non-capturing moves automatically.</Copy>
        <Row>
          <Button secondary={!huffRule} title="Mandatory capture · on" onPress={() => setHuffRule(true)} />
          <Button secondary={huffRule} title="Strict capture enforcement" onPress={() => setHuffRule(false)} />
        </Row>
        <Button title="Create Draughts room" disabled={busy || !name.trim()} onPress={() => void createOnline()} />
        <Field label="Or join by room code" value={joinCode} onChangeText={v => setJoinCode(v.toUpperCase())} maxLength={6} autoCapitalize="characters" />
        <Button secondary title="Join Draughts room" disabled={busy || !name.trim() || joinCode.trim().length !== 6} onPress={() => void joinOnline()} />
        {error && <Notice error>{error}</Notice>}
      </Card>
    </Page>
  );
}
