import { HttpClient } from '@angular/common/http';
import { EMPTY, Observable, catchError, exhaustMap, last, of, startWith, switchMap, takeUntil, takeWhile, timer } from 'rxjs';
import { CoverAnswer, WAITING_FOR_SUPERVISOR } from '../notifications/notification-text';
import type { SwapView } from './swap-dialog';

const POLL_EVERY_MS = 1000;
const GIVE_UP_AFTER_MS = 20_000;

export const CHECKING_SWAP = 'Checking both shifts…';
export const SWAP_CHECK_PENDING = 'Check pending. Your shift will update when the check completes.';
export const SWAP_STARTED = 'One of these shifts has started.';
export const SWAP_SHIFT_CHANGED = "This swap can't be done. One of the two shifts changed.";

/**
 * Accepts a swap and follows it while the worker checks each member for the shift they would take (SCRUM-187). Emits
 * once: the swap applied, refused with its reason, not checked because the worker failed, or still being checked when
 * the worker takes too long.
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
  return swap.status === 'PENDING' && !swap.refusal && !swap.checkFailed;
}

/** The sentence for a swap that one of the two can't do; null when nothing refuses it. */
export function swapRefusedText(swap: SwapView): string | null {
  return swap.refusal ? `This swap can't be done. ${swap.refusal}` : null;
}

/** The sentence for a rejected swap: the supervisor's reason, or that a shift changed, and then nobody rejected it (SCRUM-206). */
export function swapRejectedText({ shiftChanged, rejectionReason }: Pick<SwapView, 'shiftChanged' | 'rejectionReason'>): string {
  return shiftChanged ? SWAP_SHIFT_CHANGED : `Rejected: ${rejectionReason || 'no reason given'}`;
}

/** The sentence for a swap the worker could not check; null when it could. Only the colleague can accept again. */
export function swapCheckFailedText(swap: SwapView, asker = false): string | null {
  if (!swap.checkFailed) {
    return null;
  }
  return `We couldn't check this swap. ${asker ? 'Your colleague can try again.' : 'Try again.'}`;
}

/** What the bell says after Accept, and whether Accept goes away. */
export function swapAnswer(swap: SwapView): CoverAnswer {
  if (isBeingChecked(swap)) {
    return { note: SWAP_CHECK_PENDING, done: false };
  }
  const failed = swapCheckFailedText(swap);
  if (failed) {
    return { note: failed, done: false };
  }
  // It ended while it was being checked
  if (swap.status === 'REJECTED') {
    return { note: swapRejectedText(swap), done: true };
  }
  // SCRUM-74: the corps requires the supervisor's approval
  const accepted = swap.status === 'AWAITING_APPROVAL' ? WAITING_FOR_SUPERVISOR : 'Swap done.';
  return { note: swapRefusedText(swap) ?? accepted, done: true };
}
