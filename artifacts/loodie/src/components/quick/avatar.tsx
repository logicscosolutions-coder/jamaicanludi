import { avatarUrl } from '@/lib/quick';

export function QuickAvatar({ id, label, color, me, size = 56, connected, testId }: {
  id: string; label: string; color?: string; me?: boolean; size?: number; connected?: boolean; testId?: string;
}) {
  return (
    <span className={`qm-avatar${me ? ' is-me' : ''}`} style={{ width: size, height: size, ['--seat' as string]: color ?? 'hsl(var(--qm-sea))' }} data-testid={testId}>
      <img src={avatarUrl(id)} alt={label} width={size} height={size} draggable={false} />
      {connected !== undefined && <span className={`qm-dot${connected ? ' on' : ''}`} aria-hidden="true" />}
      {me && <span className="qm-you" aria-hidden="true">You</span>}
    </span>
  );
}
