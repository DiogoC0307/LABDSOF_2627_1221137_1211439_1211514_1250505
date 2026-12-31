import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogConfig,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';
import { COMMON } from '../shared/texts';
import { DIALOGS } from './texts';

// Schedule page dialogs
export function scheduleDialogConfig<D>(data: D, role: 'dialog' | 'alertdialog'): MatDialogConfig<D> {
  return {
    data,
    role,
    maxWidth: '480px',
    width: 'calc(100vw - 2rem)',
    autoFocus: 'first-tabbable',
    restoreFocus: true,
    panelClass: ['schedule-theme', 'schedule-dialog'],
  };
}

export interface DeleteShiftData {
  day: string;
  time: string;
  people: number;
}

/** Delete shift confirmation dialog */
@Component({
  selector: 'app-delete-shift-dialog',
  imports: [MatButton, MatDialogTitle, MatDialogContent, MatDialogActions, MatDialogClose],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ t().deleteTitle }}</h2>
    <mat-dialog-content>
      <p>
        {{ data.day }}, {{ data.time }}.
        @if (data.people > 0) {
          {{ t().takenOff(data.people) }}
        }
        {{ t().afterPublish }}
      </p>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button mat-stroked-button type="button" class="dialog-secondary" [mat-dialog-close]="false">{{ t().keepShift }}</button>
      <button mat-flat-button type="button" class="dialog-destructive" [mat-dialog-close]="true">{{ t().deleteShift }}</button>
    </mat-dialog-actions>
  `,
})
export class DeleteShiftDialog {
  protected readonly t = DIALOGS;
  protected readonly data = inject<DeleteShiftData>(MAT_DIALOG_DATA);
}

export interface DiscardData {
  range: string;
  changes: number;
}

/** Asks before the changes of a week are lost, when there is more than one (SCRUM-221) */
@Component({
  selector: 'app-discard-dialog',
  imports: [MatButton, MatDialogTitle, MatDialogContent, MatDialogActions, MatDialogClose],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ t().discardTitle(data.changes) }}</h2>
    <mat-dialog-content>
      <p>{{ t().discardText(data.range) }}</p>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button mat-stroked-button type="button" class="dialog-secondary" [mat-dialog-close]="false">{{ t().keepEditing }}</button>
      <button mat-flat-button type="button" class="dialog-destructive" [mat-dialog-close]="true">{{ t().discard }}</button>
    </mat-dialog-actions>
  `,
})
export class DiscardDialog {
  protected readonly t = DIALOGS;
  protected readonly data = inject<DiscardData>(MAT_DIALOG_DATA);
}

export interface PublishData {
  range: string;
  changes: number;
}

/** Publish schedule confirmation dialog */
@Component({
  selector: 'app-publish-dialog',
  imports: [MatButton, MatDialogTitle, MatDialogContent, MatDialogActions, MatDialogClose],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ t().publishTitle }}</h2>
    <mat-dialog-content>
      <p>{{ t().publishText(data.range, data.changes) }}</p>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button mat-stroked-button type="button" class="dialog-secondary" [mat-dialog-close]="false">{{ common().cancel }}</button>
      <button mat-flat-button type="button" [mat-dialog-close]="true">{{ t().publish }}</button>
    </mat-dialog-actions>
  `,
})
export class PublishDialog {
  protected readonly t = DIALOGS;
  protected readonly common = COMMON;
  protected readonly data = inject<PublishData>(MAT_DIALOG_DATA);
}

// One conflict as the dialog lists it: which shift, what is wrong, and the draft shift to show
export interface ConflictLine {
  shiftKey: string | null; // null for a shift the supervisor deleted: there is nothing to show
  shift: string; // "Wednesday 2 December, 08:00 – 20:00"
  problem: string; // "Ana Silva (Crew chief) is on another shift at the same time."
  changed?: boolean; // Someone accepted a cover or a swap on it while the supervisor was editing (SCRUM-202)
}

export interface ConflictsData {
  lines: ConflictLine[];
}

/** As the other dialogs, and a screen reader says the whole text when it opens, not only the title (RNF10) */
export function conflictsDialogConfig(data: ConflictsData): MatDialogConfig<ConflictsData> {
  return { ...scheduleDialogConfig(data, 'alertdialog'), ariaDescribedBy: 'conflicts-text' };
}

/**
 * Weekly schedule publication conflicts dialog.
 * 
 * List all conflicts that prevent the schedule from being published, with a button to show each conflicting shift.
 *
 * A shift that changed while the supervisor was editing is one of them: once they have read who is on it now, they can
 * publish again.
 */
@Component({
  selector: 'app-conflicts-dialog',
  imports: [MatButton, MatDialogTitle, MatDialogContent, MatDialogActions, MatDialogClose],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ onlyChanged ? t().weekChanged : t().conflicts }}</h2>
    <mat-dialog-content id="conflicts-text">
      @if (anyChanged) {
        <p>{{ t().nothingPublished }}</p>
      }
      <ul class="conflict-list">
        @for (line of data.lines; track $index) {
          <li class="conflict">
            <span class="conflict-text">
              <strong>{{ line.shift }}</strong>
              <span>{{ line.problem }}</span>
            </span>
            @if (line.shiftKey) {
              <button mat-stroked-button type="button" class="dialog-secondary" [mat-dialog-close]="line.shiftKey">
                {{ t().showShift }}
              </button>
            }
          </li>
        }
      </ul>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button mat-flat-button type="button" [mat-dialog-close]="null">
        {{ onlyChanged ? t().back : t().backAndFix }}
      </button>
    </mat-dialog-actions>
  `,
})
export class ConflictsDialog {
  protected readonly t = DIALOGS;
  protected readonly data = inject<ConflictsData>(MAT_DIALOG_DATA);
  protected readonly anyChanged = this.data.lines.some((line) => line.changed);
  protected readonly onlyChanged = this.data.lines.every((line) => line.changed);
}
