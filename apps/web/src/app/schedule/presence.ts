import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogActions,
  MatDialogClose,
  MatDialogConfig,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { Subject, finalize, fromEvent } from 'rxjs';
import { noNetwork, whyNot } from '../shared/load-error';
import { PresenceStatus, Slot } from './piquete';
import { scheduleDialogConfig } from './schedule-dialogs';

export type PresenceDecision = 'COMING' | 'CANNOT_COME';

interface PresenceResponse {
  slotId: string;
  presenceStatus: PresenceStatus;
  slotStatus: string;
  slotFreed: boolean;
}

/** The place answered for: the shift in words, and the member's name when a supervisor answers for them. */
export interface PlaceToAnswer {
  slotId: string;
  shift: string; // "Saturday 26 December, 08:00 – 20:00"
  member: string | null; // null: the person signed in
}

/** Asks before "I can't come" is sent: the place opens at once and it can't be undone (SCRUM-184, AC7). */
@Component({
  selector: 'app-cannot-come-dialog',
  imports: [MatButton, MatDialogTitle, MatDialogContent, MatDialogActions, MatDialogClose],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ place.member ? "Mark " + place.member + " as can't come?" : "Tell them you can't come?" }}</h2>
    <mat-dialog-content>
      <p>
        {{ place.shift }}. {{ place.member ? 'Their' : 'Your' }} place opens now and Escala asks colleagues to
        cover. You can't undo this.
      </p>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button mat-stroked-button type="button" class="dialog-secondary" [mat-dialog-close]="false">
        {{ place.member ? 'Keep their shift' : 'Keep my shift' }}
      </button>
      <button mat-flat-button type="button" class="dialog-destructive" [mat-dialog-close]="true">
        {{ place.member ? "Mark as can't come" : "I can't come" }}
      </button>
    </mat-dialog-actions>
  `,
})
export class CannotComeDialog {
  protected readonly place = inject<PlaceToAnswer>(MAT_DIALOG_DATA);
}

/** Asks it. It closes with true only when they confirm, and nothing is sent before that. */
export function askCannotCome(
  dialog: MatDialog,
  place: PlaceToAnswer,
  config: MatDialogConfig = {},
): MatDialogRef<CannotComeDialog, boolean> {
  return dialog.open(CannotComeDialog, { ...scheduleDialogConfig(place, 'alertdialog'), ...config });
}

/**
 * "I'm coming" and "I can't come", sent from a shift card or from the shift's sheet (SCRUM-70, SCRUM-184). The
 * Schedule page provides it, so both show the same state.
 */
@Injectable()
export class PresenceAnswers {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);

  readonly sending = signal<string | null>(null); // The slot whose answer is on its way
  readonly failed = signal<{ slotId: string; message: string; offline: boolean } | null>(null);
  // The last answer in words: read by a screen reader, and on the page when the place was given up
  readonly said = signal<{ text: string; gaveUp: boolean }>({ text: '', gaveUp: false });
  readonly answered = new Subject<string>(); // The slot answered

  // The answers given since the week was loaded, by slot
  private readonly given = signal<Record<string, PresenceStatus>>({});

  constructor() {
    // "There is no network" is over when it is back (SCRUM-221). The answer is not sent by itself: the buttons are there,
    // and "I can't come" can't be undone
    fromEvent(window, 'online')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.failed.update((failed) => (failed?.offline ? null : failed)));
  }

  statusOf(slot: Slot): PresenceStatus | null {
    return this.given()[slot.id] ?? slot.presenceStatus ?? null;
  }

  answer(place: PlaceToAnswer, decision: PresenceDecision): void {
    if (this.sending() !== null) {
      return;
    }
    if (decision === 'COMING') {
      this.send(place, decision);
      return;
    }
    askCannotCome(this.dialog, place)
      .afterClosed()
      .subscribe((confirmed) => {
        if (confirmed) {
          this.send(place, decision);
        }
      });
  }

  /** The week was loaded again: it has the answers now. */
  forget(): void {
    this.given.set({});
  }

  /** Another week or shift is shown: what was said of the last one goes. */
  clear(): void {
    this.failed.set(null);
    this.said.set({ text: '', gaveUp: false });
  }

  private send({ slotId, shift, member }: PlaceToAnswer, decision: PresenceDecision): void {
    this.failed.set(null);
    this.sending.set(slotId);
    this.http
      .post<PresenceResponse>(`/api/v1/slots/${slotId}/presence`, { decision })
      .pipe(finalize(() => this.sending.set(null)))
      .subscribe({
        next: ({ presenceStatus }) => {
          this.given.update((all) => ({ ...all, [slotId]: presenceStatus }));
          const words = decision === 'COMING' ? 'coming' : "can't come";
          const you = decision === 'COMING' ? "You said you're coming" : "You said you can't come";
          const who = member ? `${member} is marked as ${words}` : you;
          // Never that colleagues were asked: when nobody has the function, or the rules refuse everyone, nobody is
          const told = member ? '' : ' The supervisor was told.';
          const next = decision === 'COMING' ? '' : `${told} Escala is now looking for someone to cover it.`;
          const text = `${who}. ${shift}.${next}`;
          this.said.set({ text, gaveUp: decision === 'CANNOT_COME' });
          this.answered.next(slotId);
        },
        error: (failure: HttpErrorResponse) =>
          this.failed.set({
            slotId,
            message:
              failure.status === 403
                ? 'Only the member on this shift can confirm it.'
                : `Could not send your answer. ${whyNot(failure)}`,
            offline: noNetwork(failure),
          }),
      });
  }
}
