import { View } from "react-native";
import Svg, { Circle, G, Polygon, Rect, Text as SvgText, Path } from "react-native-svg";
import { COLORS, BIRTH_POSITION } from "@workspace/ludi-engine";
import { getLayout, seatSector, heavenTriangle, piecePoint, describeProgress } from "@workspace/ludi-engine/geometry";
import type { Room, LegalMove, Player } from "@workspace/api-client-react";
import { useColors } from "@/hooks/useColors";

export function NativeBoard({ players, room, selected, onSelect, onMove, disabled = false }: {
  players: Player[]; room?: Room; selected?: number | null; onSelect?: (piece: number) => void;
  onMove?: (move: LegalMove) => void; disabled?: boolean;
}) {
  const c = useColors(), l = getLayout(players.length), n = players.length;
  const palette = [c.ink, COLORS[0]!, c.gold, COLORS[1]!, c.card];
  const colorFor = (sector: number) => players.find((_,i) => seatSector(i,n) === sector)?.color ?? c.border;
  const target = room?.players.find(p => p.id === room.meId);
  const seat = room?.players.findIndex(p => p.id === room.meId) ?? -1;
  const moves = !disabled && selected !== null ? room?.legalMoves.filter(m => m.piece === selected) ?? [] : [];
  const uniqueMoves = moves.filter((m,i) => moves.findIndex(other => other.destination === m.destination) === i);
  return <View style={{ aspectRatio: 1, width: "100%", borderRadius: 24, overflow: "hidden", backgroundColor: c.primary }}>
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
      {players.flatMap((player,s)=>player.pieces.map((progress,i)=>{
        const p=piecePoint(l,s,n,i,progress), stacked=player.pieces.slice(0,i).filter(v=>v===progress&&v>=0).length;
        const radius=l.cell*.35, x=p.x+(stacked%2)*radius*.7, y=p.y-Math.floor(stacked/2)*radius*.65;
        const legal=!disabled&&player.id===room?.meId&&!!room.legalMoves.find(m=>m.piece===i);
        return <G key={`${player.id}-${i}`} testID={`piece-${s}-${i}`} accessibilityRole={legal?"button":undefined}
          accessibilityLabel={`${player.name}, piece ${i+1}: ${describeProgress(progress,l.trackLength)}${legal?", playable":""}`}
          onPress={legal?()=>onSelect?.(i):undefined}>
          {legal&&<Circle cx={x} cy={y} r={radius*1.7} fill={c.gold} opacity={selected===i?.6:.2}/>}
          <Circle cx={x} cy={y} r={radius} fill={player.color} stroke={selected===i?c.gold:c.paper} strokeWidth={3}/>
          <SvgText x={x} y={y+radius*.38} textAnchor="middle" fontWeight="bold" fontSize={radius*1.2} fill={c.paper}>{i+1}</SvgText>
        </G>;
      }))}
      {seat>=0&&target&&uniqueMoves.map((move,i)=>{
        const p=piecePoint(l,seat,n,move.piece,move.destination);
        return <G key={`${move.destination}-${i}`} testID={`destination-${move.destination}`} accessibilityRole="button"
          accessibilityLabel={`Move piece ${move.piece+1} to ${describeProgress(move.destination,l.trackLength)}`}
          onPress={()=>onMove?.(move)}>
          <Circle cx={p.x} cy={p.y} r={l.cell*.52} fill={c.gold} stroke={c.paper} strokeWidth={4}/>
          <SvgText x={p.x} y={p.y+l.cell*.15} fontSize={l.cell*.48} fontWeight="bold" textAnchor="middle" fill={c.ink}>✓</SvgText>
        </G>;
      })}
    </Svg>
  </View>;
}
