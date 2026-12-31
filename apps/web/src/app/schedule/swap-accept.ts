import { HttpClient } from '@angular/common/http';
import { EMPTY, Observable, catchError, exhaustMap, last, of, startWith, switchMap, takeUntil, takeWhile, timer } from 'rxjs';
import type { CoverAnswer } from '../notifications/notification-text';
import { COPY, NOTES } from '../notifications/texts';
import { refusalText } from '../shared/refusals';
import type { SwapView } from './swap-dialog';
import { SWAPS } from './swap-texts';

const POLL_EVERY_MS = 1000;
const GIVE_UP_AFTER_MS = 20_000;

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
  const why = refusalText({ message: swap.refusal ?? undefined, refusalDetail: swap.refusalDetail });
  return why && `${SWAPS().cannotBeDone} ${why}`;
}

/** The sentence for a rejected swap: the supervisor's reason, or that a shift changed, and then nobody rejected it (SCRUM-206). */
export function swapRejectedText({ shiftChanged, rejectionReason }: Pick<SwapView, 'shiftChanged' | 'rejectionReason'>): string {
  return shiftChanged ? SWAPS().shiftChanged : COPY().rejected(rejectionReason || COPY().noReason);
}

/** The sentence for a swap the worker could not check; null when it could. Only the colleague can accept again. */
export function swapCheckFailedText(swap: SwapView, asker = false): string | null {
  if (!swap.checkFailed) {
    return null;
  }
  return asker ? SWAPS().colleagueCanRetry : SWAPS().youCanRetry;
}

/** What the bell says after Accept, and whether Accept goes away. */
export function swapAnswer(swap: SwapView): CoverAnswer {
  if (isBeingChecked(swap)) {
    return { note: SWAPS().checkPending, done: false };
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
  const accepted = swap.status === 'AWAITING_APPROVAL' ? NOTES().waitingForSupervisor : NOTES().swapDone;
  return { note: swapRefusedText(swap) ?? accepted, done: true };
}
