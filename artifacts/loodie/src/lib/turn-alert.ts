export const TURN_ALERT_STORAGE_KEY = 'ludi-turn-alert-v1';

/** On unless the player switched it off in this browser. */
export function readTurnAlert(storage?: Pick<Storage, 'getItem'>) {
  try { return storage?.getItem(TURN_ALERT_STORAGE_KEY) !== 'off'; }
  catch { return true; }
}
