import { useCallback, useEffect, useRef, useState } from 'react';
import type { Room } from '@workspace/api-client-react';
import { collectNewMoments, previewMoment, queueMoments, type GameMoment, type MomentKind } from '@/lib/game-moments';

export function useGameMoments(room: Room, initialPreview?: MomentKind) {
  const history = useRef({ code: room.code, seen: new Set(room.events.map(e => e.id)) });
  const sequence = useRef(0);
  const [queue, setQueue] = useState<GameMoment[]>(() => {
    const sample = initialPreview ? previewMoment(room, initialPreview, 'initial-effect-preview') : null;
    return sample ? [sample] : [];
  });
  const moment = queue[0] ?? null;

  useEffect(() => {
    if (history.current.code !== room.code) {
      history.current = { code: room.code, seen: new Set(room.events.map(e => e.id)) };
      setQueue([]);
      return;
    }
    const incoming = collectNewMoments(room, history.current.seen);
    if (incoming.length) setQueue(previous => queueMoments(previous, incoming));
  }, [room.code, room.events, room.players]);

  useEffect(() => {
    if (!moment) return;
    const timer = setTimeout(() => setQueue(previous => previous[0]?.id === moment.id ? previous.slice(1) : previous),
      moment.kind === 'heaven' || moment.kind === 'win' ? 2900 : 1900);
    return () => clearTimeout(timer);
  }, [moment?.id]);

  const preview = useCallback((kind: MomentKind) => {
    const sample = previewMoment(room, kind, `effect-preview-${++sequence.current}`);
    if (sample) setQueue([sample]);
  }, [room]);

  return { moment, preview };
}
