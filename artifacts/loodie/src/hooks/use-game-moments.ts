import { useCallback, useEffect, useRef, useState } from 'react';
import type { Room } from '@workspace/api-client-react';
import { advanceMomentHistory, createMomentHistory, previewMoment, queueMoments, type GameMoment, type MomentKind } from '@/lib/game-moments';
import { useMomentFeedback } from './use-moment-feedback';

export function useGameMoments(room: Room, initialPreview?: MomentKind) {
  const history = useRef(createMomentHistory(room));
  const sequence = useRef(0);
  const [queue, setQueue] = useState<GameMoment[]>(() => {
    const sample = initialPreview ? previewMoment(room, initialPreview, 'initial-effect-preview') : null;
    return sample ? [sample] : [];
  });
  const moment = queue[0] ?? null;
  const feedback = useMomentFeedback(moment);

  useEffect(() => {
    const next = advanceMomentHistory(room, history.current);
    history.current = next.history;
    if (next.reset) setQueue([]);
    else if (next.moments.length) setQueue(previous => queueMoments(previous, next.moments));
  }, [room.code, room.events, room.players, room.status, room.winnerId]);

  useEffect(() => {
    if (!moment) return;
    const timer = setTimeout(() => setQueue(previous => previous[0]?.id === moment.id ? previous.slice(1) : previous),
      moment.kind === 'win' ? 4200 : moment.kind === 'heaven' ? 2900 : 1900);
    return () => clearTimeout(timer);
  }, [moment?.id]);

  const preview = useCallback((kind: MomentKind) => {
    const sample = previewMoment(room, kind, `effect-preview-${++sequence.current}`);
    if (sample) {
      setQueue([sample]);
      feedback.previewFeedback(kind);
    }
  }, [room, feedback.previewFeedback]);
  const dismiss = useCallback(() => setQueue([]), []);

  return { moment, preview, dismiss, feedback };
}
