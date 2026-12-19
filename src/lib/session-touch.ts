// Client-side throttle for the admin session renewal. The state is shared by all
// tabs and survives navigations, so the five-minute minimum holds across them.

export const MIN_TOUCH_INTERVAL_MS = 5 * 60 * 1000;

export interface TouchState {
  lastTouchAt: number; // last renewal attempt, successful or not
  expiresAt: number; // latest expiry confirmed by the server
}

const KEY = 'ghazal_admin_session_touch';
let memory: TouchState = { lastTouchAt: 0, expiresAt: 0 };

export function readTouchState(): TouchState {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (stored) {
      return {
        lastTouchAt: Math.max(memory.lastTouchAt, Number(stored.lastTouchAt) || 0),
        expiresAt: Math.max(memory.expiresAt, Number(stored.expiresAt) || 0),
      };
    }
  } catch {}
  return memory;
}

export function writeTouchState(patch: Partial<TouchState>) {
  memory = { ...readTouchState(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {}
}

export function isTouchDue(lastTouchAt: number, now: number) {
  // A timestamp from the future (clock changed) must not block renewals forever.
  return now < lastTouchAt || now - lastTouchAt >= MIN_TOUCH_INTERVAL_MS;
}
