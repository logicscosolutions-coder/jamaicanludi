import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Pressable, Text, View } from "react-native";
import Svg, { Circle, G, Polygon, Rect, Text as SvgText, Path } from "react-native-svg";
import { COLORS, BIRTH_POSITION } from "@workspace/ludi-engine";
import { getLayout, seatSector, heavenTriangle, piecePoint, describeProgress } from "@workspace/ludi-engine/geometry";
import type { Room, LegalMove, Player } from "@workspace/api-client-react";
import { usePieceLabels } from "@/lib/piece-labels";
import { useColors } from "@/hooks/useColors";
import { useReducedMotion } from "react-native-reanimated";
import { useHoppingPieces } from "@/hooks/use-hopping-pieces";

const MAX_ZOOM = 1.85;

export interface MobileBoardReaction {
  id: string;
  actorName: string;
  badge: string;
  text: string;
  tone: "kill" | "heaven" | "block" | "taunt";
}

export function NativeBoard({ players, room, selected, onSelect, onMove, disabled = false, reaction = null }: {
  players: Player[]; room?: Room; selected?: number | null; onSelect?: (piece: number) => void;
  onMove?: (move: LegalMove) => void; disabled?: boolean; reaction?: MobileBoardReaction | null;
}) {
  const labels = usePieceLabels();
  const c = useColors(), l = getLayout(players.length), n = players.length;
  const walking = useHoppingPieces(players, useReducedMotion());
  const palette = [c.ink, COLORS[0]!, c.gold, COLORS[1]!, c.card];
  const colorFor = (sector: number) => players.find((_,i) => seatSector(i,n) === sector)?.color ?? c.border;
  const target = room?.players.find(p => p.id === room.meId);
  const seat = room?.players.findIndex(p => p.id === room.meId) ?? -1;
  const moves = !disabled && selected !== null ? room?.legalMoves.filter(m => m.piece === selected) ?? [] : [];
  const uniqueMoves = moves.filter((m,i) => moves.findIndex(other => other.destination === m.destination) === i);

  const [boardWidth, setBoardWidth] = useState(0);
  const [zoomDismissed, setZoomDismissed] = useState(false);
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const txAnim = useRef(new Animated.Value(0)).current;
  const tyAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setZoomDismissed(false);
  }, [selected, room?.revision]);

  const zoomTarget = useMemo(() => {
    if (zoomDismissed || disabled || selected === null || selected === undefined || seat < 0 || !target || uniqueMoves.length === 0) {
      return { scale: 1, tx: 0, ty: 0, zoomed: false };
    }
    const pieceProgress = target.pieces[selected];
    if (pieceProgress === undefined) return { scale: 1, tx: 0, ty: 0, zoomed: false };
    const pts = [
      piecePoint(l, seat, n, selected, pieceProgress),
      ...uniqueMoves.map(m => piecePoint(l, seat, n, m.piece, m.destination)),
    ];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const pt of pts) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    const margin = l.cell * 2.4;
    const span = Math.max(maxX - minX, maxY - minY) + margin * 2;
    const fullSpan = l.size + 40;
    const rawScale = fullSpan / Math.max(span, fullSpan / MAX_ZOOM);
    const scale = rawScale < 1.18 ? 1 : Math.min(MAX_ZOOM, rawScale);
    if (scale <= 1 || boardWidth <= 0) return { scale: 1, tx: 0, ty: 0, zoomed: false };

    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const fullCenter = l.size / 2;
    const maxOffset = ((scale - 1) * boardWidth) / 2;
    const clamp = (v: number) => Math.max(-maxOffset, Math.min(maxOffset, v));
    const tx = clamp(((fullCenter - cx) / fullSpan) * boardWidth * scale);
    const ty = clamp(((fullCenter - cy) / fullSpan) * boardWidth * scale);
    return { scale, tx, ty, zoomed: true };
  }, [zoomDismissed, disabled, selected, seat, target, uniqueMoves, l, n, boardWidth]);

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scaleAnim, { toValue: zoomTarget.scale, useNativeDriver: true, damping: 20, stiffness: 180, mass: 0.8 }),
      Animated.spring(txAnim, { toValue: zoomTarget.tx, useNativeDriver: true, damping: 20, stiffness: 180, mass: 0.8 }),
      Animated.spring(tyAnim, { toValue: zoomTarget.ty, useNativeDriver: true, damping: 20, stiffness: 180, mass: 0.8 }),
    ]).start();
  }, [zoomTarget.scale, zoomTarget.tx, zoomTarget.ty, scaleAnim, txAnim, tyAnim]);

  return <View
    onLayout={e => setBoardWidth(e.nativeEvent.layout.width)}
    style={{ aspectRatio: 1, width: "100%", borderRadius: 24, overflow: "hidden", backgroundColor: c.primary, position: "relative" }}
  >
    <Animated.View style={{ width: "100%", height: "100%", transform: [{ translateX: txAnim }, { translateY: tyAnim }, { scale: scaleAnim }] }}>
      <Svg viewBox={`-20 -20 ${l.size+40} ${l.size+40}`} width="100%" height="100%" accessibilityLabel={`${n}-player Ludi board`}>
        <Rect x={-20} y={-20} width={l.size+40} height={l.size+40} rx={32} fill={c.primary} />
        <Rect x={-7} y={-7} width={l.size+14} height={l.size+14} rx={22} fill={c.gold} />
        <Rect width={l.size} height={l.size} rx={16} fill={c.board} />
        {l.baseCenters.map((p,s) => <G key={`base-${s}`}>
          {l.kind === "classic" ? <Rect x={p.x-112} y={p.y-112} width={224} height={224} rx={18} fill={colorFor(s)} opacity={.88} />
            : <Circle cx={p.x} cy={p.y} r={l.cell*2.25} fill={colorFor(s)} opacity={.9} />}
          {l.bases[s]!.map((b,i)=><Circle key={i} cx={b.x} cy={b.y} r={l.cell*.43} fill={c.paper} opacity={.35}/>)}
          <SvgText x={p.x} y={p.y+(l.kind==="classic"?93:l.cell*1.65)} fontSize={l.kind==="classic"?19:21}
            fontWeight="bold" textAnchor="middle" fill={c.paper}>
            {(players.find((_,i)=>seatSector(i,n)===s)?.cornerName || players.find((_,i)=>seatSector(i,n)===s)?.name || "").slice(0,19)}
          </SvgText>
        </G>)}
        {l.track.map((p,i) => {
          const birth=i%13===BIRTH_POSITION, entrance=i%13===12;
          return <G key={`cell-${i}`}>
            <Rect x={p.x-l.cell/2} y={p.y-l.cell/2} width={l.cell} height={l.cell} rx={l.kind==="classic"?0:5}
              fill={entrance?c.card:birth?colorFor(Math.floor(i/13)):palette[i%palette.length]} stroke={c.primary} strokeWidth={2}/>
            {entrance&&<Path d={`M${p.x-l.cell*.2},${p.y}h${l.cell*.4}m${-l.cell*.17},${-l.cell*.17}l${l.cell*.17},${l.cell*.17}l${-l.cell*.17},${l.cell*.17}`}
              transform={`rotate(${Math.atan2(l.home.y-p.y,l.home.x-p.x)*180/Math.PI} ${p.x} ${p.y})`} stroke={c.primary} strokeWidth={l.cell*.065} fill="none"/>}
            {birth&&<Circle cx={p.x} cy={p.y} r={l.cell*.1} fill={c.paper}/>}
          </G>;
        })}
        {l.lanes.map((lane,s)=><G key={`lane-${s}`}>
          {lane.map((p,i)=><Rect key={i} x={p.x-l.cell/2} y={p.y-l.cell/2} width={l.cell} height={l.cell}
            fill={colorFor(s)} stroke={c.primary} strokeWidth={2} rx={l.kind==="classic"?0:4}/>)}
          <Polygon points={heavenTriangle(l,s).points.map(p=>`${p.x},${p.y}`).join(" ")} fill={colorFor(s)} stroke={c.gold} strokeWidth={4}/>
        </G>)}
        <G transform={`translate(${l.home.x},${l.home.y})`}>
          <Rect x={-23} y={-16} width={46} height={32} fill={c.primary}/>
          <Polygon points="-23,-16 0,0 23,-16" fill={c.ink}/><Polygon points="-23,16 0,0 23,16" fill={c.ink}/>
          <Path d="M-23 -16L23 16M23 -16L-23 16" stroke={c.gold} strokeWidth={5}/>
        </G>
        {walking.flatMap((player,s)=>player.pieces.map((progress,i)=>{
          const p=piecePoint(l,s,n,i,progress), stacked=player.pieces.slice(0,i).filter(v=>v===progress&&v>=0).length;
          const radius=l.cell*.35, x=p.x+(stacked%2)*radius*.7, y=p.y-Math.floor(stacked/2)*radius*.65;
          const legal=!disabled&&player.id===room?.meId&&!!room.legalMoves.find(m=>m.piece===i);
          return <G key={`${player.id}-${i}`} testID={`piece-${s}-${i}`} accessibilityRole={legal?"button":undefined}
            accessibilityLabel={`${player.name}, piece ${labels.spoken(i)}: ${describeProgress(progress,l.trackLength)}${legal?", playable":""}`}
            onPress={legal?()=>onSelect?.(i):undefined}>
            {legal&&<Circle cx={x} cy={y} r={l.cell*.85} fill="transparent"/>}
            {legal&&<Circle cx={x} cy={y} r={radius*1.85} fill={c.gold} opacity={selected===i?.65:.25}/>}
            <Circle cx={x} cy={y} r={radius} fill={player.color} stroke={selected===i?c.gold:c.paper} strokeWidth={selected===i?4:3}/>
            <SvgText x={x} y={y+radius*.38} textAnchor="middle" fontWeight="bold" fontSize={radius*1.2} fill={c.paper}>{labels.mark(i)}</SvgText>
          </G>;
        }))}
        {seat>=0&&target&&uniqueMoves.map((move,i)=>{
          const p=piecePoint(l,seat,n,move.piece,move.destination);
          return <G key={`${move.destination}-${i}`} testID={`destination-${move.destination}`} accessibilityRole="button"
            accessibilityLabel={`Move piece ${labels.spoken(move.piece)} to ${describeProgress(move.destination,l.trackLength)}`}
            onPress={()=>onMove?.(move)}>
            <Circle cx={p.x} cy={p.y} r={l.cell*.92} fill="transparent"/>
            <Circle cx={p.x} cy={p.y} r={l.cell*.62} fill={c.gold} stroke={c.paper} strokeWidth={4}/>
            <SvgText x={p.x} y={p.y+l.cell*.17} fontSize={l.cell*.52} fontWeight="bold" textAnchor="middle" fill={c.ink}>✓</SvgText>
          </G>;
        })}
      </Svg>
    </Animated.View>
    {reaction && (
      <View
        pointerEvents="none"
        testID="floating-board-reaction"
        style={{
          position: "absolute", top: 12, left: 12, right: 12, alignItems: "center",
        }}
      >
        <View style={{
          backgroundColor: reaction.tone === "kill" ? c.destructive : reaction.tone === "heaven" ? c.gold : c.primary,
          borderColor: reaction.tone === "heaven" ? c.primary : c.card,
          borderWidth: 2, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8, maxWidth: "92%",
        }}>
          <Text style={{
            fontFamily: "BricolageGrotesque_800ExtraBold", fontSize: 15,
            color: reaction.tone === "heaven" ? c.ink : c.primaryForeground,
          }} numberOfLines={2}>
            {reaction.badge} {reaction.text}
          </Text>
          <Text style={{
            fontFamily: "BricolageGrotesque_600SemiBold", fontSize: 11,
            color: reaction.tone === "heaven" ? c.ink : c.primaryForeground, opacity: 0.85,
          }} numberOfLines={1}>
            {reaction.actorName}
          </Text>
        </View>
      </View>
    )}
    {zoomTarget.zoomed && (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Zoom out to full board"
        testID="button-board-zoom-out"
        onPress={() => setZoomDismissed(true)}
        style={{ position: "absolute", top: 10, right: 10, backgroundColor: c.card, borderColor: c.border, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}
      >
        <Text style={{ fontFamily: "BricolageGrotesque_700Bold", fontSize: 12, color: c.primary }}>Full board</Text>
      </Pressable>
    )}
  </View>;
}
