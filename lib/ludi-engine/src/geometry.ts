import { BIRTH_POSITION } from "./index.ts";
export type Pt = { x: number; y: number };
export interface BoardLayout {
  kind: "classic" | "expanded"; size: number; cell: number; sectors: number;
  trackLength: number; track: Pt[]; lanes: Pt[][]; bases: Pt[][];
  baseCenters: Pt[]; home: Pt;
}
export const sectorsFor = (count: number) => count <= 4 ? 4 : count;
export const seatSector = (seat: number, count: number) => Math.floor(seat * sectorsFor(count) / Math.max(1, count));
export const seatStart = (seat: number, count: number) => seatSector(seat, count) * 13;
export const isBirthSquare = (index: number) => index % 13 === BIRTH_POSITION;
const path: [number, number][] = [
  [1,6],[2,6],[3,6],[4,6],[5,6],[6,5],[6,4],[6,3],[6,2],[6,1],[6,0],[7,0],
  [8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[9,6],[10,6],[11,6],[12,6],[13,6],[14,6],[14,7],
  [14,8],[13,8],[12,8],[11,8],[10,8],[9,8],[8,9],[8,10],[8,11],[8,12],[8,13],[8,14],[7,14],
  [6,14],[6,13],[6,12],[6,11],[6,10],[6,9],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8],[0,7],[0,6],
];
function rot(p: Pt, turns: number, size: number): Pt {
  let { x, y } = p;
  for (let i = 0; i < turns; i++) [x, y] = [size - y, x];
  return { x, y };
}
function classic(): BoardLayout {
  const c = (x: number, y: number) => ({ x: (x + .5) * 40, y: (y + .5) * 40 });
  return {
    kind: "classic", size: 600, cell: 40, sectors: 4, trackLength: 52,
    track: [...path.slice(-1), ...path.slice(0, -1)].map(([x,y]) => c(x,y)),
    lanes: Array.from({length:4}, (_,s) => [1,2,3,4,5].map(x => rot(c(x,7),s,600))),
    bases: Array.from({length:4}, (_,s) => [[1.5,1.5],[3.5,1.5],[1.5,3.5],[3.5,3.5]].map(([x,y]) => rot(c(x!,y!),s,600))),
    baseCenters: Array.from({length:4}, (_,s) => rot({x:120,y:120},s,600)),
    home: {x:300,y:300},
  };
}
function expanded(sectors: number): BoardLayout {
  const L = sectors * 13, cell = Math.min(40, 2 * Math.PI * 430 / L * .92);
  const angle = (i: number) => -Math.PI/2 + (i+.5)*2*Math.PI/L;
  const at = (a: number,r: number) => ({x:500+Math.cos(a)*r,y:500+Math.sin(a)*r});
  const centers = Array.from({length:sectors},(_,s) => at(angle(s*13+6),sectors>7?268:285));
  const gap = Math.max(17,cell*.62);
  return {
    kind:"expanded",size:1000,cell,sectors,trackLength:L,home:{x:500,y:500},
    track:Array.from({length:L},(_,i)=>at(angle(i),430)),
    lanes:Array.from({length:sectors},(_,s)=>[1,2,3,4,5].map(k=>at(angle((s*13+L-1)%L),430-k*Math.min(cell*1.08,44)))),
    baseCenters:centers,
    bases:centers.map(p=>[{x:p.x-gap,y:p.y-gap},{x:p.x+gap,y:p.y-gap},{x:p.x-gap,y:p.y+gap},{x:p.x+gap,y:p.y+gap}]),
  };
}
const cache = new Map<number,BoardLayout>();
export function getLayout(count: number): BoardLayout {
  const sectors=sectorsFor(count);
  if(!cache.has(sectors)) cache.set(sectors,sectors===4?classic():expanded(sectors));
  return cache.get(sectors)!;
}
export function heavenRadius(layout: BoardLayout) {
  if(layout.kind==="classic") return layout.cell*1.5;
  const {home,cell}=layout;
  const clearance=Math.min(...layout.baseCenters.map(p=>Math.hypot(p.x-home.x,p.y-home.y)))-cell*2.1;
  const end=layout.lanes[0]![4]!;
  return Math.max(70,Math.min(clearance,Math.hypot(end.x-home.x,end.y-home.y)-cell*.9));
}
export function heavenTriangle(layout: BoardLayout,sector: number): {points:Pt[];finish:Pt} {
  const {home,cell}=layout;
  if(layout.kind==="classic") return {
    points:[{x:240,y:240},{x:300,y:300},{x:240,y:360}].map(p=>rot(p,sector,layout.size)),
    finish:rot({x:home.x-cell*.9,y:home.y},sector,layout.size),
  };
  const lane=layout.lanes[sector]![4]!, angle=Math.atan2(lane.y-home.y,lane.x-home.x),radius=heavenRadius(layout);
  const at=(a:number,r:number)=>({x:home.x+Math.cos(a)*r,y:home.y+Math.sin(a)*r});
  return {points:[at(angle-Math.PI/layout.sectors,radius),home,at(angle+Math.PI/layout.sectors,radius)],finish:at(angle,radius*.6)};
}
export function piecePoint(layout:BoardLayout,seat:number,count:number,piece:number,progress:number):Pt {
  const sector=seatSector(seat,count), L=layout.trackLength;
  if(progress<0) return layout.bases[sector]![piece]!;
  if(progress<L) return layout.track[(sector*13+progress)%L]!;
  if(progress<L+5) return layout.lanes[sector]![progress-L]!;
  return heavenTriangle(layout,sector).finish;
}
export function describeProgress(progress:number,L:number):string {
  if(progress<0)return "In base";
  if(progress===BIRTH_POSITION)return "Birth square";
  if(progress===L-1)return "Home entrance";
  if(progress<L)return `Track step ${progress+1} of ${L}`;
  if(progress<L+5)return `Home lane ${progress-L+1} of 5`;
  return "Heaven";
}
