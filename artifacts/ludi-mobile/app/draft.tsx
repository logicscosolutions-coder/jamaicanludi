import { useEffect, useMemo, useState } from "react";
import { Platform, Share, View } from "react-native";
import Svg, { Circle, G, Rect, Text as SvgText } from "react-native-svg";
import * as Haptics from "expo-haptics";
import * as SecureStore from "expo-secure-store";
import {
  applyDraftAction,
  chooseDraftCpuMove,
  countPieces,
  createDraftGame,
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

function NativeDraftBoard({
  board, legalMoves, selected, mustContinueAt, lastMove, huffSquares = [], flipped = false, disabled = false, onSelect, onMove,
}: {
  board: DraftBoard;
  legalMoves: DraftMove[];
  selected: DraftCoord | null;
  mustContinueAt: DraftCoord | null;
  lastMove: DraftMove | null;
  huffSquares?: DraftCoord[];
  flipped?: boolean;
  disabled?: boolean;
  onSelect: (c: DraftCoord) => void;
  onMove: (m: DraftMove) => void;
}) {
  const c = useColors();
  const cell = 44;
  const size = cell * 8;
  const selectable = new Set(legalMoves.map(m => `${m.from.r},${m.from.c}`));
  const targets = new Map(
    (selected ? legalMoves.filter(m => m.from.r === selected.r && m.from.c === selected.c) : [])
      .map(m => [`${m.to.r},${m.to.c}`, m]),
  );
  const huffSet = new Set(huffSquares.map(s => `${s.r},${s.c}`));

  return (
    <View style={{ width: "100%", maxWidth: 380, aspectRatio: 1, alignSelf: "center", borderRadius: 20, borderWidth: 4, borderColor: c.primary, backgroundColor: c.primary, padding: 6 }}>
      <Svg viewBox={`0 0 ${size} ${size}`} width="100%" height="100%">
        {Array.from({ length: 8 }, (_, vr) =>
          Array.from({ length: 8 }, (_, vc) => {
            const r = flipped ? 7 - vr : vr;
            const col = flipped ? 7 - vc : vc;
            const darkSq = isDarkSquare(r, col);
            const piece = board[r][col];
            const key = `${r},${col}`;
            const target = !disabled ? targets.get(key) : undefined;
            const canSel = !disabled && selectable.has(key);
            const isSel = (selected?.r === r && selected?.c === col) || (mustContinueAt?.r === r && mustContinueAt?.c === col);
            const isLast = (lastMove?.from.r === r && lastMove?.from.c === col) || (lastMove?.to.r === r && lastMove?.to.c === col);
            const isHuff = huffSet.has(key);
            const x = vc * cell;
            const y = vr * cell;
            const fill = !darkSq ? "#f2ead3" : isLast ? "#1d5e47" : "#174838";

            return (
              <G key={key} onPress={() => {
                if (target) onMove(target);
                else if (canSel) onSelect({ r, c: col });
              }}>
                <Rect x={x} y={y} width={cell} height={cell} fill={fill} />
                {isHuff && <Rect x={x + 2} y={y + 2} width={cell - 4} height={cell - 4} fill="none" stroke={c.gold} strokeWidth={2.5} strokeDasharray="4,3" />}
                {target && (
                  <Circle
                    cx={x + cell / 2}
                    cy={y + cell / 2}
                    r={target.captured ? cell * 0.34 : cell * 0.22}
                    fill={target.captured ? c.destructive : c.gold}
                    stroke="#fff6e6"
                    strokeWidth={2}
                  />
                )}
                {piece && (
                  <G>
                    {isSel && <Circle cx={x + cell / 2} cy={y + cell / 2} r={cell * 0.44} fill="none" stroke={c.gold} strokeWidth={3} />}
                    <Circle
                      cx={x + cell / 2}
                      cy={y + cell / 2}
                      r={cell * 0.37}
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
  const [huffRule, setHuffRule] = useState(false);
  const [soloGame, setSoloGame] = useState<DraftGame>(() =>
    createDraftGame("SOLO", "You", "solo-human", { solo: true, huffRule: false, cpuDifficulty: "standard" }),
  );
  const [room, setRoom] = useState<PublicDraftRoom | null>(null);
  const [roomCode, setRoomCode] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [name, setName] = useState(d.prefs.name || "");
  const [selected, setSelected] = useState<DraftCoord | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const soloRoom = useMemo(() => publicDraftRoom(soloGame, "solo-human"), [soloGame]);

  // Drive solo CPU turns
  useEffect(() => {
    if (view !== "solo" || soloGame.status !== "playing" || soloGame.turn !== "light") return;
    const t = setTimeout(() => {
      setSoloGame(prev => {
        if (prev.status !== "playing" || prev.turn !== "light") return prev;
        const next = structuredClone(prev);
        const cpu = next.players.find(p => p.side === "light")!;
        const mv = chooseDraftCpuMove(next, difficulty);
        return mv ? executeDraftMove(next, cpu, mv.from, mv.to) : prev;
      });
    }, 520);
    return () => clearTimeout(t);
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
    const counts = countPieces(soloRoom.board);
    return (
      <Page title="Jamaican Draft · Solo" back>
        <Card>
          <Copy large>{soloRoom.status === "finished" ? (soloRoom.winner === "dark" ? "You win!" : "Computer wins!") : myTurn ? (soloRoom.mustContinueAt ? "Multi-jump! Keep capturing." : "Your turn (Dark)") : "Computer thinking…"}</Copy>
          <Copy muted>Dark {counts.dark} · Light {counts.light} · {huffRule ? "Huff rule on" : "Mandatory capture"}</Copy>
          {soloRoom.canHuff && <Button title="Huff! Remove missed piece" onPress={() => setSoloGame(p => applyDraftAction(structuredClone(p), "solo-human", { type: "huff" }))} />}
        </Card>
        <NativeDraftBoard
          board={soloRoom.board}
          legalMoves={myTurn ? soloRoom.legalMoves : []}
          selected={selected ?? soloRoom.mustContinueAt}
          mustContinueAt={soloRoom.mustContinueAt}
          lastMove={soloRoom.lastMove}
          huffSquares={soloRoom.canHuff ? soloRoom.pendingHuff?.squares : []}
          disabled={!myTurn}
          onSelect={setSelected}
          onMove={m => {
            setSelected(null);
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
        <Row>{(["easy", "standard", "hard"] as const).map(level => (
          <Button key={level} title={level} secondary={difficulty !== level} onPress={() => setDifficulty(level)} />
        ))}</Row>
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
