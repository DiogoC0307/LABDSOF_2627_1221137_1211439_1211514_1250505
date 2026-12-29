import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { todayInLisbon } from '../schedule/iso-week';
import { lisbonTime } from '../schedule/shift-time';
import { failureText, fieldError, fieldErrors, period } from './extra-hours-text';
import { ExtraHours, ExtraHoursRegistration, ExtraHoursService } from './extra-hours.service';
import { focusAfterRender } from '../shared/focus';
import { MomentField } from './moment-field';
import { ReasonField } from './reason-field';

/** The shift to extend; null to register an off-hours call-out. */
export type RegisterExtraHoursData = { slotId: string; startsAt: string; endsAt: string } | null;

/**
 * Registers a shift extension or an off-hours call-out (SCRUM-84), after it or while it is still going on. An
 * extension starts when the shift ended, so only a call-out asks for the start. Closes with what was saved.
 */
@Component({
  selector: 'app-register-extra-hours-dialog',
  imports: [MatButton, MatDialogTitle, MatDialogContent, MatDialogActions, MatDialogClose, MomentField, ReasonField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ shift ? 'Register extension' : 'Register call-out' }}</h2>
    <form class="mb-0! gap-0!" novalidate (submit)="$event.preventDefault(); save()">
      <mat-dialog-content class="flex flex-col gap-4">
        @if (shift) {
          <p>
            Your shift: {{ shiftText }}.<br />
            The extension starts when the shift ended.
          </p>
        } @else {
          <app-moment-field #start legend="Started" fieldName="startsAt" [day]="today" [error]="errors()['startsAt']" />
        }
        <label class="text-base!">
          <input type="checkbox" name="ongoing" [checked]="ongoing()" (change)="ongoing.set($any($event.target).checked)" />
          It is still going on
        </label>
        @if (ongoing()) {
          <p>Add the end when it is over. The supervisors are asked only then.</p>
        } @else {
          <app-moment-field #end legend="Ended" fieldName="endsAt" [day]="endDay" [error]="errors()['endsAt']" />
        }
        <app-reason-field #reason label="Reason" fieldName="reason" [error]="errors()['reason']" />
        @if (failure(); as text) {
          <p class="error m-0!" role="alert">{{ text }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions>
        <button matButton="outlined" type="button" [mat-dialog-close]="undefined">Cancel</button>
        <button matButton="filled" type="submit" class="register" [disabled]="saving()">Register</button>
      </mat-dialog-actions>
    </form>
  `,
})
export class RegisterExtraHoursDialog {
  private readonly extraHours = inject(ExtraHoursService);
  private readonly dialog = inject<MatDialogRef<RegisterExtraHoursDialog, ExtraHours>>(MatDialogRef);
  private readonly focus = focusAfterRender();
  protected readonly shift = inject<RegisterExtraHoursData>(MAT_DIALOG_DATA);

  protected readonly today = todayInLisbon();
  protected readonly endDay = this.shift ? lisbonTime(this.shift.endsAt).date : this.today;
  protected readonly shiftText = this.shift ? period(this.shift.startsAt, this.shift.endsAt) : '';

  protected readonly ongoing = signal(false);
  protected readonly errors = signal<Readonly<Record<string, string>>>({});
  protected readonly failure = signal<string | null>(null);
  protected readonly saving = signal(false);

  private readonly start = viewChild<MomentField>('start');
  private readonly end = viewChild<MomentField>('end');
  private readonly reason = viewChild.required<ReasonField>('reason');

  protected save(): void {
    if (this.saving()) {
      return;
    }
    const startsAt = this.start()?.instant() ?? null;
    const endsAt = this.end()?.instant() ?? null;
    const reason = this.reason().text().trim();
    const missing = [
      !this.shift && !startsAt ? 'startsAt' : null,
      !this.ongoing() && !endsAt ? 'endsAt' : null,
      !reason ? 'reason' : null,
    ].filter((field) => field !== null);
    this.failure.set(null);
    this.showErrors(Object.fromEntries(missing.map((field) => [field, fieldError({ field, code: 'required' })])));
    if (missing.length > 0) {
      return;
    }
    const registration: ExtraHoursRegistration = this.shift
      ? { kind: 'EXTENSION', slotId: this.shift.slotId, endsAt, reason }
      : { kind: 'CALL_OUT', startsAt: startsAt!, endsAt, reason };
    this.saving.set(true);
    this.extraHours.register(registration).subscribe({
      next: (saved) => this.dialog.close(saved),
      error: (failure: HttpErrorResponse) => {
        this.saving.set(false);
        // The shift of an extension, and its start, are not fields here: what is wrong with them is told under the form
        const { slotId, startsAt, ...others } = fieldErrors(failure);
        const onForm = this.shift || !startsAt ? others : { startsAt, ...others };
        this.showErrors(onForm);
        if (slotId || Object.keys(onForm).length === 0) {
          this.failure.set(failureText(failure));
        }
      },
    });
  }

  // The focus goes to the first field with an error
  private showErrors(errors: Record<string, string>): void {
    this.errors.set(errors);
    this.focus('[aria-invalid="true"]');
  }
}
