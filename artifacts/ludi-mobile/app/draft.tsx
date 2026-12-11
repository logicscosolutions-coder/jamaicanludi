import { useEffect, useMemo, useState } from "react";
import { Platform, Share, View } from "react-native";
import Svg, { Circle, Defs, G, Line, Marker, Path, Rect, Text as SvgText } from "react-native-svg";
import * as Haptics from "expo-haptics";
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
  type PublicDraftRoom,
} from "@workspace/ludi-engine/draft";
import { useDevice } from "@/lib/device";
import { useColors } from "@/hooks/useColors";
import { Button, Card, Copy, Field, Notice, Page, Row } from "@/components/ui";

const apiBase = () => `https://${process.env.EXPO_PUBLIC_DOMAIN}/api/draft-rooms`;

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
  if (!res.ok) throw new Error((data as { error?: string }).error || "Could not reach the Draft table.");
  return data as T;
}

export function NativeDraftBoard({
  board, legalMoves, selected, mustContinueAt, lastMove, pendingCpuMove = null, lastMoveWasCpu = false, huffSquares = [], flipped = false, disabled = false, preview = false, onSelect, onMove,
}: {
  board: DraftBoard;
  legalMoves: DraftMove[];
  selected: DraftCoord | null;
  mustContinueAt: DraftCoord | null;
  lastMove: DraftMove | null;
  pendingCpuMove?: DraftMove | null;
  lastMoveWasCpu?: boolean;
  huffSquares?: DraftCoord[];
  flipped?: boolean;
  disabled?: boolean;
  preview?: boolean;
  onSelect?: (c: DraftCoord | null) => void;
  onMove?: (m: DraftMove) => void;
}) {
  const c = useColors();
  const cell = 44;
  const size = cell * 8;
  const selectable = new Set(legalMoves.map(m => `${m.from.r},${m.from.c}`));
  const captureSources = new Set(legalMoves.filter(m => m.captured).map(m => `${m.from.r},${m.from.c}`));
  const selMoves = selected ? legalMoves.filter(m => m.from.r === selected.r && m.from.c === selected.c) : [];
  const targets = new Map(selMoves.map(m => [`${m.to.r},${m.to.c}`, m]));
  const jumpedTargets = new Set(selMoves.filter(m => m.captured).map(m => `${m.captured!.r},${m.captured!.c}`));
  if (pendingCpuMove?.captured) jumpedTargets.add(`${pendingCpuMove.captured.r},${pendingCpuMove.captured.c}`);
  const huffSet = new Set(huffSquares.map(s => `${s.r},${s.c}`));

  const sqCenter = (coord: DraftCoord) => {
    const vr = flipped ? 7 - coord.r : coord.r;
    const vc = flipped ? 7 - coord.c : coord.c;
    return { x: vc * cell + cell / 2, y: vr * cell + cell / 2 };
  };
  const arrowMove = pendingCpuMove ?? lastMove;
  const arrowFrom = arrowMove ? sqCenter(arrowMove.from) : null;
  const arrowTo = arrowMove ? sqCenter(arrowMove.to) : null;

  return (
    <View style={{ width: "100%", maxWidth: 380, aspectRatio: 1, alignSelf: "center", borderRadius: 20, borderWidth: 4, borderColor: c.primary, backgroundColor: c.primary, padding: 6 }}>
      <Svg viewBox={`0 0 ${size} ${size}`} width="100%" height="100%">
        <Defs>
          <Marker id="m-gold" markerWidth="6" markerHeight="6" refX="4.5" refY="3" orient="auto">
            <Path d="M0,0.5 L5.5,3 L0,5.5 z" fill="#f6c218" />
          </Marker>
          <Marker id="m-red" markerWidth="6" markerHeight="6" refX="4.5" refY="3" orient="auto">
            <Path d="M0,0.5 L5.5,3 L0,5.5 z" fill="#ff6b5f" />
          </Marker>
        </Defs>
        {Array.from({ length: 8 }, (_, vr) =>
          Array.from({ length: 8 }, (_, vc) => {
            const r = flipped ? 7 - vr : vr;
            const col = flipped ? 7 - vc : vc;
            const darkSq = isDarkSquare(r, col);
            const piece = board[r][col];
            const key = `${r},${col}`;
            const target = !disabled && !preview ? targets.get(key) : undefined;
            const canSel = !disabled && !preview && selectable.has(key);
            const isCapSrc = canSel && captureSources.has(key);
            const isSel = (selected?.r === r && selected?.c === col) || (mustContinueAt?.r === r && mustContinueAt?.c === col);
            const isCpuFrom = pendingCpuMove?.from.r === r && pendingCpuMove?.from.c === col;
            const isLastFrom = !pendingCpuMove && lastMove?.from.r === r && lastMove?.from.c === col;
            const isLastTo = !pendingCpuMove && lastMove?.to.r === r && lastMove?.to.c === col;
            const isHuff = huffSet.has(key);
            const isJumped = jumpedTargets.has(key);
            const x = vc * cell;
            const y = vr * cell;
            const fill = !darkSq ? "#f2ead3" : isLastTo ? "#21694f" : isLastFrom ? "#1b5440" : "#174838";

            return (
              <G key={key} onPress={() => {
                if (preview || disabled) return;
                if (target) onMove?.(target);
                else if (canSel) {
                  if (isSel && selMoves.length === 1) onMove?.(selMoves[0]);
                  else onSelect?.({ r, c: col });
                } else if (selected && !mustContinueAt) onSelect?.(null);
              }}>
                <Rect x={x} y={y} width={cell} height={cell} fill={fill} />
                {isLastFrom && !piece && (
                  <Circle cx={x + cell / 2} cy={y + cell / 2} r={cell * 0.24} fill="rgba(246,194,24,0.16)" stroke="#f6c218" strokeWidth={2} strokeDasharray="3,3" />
                )}
                {isHuff && <Rect x={x + 2} y={y + 2} width={cell - 4} height={cell - 4} fill="none" stroke={c.gold} strokeWidth={2.5} strokeDasharray="4,3" />}
                {target && (
                  <Circle
                    cx={x + cell / 2}
                    cy={y + cell / 2}
                    r={target.captured ? cell * 0.36 : cell * 0.28}
                    fill={target.captured ? c.destructive : "rgba(246,194,24,0.65)"}
                    stroke={target.captured ? "#fff6e6" : "#f6c218"}
                    strokeWidth={2.5}
                  />
                )}
                {piece && (
                  <G>
                    {(isSel || isCpuFrom || isCapSrc) && (
                      <Circle cx={x + cell / 2} cy={y + cell / 2} r={cell * 0.45} fill="none" stroke="#f6c218" strokeWidth={isCpuFrom || isSel ? 3.5 : 2.5} />
                    )}
                    {!isSel && !isCapSrc && canSel && (
                      <Circle cx={x + cell / 2} cy={y + cell / 2} r={cell * 0.43} fill="none" stroke="rgba(246,194,24,0.65)" strokeWidth={1.8} />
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
                {isJumped && (
                  <G>
                    <Circle cx={x + cell / 2} cy={y + cell / 2} r={cell * 0.44} fill="rgba(217,52,43,0.28)" stroke="#ff5247" strokeWidth={2.5} />
                    <SvgText x={x + cell / 2} y={y + cell * 0.62} textAnchor="middle" fontSize={18} fontWeight="bold" fill="#fff6e6">×</SvgText>
                  </G>
                )}
              </G>
            );
          }),
        )}
        {!preview && arrowFrom && arrowTo && (
          <Line
            x1={arrowFrom.x} y1={arrowFrom.y} x2={arrowTo.x} y2={arrowTo.y}
            stroke={arrowMove?.captured ? "#ff6b5f" : "#f6c218"}
            strokeWidth={pendingCpuMove || lastMoveWasCpu ? 4 : 2.5}
            strokeOpacity={pendingCpuMove ? 0.95 : lastMoveWasCpu ? 0.85 : 0.45}
            strokeDasharray={pendingCpuMove ? "6,4" : undefined}
            strokeLinecap="round"
            markerEnd={arrowMove?.captured ? "url(#m-red)" : "url(#m-gold)"}
          />
        )}
      </Svg>
    </View>
  );
}

export default function DraftScreen() {
  const d = useDevice();
  const [view, setView] = useState<"hub" | "solo" | "room">("hub");
  const [difficulty, setDifficulty] = useState<DraftDifficulty>("standard");
  const [huffRule, setHuffRule] = useState(false);
  const [soloGame, setSoloGame] = useState<DraftGame>(() =>
    createDraftGame("SOLO", "You", "solo-human", { solo: true, huffRule: false, cpuDifficulty: "standard" }),
  );
  const [room, setRoom] = useState<PublicDraftRoom | null>(null);
  const [roomCode, setRoomCode] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [name, setName] = useState(d.prefs.name || "");
  const [selected, setSelected] = useState<DraftCoord | null>(null);
  const [pendingCpuMove, setPendingCpuMove] = useState<DraftMove | null>(null);
  const [lastMoveWasCpu, setLastMoveWasCpu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const soloRoom = useMemo(() => publicDraftRoom(soloGame, "solo-human"), [soloGame]);

  // Auto-select piece when forced multi-jump or only 1 piece can move
  useEffect(() => {
    if (view !== "solo") return;
    if (soloRoom.status !== "playing" || soloRoom.turn !== "dark") { setSelected(null); return; }
    if (soloRoom.mustContinueAt) { setSelected(soloRoom.mustContinueAt); return; }
    const origins = new Map<string, DraftCoord>();
    for (const m of soloRoom.legalMoves) origins.set(`${m.from.r},${m.from.c}`, m.from);
    if (origins.size === 1) setSelected(Array.from(origins.values())[0]);
  }, [view, soloRoom.status, soloRoom.turn, soloRoom.mustContinueAt, soloRoom.legalMoves]);

  // Dramatic 2-stage CPU move: telegraph with golden arrow (750ms) -> commit with haptics & persistent arrow
  useEffect(() => {
    if (view !== "solo" || soloGame.status !== "playing" || soloGame.turn !== "light") {
      setPendingCpuMove(null);
      return;
    }
    let cancelled = false;
    let commitTimer: ReturnType<typeof setTimeout> | null = null;
    const t = setTimeout(() => {
      if (cancelled) return;
      const mv = chooseDraftCpuMove(soloGame, difficulty);
      if (!mv) return;
      setPendingCpuMove(mv);
      commitTimer = setTimeout(() => {
        if (cancelled) return;
        setPendingCpuMove(null);
        setLastMoveWasCpu(true);
        if (Platform.OS !== "web") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setSoloGame(prev => {
          if (prev.status !== "playing" || prev.turn !== "light") return prev;
          const next = structuredClone(prev);
          const cpu = next.players.find(p => p.side === "light")!;
          return executeDraftMove(next, cpu, mv.from, mv.to);
        });
      }, 760);
    }, 340);
    return () => {
      cancelled = true;
      clearTimeout(t);
      if (commitTimer) clearTimeout(commitTimer);
    };
  }, [view, soloGame, difficulty]);

  // Poll private Draft room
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
      setRoom(created); setRoomCode(created.code); setSelected(null); setView("room");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not open Draft room."); }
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
      setRoom(joined); setRoomCode(joined.code); setSelected(null); setView("room");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not join Draft room."); }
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
    } catch (e) { setError(e instanceof Error ? e.message : "Action failed."); }
    finally { setBusy(false); }
  };

  if (view === "solo") {
    const myTurn = soloRoom.status === "playing" && soloRoom.turn === "dark";
    const hasCap = myTurn && soloRoom.legalMoves.some(m => Boolean(m.captured));
    const counts = countPieces(soloRoom.board);
    const statusText = soloRoom.status === "finished"
      ? (soloRoom.winner === "dark" ? "You win!" : "Computer wins!")
      : pendingCpuMove
        ? (pendingCpuMove.captured ? "Computer is jumping!" : "Computer is moving…")
        : !myTurn
          ? "Computer thinking…"
          : soloRoom.mustContinueAt
            ? "Multi-jump! Tap the red target to keep capturing."
            : selected
              ? (hasCap ? "Tap a red target square to capture." : "Tap a glowing square to move (or tap piece again).")
              : hasCap ? "Capture available! Tap a glowing piece." : "Your turn (Dark) — tap any glowing piece.";
    return (
      <Page title="Jamaican Draft · Solo" back>
        <Card>
          <Copy large>{statusText}</Copy>
          <Copy muted>Dark {counts.dark} · Light {counts.light} · {huffRule ? "Huff rule on" : "Mandatory capture"}</Copy>
          {soloRoom.canHuff && <Button title="Huff! Remove missed piece" onPress={() => setSoloGame(p => applyDraftAction(structuredClone(p), "solo-human", { type: "huff" }))} />}
        </Card>
        <NativeDraftBoard
          board={soloRoom.board}
          legalMoves={myTurn ? soloRoom.legalMoves : []}
          selected={selected ?? soloRoom.mustContinueAt}
          mustContinueAt={soloRoom.mustContinueAt}
          lastMove={soloRoom.lastMove}
          pendingCpuMove={pendingCpuMove}
          lastMoveWasCpu={lastMoveWasCpu}
          huffSquares={soloRoom.canHuff ? soloRoom.pendingHuff?.squares : []}
          disabled={!myTurn}
          onSelect={setSelected}
          onMove={m => {
            setSelected(null);
            setLastMoveWasCpu(false);
            if (Platform.OS !== "web") void Haptics.selectionAsync().catch(() => {});
            setSoloGame(p => applyDraftAction(structuredClone(p), "solo-human", { type: "move", from: m.from, to: m.to }));
          }}
        />
        <Row>
          <Button secondary title="New game" onPress={startSolo} />
          <Button secondary title="Draft menu" onPress={() => setView("hub")} />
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
      <Page title={`Draft · ${room.code}`} back>
        <Row>
          <Button secondary icon="share-outline" title="Share invite" onPress={() => void Share.share({ message: `Come play Jamaican Draft! Room ${room.code}: https://playjamaicanludi.com/draft/${room.code}` })} />
          <Button secondary title="Draft menu" onPress={() => setView("hub")} />
        </Row>
        {error && <Notice error>{error}</Notice>}
        {room.status === "lobby" ? (
          <Card>
            <Copy large>Waiting for players ({room.players.length}/2)</Copy>
            {room.players.map(p => <Copy key={p.id}>{p.name} · {p.side === "dark" ? "Dark" : "Light"}</Copy>)}
            {isHost && <Button title={room.players.length < 2 ? "Waiting for player 2…" : "Start Jamaican Draft"} disabled={busy || room.players.length < 2} onPress={() => void actOnline({ type: "start" })} />}
          </Card>
        ) : (
          <>
            <Card>
              <Copy large>{room.status === "finished" ? `${room.players.find(p => p.side === room.winner)?.name ?? "Winner"} wins!` : myTurn ? (room.mustContinueAt ? "Multi-jump! Keep capturing." : "Your turn") : "Opponent’s turn"}</Copy>
              <Copy muted>Dark {counts.dark} · Light {counts.light}</Copy>
              {room.canHuff && <Button title="Huff! Remove missed piece" disabled={busy} onPress={() => void actOnline({ type: "huff" })} />}
              {room.status === "finished" && <Button title="Rematch (swap sides)" disabled={busy} onPress={() => void actOnline({ type: "rematch" })} />}
            </Card>
            <NativeDraftBoard
              board={room.board}
              legalMoves={myTurn ? room.legalMoves : []}
              selected={selected ?? room.mustContinueAt}
              mustContinueAt={room.mustContinueAt}
              lastMove={room.lastMove}
              huffSquares={room.canHuff ? room.pendingHuff?.squares : []}
              flipped={me?.side === "light"}
              disabled={!myTurn || busy}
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
    <Page title="Jamaican Draft" back>
      <Copy muted>The flip side of the board: 8×8 dark squares, forward & backward captures for men, opportune take, flying kings, and optional Huff rule.</Copy>
      <Card>
        <Copy large>Play Solo vs Computer</Copy>
        <Row>{DRAFT_DIFFICULTIES.slice(0, 2).map(level => (
          <Button key={level.id} title={level.label} secondary={difficulty !== level.id} onPress={() => setDifficulty(level.id)} />
        ))}</Row>
        <Row>{DRAFT_DIFFICULTIES.slice(2).map(level => (
          <Button key={level.id} title={level.id === "champion" ? `♛ ${level.label}` : level.label} secondary={difficulty !== level.id} onPress={() => setDifficulty(level.id)} />
        ))}</Row>
        <Copy muted>{DRAFT_DIFFICULTIES.find(l => l.id === difficulty)?.tagline}{difficulty === "champion" ? " · Extreme difficulty" : ""}</Copy>
        <Row>
          <Button secondary={huffRule} title="Mandatory capture" onPress={() => setHuffRule(false)} />
          <Button secondary={!huffRule} title="Optional Huff rule" onPress={() => setHuffRule(true)} />
        </Row>
        <Button title="Play Draft Solo" icon="play-outline" onPress={startSolo} />
      </Card>
      <Card>
        <Copy large>Private 2-Player Table</Copy>
        <Field label="Your name" value={name} onChangeText={setName} maxLength={24} />
        <Button title="Create Draft room" disabled={busy || !name.trim()} onPress={() => void createOnline()} />
        <Field label="Or join by room code" value={joinCode} onChangeText={v => setJoinCode(v.toUpperCase())} maxLength={6} autoCapitalize="characters" />
        <Button secondary title="Join Draft room" disabled={busy || !name.trim() || joinCode.trim().length !== 6} onPress={() => void joinOnline()} />
        {error && <Notice error>{error}</Notice>}
      </Card>
    </Page>
  );
}
