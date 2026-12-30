import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { catchError, forkJoin, of } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import {
  CHECKING_SWAP,
  SWAP_CHECK_PENDING,
  SWAP_STARTED,
  acceptSwap,
  isBeingChecked,
  swapCheckFailedText,
  swapRefusedText,
  swapRejectedText,
} from './swap-accept';
import { formatShift } from '../notifications/notification-text';
import { keepFocus } from '../shared/focus';
import { LoadError, whyNot } from '../shared/load-error';
import { PersonCircle } from '../shared/person-circle';
import { Piquete, SlotRole } from './piquete';
import { RosterChanges } from './roster-changes';

/** Ask to swap one of my published slots, or open a request to see it and decline. */
export type SwapDialogData = { kind: 'ask'; slotId: string; shift: string } | { kind: 'request'; requestId: string };

export interface SwapView {
  id: string;
  status: 'PENDING' | 'DECLINED' | 'ACCEPTED' | 'AWAITING_APPROVAL' | 'REJECTED';
  requesterId: string;
  colleagueId: string;
  requesterName: string;
  colleagueName: string;
  requesterRole: SlotRole;
  requesterStartsAt: string;
  requesterEndsAt: string;
  colleagueRole: SlotRole;
  colleagueStartsAt: string;
  colleagueEndsAt: string;
  requesterSlotId: string;
  colleagueSlotId: string;
  week: string;
  /** Why the swap can't be done, after the colleague accepted (SCRUM-187): my own reason, or that the colleague can't. */
  refusal?: string | null;
  /** The worker could not check one of them; the colleague can accept again. */
  checkFailed?: boolean;
  /** Why the supervisor rejected it (SCRUM-74 AC2); null unless REJECTED. */
  rejectionReason?: string | null;
  /** REJECTED by nobody: a published week changed one of the two shifts (SCRUM-206). */
  shiftChanged?: boolean;
}

export interface SwapOption {
  slotId: string;
  memberId: string;
  memberName: string;
  role: SlotRole;
  startsAt: string;
  endsAt: string;
}

interface SwapErrorBody {
  message?: string;
  errors?: { code?: string }[];
}

/** The sentence for a refusal, from the API when it sends one; without one it was not refused, it did not work. */
export function swapRefusal(error: HttpErrorResponse, otherwise = 'Could not ask for this swap.'): string {
  const body = error.error as SwapErrorBody | null;
  if (body && typeof body.message === 'string' && body.message.length > 0) {
    return body.message;
  }
  switch (body?.errors?.[0]?.code) {
    case 'too_soon':
      return 'This shift starts in less than 2 hours. Use "I can\'t come" instead.';
    case 'wrong_function':
      return 'This swap can\'t be asked: you both need the function of the shift you would take.';
    case 'already_asked':
      return 'You already asked this colleague to swap these shifts.';
    case 'no_driver':
      return "This swap can't be done: the shift you would take would have no driver.";
    case 'not_a_colleague':
      return 'Choose a colleague\'s shift.';
    default:
      return otherwise;
  }
}

/**
 * Ask a colleague to swap a published shift, or open that request (SCRUM-68). Angular Material dialog.
 * The colleague accepts here and, once both are checked, the two published shifts exchange holders (SCRUM-69,
 * SCRUM-187).
 */
@Component({
  selector: 'app-swap-dialog',
  imports: [LoadError, MatButton, MatIconButton, MatDialogTitle, MatDialogContent, MatDialogActions, MatDialogClose, PersonCircle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './swap-dialog.html',
  styleUrl: './swap-dialog.css',
})
export class SwapDialog {
  private readonly http = inject(HttpClient);
  private readonly dialogRef = inject<MatDialogRef<SwapDialog>>(MatDialogRef);
  private readonly data = inject<SwapDialogData>(MAT_DIALOG_DATA);
  private readonly auth = inject(AuthService);
  private readonly roster = inject(RosterChanges);
  private readonly keepFocus = keepFocus();

  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly loadError = signal<string | null>(null); // It did not load: "Try again"
  protected readonly options = signal<SwapOption[]>([]);
  protected readonly request = signal<SwapView | null>(null);
  protected readonly asking = signal(false);
  protected readonly asked = signal<string | null>(null); // Who was asked
  // What the colleague who accepted reads while the swap is checked
  private readonly checkNote = signal<string | null>(null);
  // Colleagues' shifts that the rules refused for mine: those swaps are still pending, so the API does not let them be asked again
  protected readonly refusedSlotIds = signal<ReadonlySet<string>>(new Set());
  // After a published week ended the swap: the shift of who asked as it is now, while they are still on it (SCRUM-206)
  private readonly stillOn = signal<{ slotId: string; shift: string } | null>(null);
  private slotId: string | null = this.data.kind === 'ask' ? this.data.slotId : null;
  protected readonly giving = signal(this.data.kind === 'ask' ? this.data.shift : null); // That shift, in words

  constructor() {
    this.load();
  }

  /** The colleagues to ask, once it is known for which shift; before that, the request that was opened. */
  protected load(): void {
    if (this.slotId) {
      this.loadOptions(this.slotId);
    } else if (this.data.kind === 'request') {
      this.loadRequest(this.data.requestId);
    }
  }

  protected shiftLine(option: SwapOption): string {
    return formatShift(option.role, option.startsAt, option.endsAt);
  }

  protected yours(): string | null {
    return this.lines()?.yours ?? null;
  }

  protected theirs(): string | null {
    return this.lines()?.theirs ?? null;
  }

  protected theirName(): string | null {
    return this.lines()?.theirName ?? null;
  }

  protected statusLabel(): string | null {
    const request = this.request();
    if (!request) {
      return null;
    }
    if (request.status === 'DECLINED') {
      return 'Declined';
    }
    if (request.status === 'ACCEPTED') {
      return 'Done';
    }
    // SCRUM-74: the corps requires the supervisor's approval
    if (request.status === 'AWAITING_APPROVAL') {
      return 'Waiting for the supervisor';
    }
    if (request.status === 'REJECTED') {
      return swapRejectedText(request);
    }
    return (
      this.checkNote() ??
      swapRefusedText(request) ??
      (this.started(request) ? SWAP_STARTED : null) ??
      swapCheckFailedText(request, this.mine()) ??
      (this.mine() ? 'Waiting for an answer.' : null)
    );
  }

  protected canDecline(): boolean {
    return this.canAccept();
  }

  protected canAccept(): boolean {
    const request = this.request();
    return (
      request?.status === 'PENDING' && request.colleagueId === this.auth.session()?.memberId && !this.started(request)
    );
  }

  // Closed when the first of the two shifts starts, as in the notifications (SCRUM-184)
  private started({ requesterStartsAt, colleagueStartsAt }: SwapView): boolean {
    return Math.min(Date.parse(requesterStartsAt), Date.parse(colleagueStartsAt)) <= Date.now();
  }

  // The colleague declined, or accepted and the rules refused it: that swap stays pending (SCRUM-219). Or a published
  // week ended it, and who asked is still on their shift (SCRUM-206)
  protected canAskSomeoneElse(): boolean {
    const request = this.request();
    return (
      request !== null &&
      this.mine() &&
      (request.status === 'DECLINED' || this.refused(request) || this.stillOn() !== null)
    );
  }

  private refused({ status, refusal }: SwapView): boolean {
    return status === 'PENDING' && Boolean(refusal);
  }

  protected ask(option: SwapOption): void {
    if (!this.slotId || this.asking()) {
      return;
    }
    this.error.set(null);
    this.asking.set(true);
    this.http
      .post<SwapView>('/api/v1/swaps', { requesterSlotId: this.slotId, colleagueSlotId: option.slotId })
      .subscribe({
        next: () => {
          this.asking.set(false);
          this.asked.set(option.memberName);
          this.options.set([]);
          this.keepFocus('h2');
        },
        error: (error: HttpErrorResponse) => {
          this.asking.set(false);
          this.error.set(swapRefusal(error, `Could not ask for this swap. ${whyNot(error)}`));
        },
      });
  }

  protected accept(): void {
    const request = this.request();
    if (!request || this.asking()) {
      return;
    }
    this.error.set(null);
    this.asking.set(true);
    this.checkNote.set(CHECKING_SWAP);
    acceptSwap(this.http, request.id).subscribe({
      next: (updated) => {
        this.asking.set(false);
        this.checkNote.set(isBeingChecked(updated) ? SWAP_CHECK_PENDING : null);
        this.request.set(updated);
        this.roster.changed.next();
        this.keepFocus('h2');
      },
      error: (error: HttpErrorResponse) => {
        this.asking.set(false);
        this.checkNote.set(null);
        this.error.set(swapRefusal(error, `Could not accept this swap. ${whyNot(error)}`));
      },
    });
  }

  protected decline(): void {
    const request = this.request();
    if (!request || this.asking()) {
      return;
    }
    this.error.set(null);
    this.asking.set(true);
    this.http.post<SwapView>(`/api/v1/swaps/${request.id}/decline`, null).subscribe({
      next: (updated) => {
        this.asking.set(false);
        this.request.set(updated);
        this.keepFocus('h2');
      },
      error: (error: HttpErrorResponse) => {
        this.asking.set(false);
        this.error.set(swapRefusal(error, `Could not decline this swap. ${whyNot(error)}`));
      },
    });
  }

  protected askSomeoneElse(): void {
    const request = this.request();
    if (!request) {
      return;
    }
    const { slotId, shift } = this.stillOn() ?? { slotId: request.requesterSlotId, shift: this.yours() };
    this.giving.set(shift);
    this.refusedSlotIds.set(new Set(this.refused(request) ? [request.colleagueSlotId] : []));
    this.request.set(null);
    this.asked.set(null);
    this.slotId = slotId;
    this.loadOptions(slotId);
    this.keepFocus('h2');
  }

  protected close(): void {
    this.dialogRef.close();
  }

  private mine(): boolean {
    return this.request()?.requesterId === this.auth.session()?.memberId;
  }

  private lines(): { yours: string; theirs: string; theirName: string } | null {
    const request = this.request();
    if (!request) {
      return null;
    }
    const mine = this.mine();
    return {
      yours: mine
        ? formatShift(request.requesterRole, request.requesterStartsAt, request.requesterEndsAt)
        : formatShift(request.colleagueRole, request.colleagueStartsAt, request.colleagueEndsAt),
      theirs: mine
        ? formatShift(request.colleagueRole, request.colleagueStartsAt, request.colleagueEndsAt)
        : formatShift(request.requesterRole, request.requesterStartsAt, request.requesterEndsAt),
      theirName: mine ? request.colleagueName : request.requesterName,
    };
  }

  private loadOptions(slotId: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.loadError.set(null);
    forkJoin({
      options: this.http.get<SwapOption[]>('/api/v1/swaps/options', { params: { slotId } }),
      // Only to leave out what was refused before: if it fails, the list still shows
      swaps: this.http.get<SwapView[]>('/api/v1/swaps').pipe(catchError(() => of<SwapView[]>([]))),
    }).subscribe({
      next: ({ options, swaps }) => {
        this.loading.set(false);
        const refused = swaps.filter((swap) => swap.requesterSlotId === slotId && this.refused(swap));
        this.refusedSlotIds.update((known) => new Set([...known, ...refused.map((swap) => swap.colleagueSlotId)]));
        this.options.set(options.filter((option) => !this.refusedSlotIds().has(option.slotId)));
      },
      error: (error: HttpErrorResponse) => {
        this.loading.set(false);
        this.options.set([]);
        // The shift went to someone else since: an old notification still offers to ask (SCRUM-219)
        const refusal = error.status === 404 ? 'You are no longer on this shift.' : swapRefusal(error, '');
        if (refusal) {
          this.error.set(refusal);
        } else {
          this.loadError.set(`Could not load your colleagues' shifts. ${whyNot(error)}`);
        }
      },
    });
  }

  private loadRequest(id: string): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.http.get<SwapView>(`/api/v1/swaps/${id}`).subscribe({
      next: (request) => {
        this.loading.set(false);
        this.request.set(request);
        this.slotId = request.requesterSlotId;
        if (request.shiftChanged && this.mine()) {
          this.loadShiftNow(request);
        }
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.loadError.set(`Could not open this swap. ${whyNot(error)}`);
      },
    });
  }

  // The swap keeps the shifts as they were when it was asked. In the week as it is now, who asked may have other times,
  // another place of the same shift, or no place: then, or when this does not load, there is nothing to offer
  private loadShiftNow({ week, requesterId, requesterSlotId }: SwapView): void {
    this.http.get<Piquete[]>('/api/v1/piquetes', { params: { week } }).subscribe({
      next: (shifts) => {
        const shift = shifts.find(({ slots }) => slots.some((slot) => slot.id === requesterSlotId));
        const slot = shift?.slots.find(({ memberId }) => memberId === requesterId);
        if (slot && shift?.startsAt && Date.parse(shift.startsAt) > Date.now()) {
          this.stillOn.set({ slotId: slot.id, shift: formatShift(slot.role, shift.startsAt, shift.endsAt) });
        }
      },
      error: () => this.stillOn.set(null),
    });
  }
}
