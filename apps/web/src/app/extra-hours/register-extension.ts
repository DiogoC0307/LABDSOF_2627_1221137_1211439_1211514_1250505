import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { addDays } from '../schedule/iso-week';
import { scheduleDialogConfig } from '../schedule/schedule-dialogs';
import { DraftShift } from '../schedule/schedule-model';
import { MINUTES_IN_DAY, timeLabel } from '../schedule/schedule-rules';
import { lisbonInstant } from '../schedule/shift-time';
import { ExtraHours } from './extra-hours.service';
import { MyServiceType } from './my-service-type';
import { RegisterExtraHoursDialog } from './register-dialog';
import { EXTRA_HOURS } from './texts';

const OLDEST_MS = 30 * MINUTES_IN_DAY * 60_000; // The API refuses an extension that started before this

/** "Register extension" on one's own shift that has ended (SCRUM-84), for professionals only. */
@Component({
  selector: 'app-register-extension',
  imports: [MatButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (offered()) {
      <button matButton="outlined" type="button" class="register-extension" (click)="open()">{{ t().registerExtension }}</button>
    }
  `,
})
export class RegisterExtension {
  protected readonly t = EXTRA_HOURS;
  private readonly serviceType = inject(MyServiceType);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  readonly shift = input.required<DraftShift>();
  readonly slotId = input.required<string>();

  private readonly endsAt = computed(() => this.instant(this.shift().end));

  protected readonly offered = computed(() => {
    const sinceEnd = Date.now() - Date.parse(this.endsAt());
    return this.serviceType.professional() && sinceEnd >= 0 && sinceEnd <= OLDEST_MS;
  });

  protected open(): void {
    const data = { slotId: this.slotId(), startsAt: this.instant(this.shift().start), endsAt: this.endsAt() };
    this.dialog
      .open<RegisterExtraHoursDialog, unknown, ExtraHours>(RegisterExtraHoursDialog, scheduleDialogConfig(data, 'dialog'))
      .afterClosed()
      .subscribe((saved) => {
        if (saved) {
          this.snackBar.open(EXTRA_HOURS().extensionRegistered, undefined, { duration: 6000 });
        }
      });
  }

  // Minutes since the shift's day started; an end after midnight is over 24 hours
  private instant(minutes: number): string {
    const day = addDays(this.shift().dutyDate, Math.floor(minutes / MINUTES_IN_DAY));
    return lisbonInstant(day, timeLabel(minutes % MINUTES_IN_DAY));
  }
}
