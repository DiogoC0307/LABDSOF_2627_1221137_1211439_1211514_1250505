import { LAST_PIQUETES_KEY } from '../auth/auth.service';
import { noNetwork } from '../shared/load-error';
import { formatLisbon, formatLisbonClock } from '../unavailability/lisbon-time';
import { longDay } from './iso-week';
import { Piquete } from './piquete';
import { SCHEDULE } from './texts';

/** The last week loaded, kept so the roster stays readable offline (RNF06); sign-out removes it. */
interface CachedWeek {
  week: string;
  piquetes: Piquete[];
  savedAt?: string; // Last time it was loaded
}

export function writeCache(cached: CachedWeek): void {
  try {
    localStorage.setItem(LAST_PIQUETES_KEY, JSON.stringify(cached));
  } catch {
    // Storage full or blocked: the roster still shows, it just is not kept for offline use.
  }
}

export function readCache(): CachedWeek | null {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(LAST_PIQUETES_KEY) ?? 'null',
    ) as Partial<CachedWeek> | null;
    return parsed && typeof parsed.week === 'string' && Array.isArray(parsed.piquetes)
      ? {
          week: parsed.week,
          piquetes: parsed.piquetes,
          savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : undefined,
        }
      : null;
  } catch {
    return null;
  }
}

/** "You are offline. Showing the last loaded roster, last updated at 14:05." On another day, also which. */
export function keptNote(error: unknown, since: string | undefined, today: string): string {
  const { offline, notAnswering, lastRoster, lastRosterAt, lastRosterOn } = SCHEDULE();
  const why = noNetwork(error) ? offline : notAnswering;
  if (!since) {
    return `${why} ${lastRoster}`;
  }
  const day = formatLisbon(since).slice(0, 10);
  const time = formatLisbonClock(since);
  return `${why} ${day === today ? lastRosterAt(time) : lastRosterOn(longDay(day), time)}`;
}
