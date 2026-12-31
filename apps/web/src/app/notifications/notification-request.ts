import { swapRefusedText, swapRejectedText } from '../schedule/swap-accept';
import type { SwapView } from '../schedule/swap-dialog';
import { memberName } from '../shared/labels';
import { SWAPS } from '../schedule/swap-texts';
import { AppNotification, NotificationType } from './notification.service';
import { COPY, NOTES } from './texts';

/** What a notification asks to decide: a swap or a cover, by its id. */
export interface AskedRequest {
  kind: 'swap' | 'cover';
  id: string;
}

/** A swap or a cover as escala-api gives it now: the notification only says what it was when it was sent. */
export type RequestNow =
  | Pick<SwapView, 'status' | 'requesterName' | 'colleagueName' | 'refusal' | 'refusalDetail' | 'rejectionReason' | 'shiftChanged'>
  | CoverNow;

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
    // Ended by a published week, not by another supervisor (SCRUM-206)
    return 'shiftChanged' in now && now.shiftChanged ? SWAPS().shiftChanged : NOTES().alreadyDecided;
  }
  switch (now.status) {
    case 'DECLINED':
      return NOTES().swapDeclined;
    case 'ACCEPTED':
      return NOTES().swapDone;
    case 'AWAITING_APPROVAL':
      return NOTES().waitingForSupervisor;
    case 'REJECTED':
      return swapRejectedText(now as SwapView);
    default:
      return swapRefusedText(now as SwapView) ?? SWAPS().checkPending;
  }
}

/** What the supervisor decided on a cover, for the member who accepted it or was assigned; null for any other notification. */
export function coverDecisionNote(each: AppNotification): string | null {
  switch (each.type) {
    case 'COVER_APPROVED':
    case 'COVER_ASSIGNED':
      return NOTES().covering;
    case 'COVER_REJECTED':
      return COPY().rejected(each.note ?? COPY().noReason);
    default:
      return null;
  }
}

/**
 * For a member who was asked to cover a shift and is on it now (SCRUM-221): they covered it, unless something newer says
 * that the supervisor put them there, or that a swap did. The list has the newest ones, so a newer one is always in it.
 */
export function onShiftNote(asked: AppNotification, list: readonly AppNotification[]): string {
  const placed = list.some(
    (each) =>
      Date.parse(each.createdAt) >= Date.parse(asked.createdAt) &&
      (each.type === 'ADDED_TO_SHIFT'
        ? each.shiftId === asked.shiftId
        : each.type === 'SWAP_APPLIED' && [each.startsAt, each.previousStartsAt].includes(asked.startsAt)),
  );
  return placed ? NOTES().onThisShift : NOTES().covering;
}

/** Who is in the request, in words, for the supervisor who decides it. */
export function whoIsIn(now: RequestNow): string | null {
  if ('requesterName' in now) {
    return NOTES().exchange(memberName(now.requesterName), memberName(now.colleagueName));
  }
  return now.awaitingMemberId && now.awaitingMemberName
    ? NOTES().leavesAndComes(
        now.vacatedMemberName ? memberName(now.vacatedMemberName) : NOTES().aMember,
        memberName(now.awaitingMemberName),
      )
    : null;
}

/**
 * Why a notification can no longer be answered, or null while it can (SCRUM-184). Whether the member comes is answered
 * until the shift ends, as on its card. A cover, a swap or an approval closes when the shift starts, as in the API; for
 * a swap, the first of its two shifts.
 */
export function tooLate(each: AppNotification, now: Date): string | null {
  const passed = (time?: string | null) => time != null && Date.parse(time) <= now.getTime();
  if (each.type === 'SHIFT_CONFIRMATION_REQUESTED') {
    return passed(each.endsAt) ? NOTES().shiftEnded : null;
  }
  if (each.type.startsWith('SWAP')) {
    return passed(each.startsAt) || passed(each.previousStartsAt) ? SWAPS().started : null;
  }
  return passed(each.startsAt) ? NOTES().shiftStarted : null;
}
