import { SWAP_CHECK_PENDING, swapRefusedText } from '../schedule/swap-accept';
import type { SwapView } from '../schedule/swap-dialog';
import { WAITING_FOR_SUPERVISOR } from './notification-text';
import { AppNotification, NotificationType } from './notification.service';

/** What a notification asks to decide: a swap or a cover, by its id. */
export interface AskedRequest {
  kind: 'swap' | 'cover';
  id: string;
}

/** A swap or a cover as escala-api gives it now: the notification only says what it was when it was sent. */
export type RequestNow = Pick<SwapView, 'status' | 'requesterName' | 'colleagueName' | 'refusal' | 'rejectionReason'> | CoverNow;

interface CoverNow {
  status: 'OPEN' | 'AWAITING' | 'FILLED' | 'CLOSED';
  vacatedMemberName: string | null;
  awaitingMemberId: string | null;
  awaitingMemberName: string | null;
}

// The status in which each kind of question still waits for its answer
const WAITING: Partial<Record<NotificationType, RequestNow['status']>> = {
  SWAP_REQUESTED: 'PENDING',
  SWAP_APPROVAL_REQUESTED: 'AWAITING_APPROVAL',
  COVER_APPROVAL_REQUESTED: 'AWAITING',
};

/** The swap or cover a SWAP_APPROVAL_REQUESTED or COVER_APPROVAL_REQUESTED asks the supervisor to decide (SCRUM-74). */
export function approvalOf(each: AppNotification): AskedRequest | null {
  if (each.type === 'SWAP_APPROVAL_REQUESTED' && each.swapRequestId) {
    return { kind: 'swap', id: each.swapRequestId };
  }
  if (each.type === 'COVER_APPROVAL_REQUESTED' && each.coverRequestId) {
    return { kind: 'cover', id: each.coverRequestId };
  }
  return null;
}

/** The request to read before the notification is shown: who is in it, and whether it still waits for an answer. */
export function requestOf(each: AppNotification): AskedRequest | null {
  return each.type === 'SWAP_REQUESTED' && each.swapRequestId ? { kind: 'swap', id: each.swapRequestId } : approvalOf(each);
}

/** Whether the request was already answered, here or elsewhere. Not known (it was not read): it still waits. */
export function isAnswered(each: AppNotification, now: RequestNow | undefined): boolean {
  return now !== undefined && (now.status !== WAITING[each.type] || ('refusal' in now && Boolean(now.refusal)));
}

/** What came of a request already answered, for the member asked to swap or the supervisor asked to approve. */
export function answeredNote(each: AppNotification, now: RequestNow): string {
  if (each.type !== 'SWAP_REQUESTED') {
    return 'Already decided.';
  }
  switch (now.status) {
    case 'DECLINED':
      return SWAP_DECLINED;
    case 'ACCEPTED':
      return 'Swap done.';
    case 'AWAITING_APPROVAL':
      return WAITING_FOR_SUPERVISOR;
    case 'REJECTED':
      return `Rejected: ${('rejectionReason' in now && now.rejectionReason) || 'no reason given'}`;
    default:
      return swapRefusedText(now as SwapView) ?? SWAP_CHECK_PENDING;
  }
}

export const SWAP_DECLINED = 'You declined this swap.';

/** Who is in the request, in words, for the supervisor who decides it. */
export function whoIsIn(now: RequestNow): string | null {
  if ('requesterName' in now) {
    return `${now.requesterName} and ${now.colleagueName} exchange these shifts.`;
  }
  return now.awaitingMemberId && now.awaitingMemberName
    ? `${now.vacatedMemberName ?? 'A member'} leaves, ${now.awaitingMemberName} comes in.`
    : null;
}

export const SHIFT_ENDED = 'The shift has ended.';

/** Whether a shift of the notification has started. A cover or a swap is refused from then on. */
export function hasStarted(each: AppNotification, now: Date): boolean {
  return isBy(now, each, each.startsAt, each.previousStartsAt);
}

/** Whether a shift of the notification has ended: nothing about it can be answered, as on its card (SCRUM-184). */
export function hasEnded(each: AppNotification, now: Date): boolean {
  return isBy(now, each, each.endsAt, each.previousEndsAt);
}

// A swap has two shifts
function isBy(now: Date, each: AppNotification, own?: string | null, other?: string | null): boolean {
  const times = each.type.startsWith('SWAP') ? [own, other] : [own];
  return times.some((time) => time != null && Date.parse(time) <= now.getTime());
}
