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
    <h2 mat-dialog-title>Delete this shift?</h2>
    <mat-dialog-content>
      <p>
        {{ data.day }}, {{ data.time }}.
        @if (data.people > 0) {
          The {{ data.people }} {{ data.people === 1 ? 'person' : 'people' }} on it will be taken off.
        }
        Members only see this after you publish.
      </p>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button mat-stroked-button type="button" class="dialog-secondary" [mat-dialog-close]="false">Keep shift</button>
      <button mat-flat-button type="button" class="dialog-destructive" [mat-dialog-close]="true">Delete shift</button>
    </mat-dialog-actions>
  `,
})
export class DeleteShiftDialog {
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
    <h2 mat-dialog-title>Discard {{ data.changes }} changes?</h2>
    <mat-dialog-content>
      <p>{{ data.range }} goes back to what members see now. You can't undo this.</p>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button mat-stroked-button type="button" class="dialog-secondary" [mat-dialog-close]="false">Keep editing</button>
      <button mat-flat-button type="button" class="dialog-destructive" [mat-dialog-close]="true">Discard</button>
    </mat-dialog-actions>
  `,
})
export class DiscardDialog {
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
    <h2 mat-dialog-title>Publish this week's schedule?</h2>
    <mat-dialog-content>
      <p>
        {{ data.range }} · {{ data.changes }} unpublished {{ data.changes === 1 ? 'change' : 'changes' }}. Members will
        see the new shifts and who is on them.
      </p>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button mat-stroked-button type="button" class="dialog-secondary" [mat-dialog-close]="false">Cancel</button>
      <button mat-flat-button type="button" [mat-dialog-close]="true">Publish</button>
    </mat-dialog-actions>
  `,
})
export class PublishDialog {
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
    <h2 mat-dialog-title>{{ title }}</h2>
    <mat-dialog-content id="conflicts-text">
      @if (anyChanged) {
        <p>Nothing was published, and your changes are still here. Check who is on each shift now, then publish again.</p>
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
                Show shift
              </button>
            }
          </li>
        }
      </ul>
    </mat-dialog-content>
    <mat-dialog-actions>
      <button mat-flat-button type="button" [mat-dialog-close]="null">
        {{ onlyChanged ? 'Back to the schedule' : 'Go back and fix' }}
      </button>
    </mat-dialog-actions>
  `,
})
export class ConflictsDialog {
  protected readonly data = inject<ConflictsData>(MAT_DIALOG_DATA);
  protected readonly anyChanged = this.data.lines.some((line) => line.changed);
  protected readonly onlyChanged = this.data.lines.every((line) => line.changed);
  protected readonly title = this.onlyChanged
    ? 'The week changed while you were editing'
    : 'The schedule has conflicts';
}
