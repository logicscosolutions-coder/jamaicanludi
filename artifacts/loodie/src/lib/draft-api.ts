import type { DraftAction, PublicDraftRoom } from '@workspace/ludi-engine/draft';
import type { DraftLinkAccountInput, DraftRoomAccountLink } from '@workspace/api-client-react';

const apiBase = () => `${import.meta.env.BASE_URL || '/'}api/draft-rooms`;

export type DraftRoomData = PublicDraftRoom & {
  recordingStatus?: 'signed_out' | 'guest' | 'linked' | 'recording' | 'next_round' | 'different_account';
  milestoneAnnouncements?: { id: string; earnedAt: string; title: string }[];
};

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

export function createDraftRoom(name: string, huffRule: boolean): Promise<DraftRoomData> {
  return request('', { method: 'POST', body: JSON.stringify({ name, huffRule }) });
}

export function getDraftRoom(code: string): Promise<DraftRoomData> {
  return request(`/${encodeURIComponent(code.toUpperCase())}`);
}

export function joinDraftRoom(code: string, name: string): Promise<DraftRoomData> {
  return request(`/${encodeURIComponent(code.toUpperCase())}/join`, {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

export function sendDraftAction(code: string, action: DraftAction): Promise<DraftRoomData> {
  return request(`/${encodeURIComponent(code.toUpperCase())}/actions`, {
    method: 'POST',
    body: JSON.stringify(action),
  });
}

export function linkDraftAccount(code: string, data: DraftLinkAccountInput): Promise<DraftRoomAccountLink> {
  return request(`/${encodeURIComponent(code.toUpperCase())}/account`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}
