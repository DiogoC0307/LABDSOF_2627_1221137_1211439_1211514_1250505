import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { LoadError } from '../shared/load-error';
import { ExtraHoursReviewList } from './extra-hours-reviews';
import { MyExtraHours } from './my-extra-hours';
import { MyServiceType } from './my-service-type';

/**
 * Extra hours (SCRUM-84): a professional registers and follows theirs, a supervisor decides the others', and a
 * supervisor who is a professional has both. A volunteer has no menu entry for it.
 */
@Component({
  selector: 'app-extra-hours',
  imports: [ExtraHoursReviewList, LoadError, MyExtraHours],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="top">
      <h1 #title class="outline-none" tabindex="-1">Extra hours</h1>
    </header>
    @if (auth.isSupervisor()) {
      <app-extra-hours-reviews class="mb-8 block" />
    }
    @if (serviceType.professional()) {
      <app-my-extra-hours />
    } @else if (serviceType.professional() === null) {
      @if (serviceType.error(); as text) {
        <app-load-error [text]="text" [title]="title" (retry)="serviceType.load()" />
      } @else if (!auth.isSupervisor()) {
        <output class="my-4!">Loading…</output>
      }
    } @else if (!auth.isSupervisor()) {
      <p>Only professionals register extra hours.</p>
    }
  `,
})
export class ExtraHoursPage {
  protected readonly auth = inject(AuthService);
  protected readonly serviceType = inject(MyServiceType);
}
