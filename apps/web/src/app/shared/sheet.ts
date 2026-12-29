import { CdkTrapFocus } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * What opens over the page on a phone, from the bottom of the screen, and stands beside it on a computer (SCRUM-184).
 *
 * Over the page the focus stays inside, and a tap outside or Escape closes it. Whoever opened it gives the focus back.
 */
@Component({
  selector: 'app-sheet',
  imports: [CdkTrapFocus],
  template: `
    @if (over()) {
      <div class="backdrop" aria-hidden="true" (click)="closed.emit()" (keydown.escape)="closed.emit()"></div>
    }
    <div
      class="sheet"
      [class.sheet--over]="over()"
      [attr.role]="over() ? 'dialog' : null"
      [attr.aria-modal]="over() ? 'true' : null"
      [attr.aria-label]="over() ? label() : null"
      [cdkTrapFocus]="over()"
      (keydown.escape)="$event.defaultPrevented || closed.emit()"
    >
      <ng-content />
    </div>
  `,
  styleUrl: './sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sheet {
  readonly over = input.required<boolean>(); // Over the page (a phone), or beside it
  readonly label = input.required<string>();
  readonly closed = output<void>();
}
