import type { DraftAction, PublicDraftRoom } from '@workspace/ludi-engine/draft';

const apiBase = () => `${import.meta.env.BASE_URL || '/'}api/draft-rooms`;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${apiBase()}${path}`, {
    credentials: 'include',
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || 'Could not reach the Draft table.');
  }
  return data as T;
}

export function createDraftRoom(name: string, huffRule: boolean): Promise<PublicDraftRoom> {
  return request('', { method: 'POST', body: JSON.stringify({ name, huffRule }) });
}

export function getDraftRoom(code: string): Promise<PublicDraftRoom> {
  return request(`/${encodeURIComponent(code.toUpperCase())}`);
}

export function joinDraftRoom(code: string, name: string): Promise<PublicDraftRoom> {
  return request(`/${encodeURIComponent(code.toUpperCase())}/join`, {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

export function sendDraftAction(code: string, action: DraftAction): Promise<PublicDraftRoom> {
  return request(`/${encodeURIComponent(code.toUpperCase())}/actions`, {
    method: 'POST',
    body: JSON.stringify(action),
  });
}
