import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  computed,
  inject,
  signal,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle } from '@angular/material/dialog';
import { ReasonField } from '../extra-hours/reason-field';
import { focusFirstInvalid } from '../shared/field-error';
import { LoadError, whyNot } from '../shared/load-error';
import { cantComeReason } from './cant-come-reason';
import { DirectCandidate, DirectChecks, placeGone } from './direct-checks';
import { RosterChanges } from './roster-changes';

export interface DirectAssignData {
  coverRequestId: string;
  place: string; // "Driver, Sat 5 Dec, 20:00 – 08:00 (next day)"
}

interface Option extends DirectCandidate {
  allowed: boolean;
  why: string; // The rules they break, in words
}

// Those who can be chosen come first
const ORDER: DirectCandidate['result'][] = ['ELIGIBLE', 'OVERRIDABLE'];

/**
 * The supervisor assigns a member to a place nobody took, always with a reason (SCRUM-86, ADR 0023). Everyone with the
 * function is checked when it opens: who only said they can't come, or goes over the weekly hours, can still be assigned,
 * with a confirmation.
 */
@Component({
  selector: 'app-direct-assign-dialog',
  imports: [LoadError, MatButton, MatIconButton, MatDialogTitle, MatDialogContent, MatDialogActions, MatDialogClose, ReasonField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './direct-assign-dialog.html',
  styleUrl: './direct-assign-dialog.css',
})
export class DirectAssignDialog {
  private readonly checks = inject(DirectChecks);
  private readonly roster = inject(RosterChanges);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly data = inject<DirectAssignData>(MAT_DIALOG_DATA);

  protected readonly options = signal<Option[] | null>(null); // null while they are checked
  protected readonly loadError = signal<string | null>(null);
  protected readonly chosenId = signal<string | null>(null);
  protected readonly confirmed = signal(false);
  protected readonly reason = signal('');
  protected readonly sending = signal(false);
  protected readonly failure = signal<string | null>(null);
  private readonly pressed = signal(false); // What is missing is said once "Assign" was pressed

  /** What came of it, once there is nothing left to do here; also for whoever opened the dialog. */
  readonly outcome = signal<string | null>(null);

  protected readonly chosen = computed(() => this.options()?.find((each) => each.memberId === this.chosenId()) ?? null);
  protected readonly canChoose = computed(() => this.options()?.some((each) => each.allowed) ?? false);
  protected readonly notChecked = computed(() => this.options()?.some((each) => each.result === 'NOT_CHECKED') ?? false);
  protected readonly errors = computed(() => ({
    member: this.pressed() && !this.chosen() ? 'Choose a member.' : undefined,
    confirm:
      this.pressed() && this.chosen()?.result === 'OVERRIDABLE' && !this.confirmed() ? 'Confirm the override.' : undefined,
    reason: this.pressed() && !this.reason().trim() ? 'Write a reason.' : undefined,
  }));

  constructor() {
    this.load();
  }

  protected load(): void {
    this.options.set(null);
    this.loadError.set(null);
    this.checks.check(this.data.coverRequestId).subscribe({
      next: (candidates) => this.options.set(candidates.map(optionOf).sort((a, b) => rank(a) - rank(b))),
      error: (error: unknown) => {
        const gone = error instanceof HttpErrorResponse ? placeGone(error) : null;
        if (gone) {
          this.finish(gone);
        } else {
          this.loadError.set(`Could not check who can be assigned. ${whyNot(error)}`);
        }
      },
    });
  }

  protected choose(memberId: string): void {
    this.chosenId.set(memberId);
    this.confirmed.set(false); // Each override is confirmed for its own member
  }

  protected checkAgain(title: HTMLElement): void {
    title.focus();
    this.load();
  }

  protected assign(title: HTMLElement): void {
    this.pressed.set(true);
    this.failure.set(null);
    const member = this.chosen();
    const { confirm, reason } = this.errors();
    if (!member || confirm || reason) {
      focusFirstInvalid(this.host, this.injector);
      return;
    }
    if (this.sending()) {
      return;
    }
    this.sending.set(true);
    this.checks
      .assign(this.data.coverRequestId, {
        memberId: member.memberId,
        checkId: member.checkId,
        overrideConfirmed: this.confirmed(),
        reason: this.reason().trim(),
      })
      .subscribe({
        next: () => {
          title.focus();
          this.finish(`${member.memberName} was assigned, and was told with your reason.`);
        },
        error: (failure: HttpErrorResponse) => this.refused(failure, title),
      });
  }

  private refused(failure: HttpErrorResponse, title: HTMLElement): void {
    this.sending.set(false);
    const gone = placeGone(failure);
    if (gone) {
      title.focus();
      this.finish(gone);
    } else if (failure.status === 409) {
      // Their shifts, dates or hours changed since they were checked: what was written stays
      this.failure.set('Something changed since the check, so nobody was assigned. Check the list and assign again.');
      this.chosenId.set(null);
      this.confirmed.set(false);
      this.pressed.set(false);
      this.checkAgain(title);
    } else {
      this.failure.set(`Could not assign. ${whyNot(failure)}`);
    }
  }

  private finish(outcome: string): void {
    this.outcome.set(outcome);
    this.roster.changed.next();
  }
}

function optionOf(candidate: DirectCandidate): Option {
  return {
    ...candidate,
    allowed: ORDER.includes(candidate.result),
    why:
      candidate.result === 'NOT_CHECKED'
        ? "Couldn't be checked."
        : candidate.rules.map((rule) => cantComeReason(rule)).join(' '),
  };
}

function rank(option: Option): number {
  return option.allowed ? ORDER.indexOf(option.result) : ORDER.length;
}
