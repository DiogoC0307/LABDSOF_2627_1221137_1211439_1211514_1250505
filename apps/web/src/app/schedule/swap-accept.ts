import { HttpClient } from '@angular/common/http';
import { EMPTY, Observable, catchError, exhaustMap, last, of, startWith, switchMap, takeUntil, takeWhile, timer } from 'rxjs';
import type { SwapView } from './swap-dialog';

const POLL_EVERY_MS = 1000;
const GIVE_UP_AFTER_MS = 20_000;

export const CHECKING_SWAP = 'Checking both shifts…';
export const SWAP_CHECK_PENDING = 'Check pending. Your shift will update when the check completes.';

/**
 * Accepts a swap and follows it while the worker checks each member for the shift they would take (SCRUM-187). Emits
 * once: the swap applied, refused with its reason, or still being checked when the worker takes too long.
 */
export function acceptSwap(http: HttpClient, id: string): Observable<SwapView> {
  return http.post<SwapView>(`/api/v1/swaps/${id}/accept`, null).pipe(
    switchMap((accepted) =>
      isBeingChecked(accepted)
        ? timer(POLL_EVERY_MS, POLL_EVERY_MS).pipe(
            // A read that fails is tried again at the next one
            exhaustMap(() => http.get<SwapView>(`/api/v1/swaps/${id}`).pipe(catchError(() => EMPTY))),
            takeWhile(isBeingChecked, true),
            takeUntil(timer(GIVE_UP_AFTER_MS)),
            startWith(accepted),
            last(),
          )
        : of(accepted),
    ),
  );
}

export function isBeingChecked(swap: SwapView): boolean {
  return swap.status === 'PENDING' && !swap.refusal;
}

/** The sentence for a swap that one of the two can't do; null when nothing refuses it. */
export function swapRefusedText(swap: SwapView): string | null {
  return swap.refusal ? `This swap can't be done. ${swap.refusal}` : null;
}
