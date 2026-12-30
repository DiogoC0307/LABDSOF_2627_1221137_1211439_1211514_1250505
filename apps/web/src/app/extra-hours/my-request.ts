import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { Observable } from 'rxjs';
import { todayInLisbon } from '../schedule/iso-week';
import { failureText, fieldError } from './extra-hours-text';
import { ExtraHours, ExtraHoursService } from './extra-hours.service';
import { focusAfterRender } from '../shared/focus';
import { Text } from '../shared/language';
import { COMMON } from '../shared/texts';
import { MomentField } from './moment-field';
import { ReasonField } from './reason-field';
import { ExtraHoursDetails } from './request-details';
import { EXTRA_HOURS } from './texts';

/** One of the member's own requests, with what they can still do: add the end, or contest it once (SCRUM-84). */
@Component({
  selector: 'app-my-request',
  imports: [MatButton, ExtraHoursDetails, MomentField, ReasonField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-extra-hours-details [request]="request()" />
    @if (request().status === 'REJECTED_AGAIN') {
      <p class="final m-0 font-semibold">{{ t().finalRejection }}</p>
    }
    @if (action(); as offered) {
      @if (!open()) {
        <div class="answer-pair">
          <button matButton="outlined" type="button" class="start" (click)="start()">{{ offered }}</button>
        </div>
      } @else {
        <form class="mb-0!" novalidate [attr.aria-label]="offered" (submit)="$event.preventDefault(); send()">
          @if (request().status === 'IN_PROGRESS') {
            <app-moment-field #end [legend]="t().ended" [fieldName]="'endsAt-' + request().id" [day]="today" [error]="error()?.()" />
          } @else {
            <app-reason-field
              #comment
              [label]="t().whyContest"
              [fieldName]="'comment-' + request().id"
              [error]="error()?.()"
            />
          }
          <div class="answer-pair">
            <button matButton="filled" type="submit" class="send" [disabled]="sending()">{{ offered }}</button>
            <button matButton="outlined" type="button" (click)="cancel()">{{ common().cancel }}</button>
          </div>
        </form>
      }
    }
  `,
  host: { class: 'flex flex-col gap-3' },
})
export class MyRequest {
  protected readonly t = EXTRA_HOURS;
  protected readonly common = COMMON;
  private readonly extraHours = inject(ExtraHoursService);
  private readonly focus = focusAfterRender();

  readonly request = input.required<ExtraHours>();
  /** The end or the contest was saved: the request as it is now. */
  readonly saved = output<ExtraHours>();

  protected readonly today = todayInLisbon();
  protected readonly open = signal(false);
  protected readonly sending = signal(false);
  protected readonly error = signal<Text | undefined>(undefined);

  protected readonly action = computed(() => {
    const status = this.request().status;
    if (status === 'IN_PROGRESS') {
      return EXTRA_HOURS().addEnd;
    }
    return status === 'REJECTED' ? EXTRA_HOURS().contest : null;
  });

  private readonly end = viewChild<MomentField>('end');
  private readonly comment = viewChild<ReasonField>('comment');

  protected start(): void {
    this.open.set(true);
    this.focus('form input, form textarea');
  }

  protected cancel(): void {
    this.open.set(false);
    this.error.set(undefined);
    this.focus('.start');
  }

  protected send(): void {
    if (this.sending()) {
      return;
    }
    const call = this.call();
    if (typeof call === 'function') {
      this.error.set(call);
      this.focus('[aria-invalid="true"]');
      return;
    }
    this.sending.set(true);
    this.error.set(undefined);
    call.subscribe({
      next: (request) => {
        this.sending.set(false);
        this.open.set(false);
        this.saved.emit(request);
      },
      error: (failure: HttpErrorResponse) => {
        this.sending.set(false);
        this.error.set(failureText(failure));
      },
    });
  }

  // What to send, or what is missing
  private call(): Observable<ExtraHours> | Text {
    const id = this.request().id;
    const end = this.end();
    if (end) {
      const endsAt = end.instant();
      return endsAt ? this.extraHours.addEnd(id, endsAt) : () => fieldError({ field: 'endsAt', code: 'required' });
    }
    const comment = this.comment()?.text().trim();
    return comment ? this.extraHours.contest(id, comment) : () => fieldError({ field: 'comment', code: 'required' });
  }
}
