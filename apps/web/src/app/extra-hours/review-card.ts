import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { Observable } from 'rxjs';
import { failureText, fieldError, weekLine } from './extra-hours-text';
import { ExtraHoursReview, ExtraHoursService } from './extra-hours.service';
import { focusAfterRender } from '../shared/focus';
import { Text } from '../shared/language';
import { COMMON } from '../shared/texts';
import { ReasonField } from './reason-field';
import { ExtraHoursDetails } from './request-details';
import { EXTRA_HOURS } from './texts';

/** What came of a decision, for the list to announce and to load again. */
export type ReviewOutcome = { done: Text } | { refused: Text };

/** One request for the supervisor to approve or reject, with the member's week against the limit (SCRUM-84). */
@Component({
  selector: 'app-review-card',
  imports: [MatButton, MatIcon, ExtraHoursDetails, ReasonField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h3 class="m-0 text-lg" [id]="titleId()">{{ review().memberName }}</h3>
    <app-extra-hours-details [request]="review().request" />
    <ul class="m-0 flex list-none flex-col gap-1 p-0 text-ink-muted" [attr.aria-label]="t().weekHours">
      @for (week of review().weeks; track week.week) {
        <li>{{ weekLine(week) }}</li>
      }
    </ul>
    @if (overLimit()) {
      <p class="over-limit m-0 flex items-start gap-2 rounded-xl bg-(--app-warn-tint) px-3 py-2 text-warn">
        <mat-icon fontSet="material-symbols-outlined" class="shrink-0">warning</mat-icon>
        <span>{{ t().overLimit(review().memberName) }}</span>
      </p>
    }
    @if (rejecting()) {
      <form class="mb-0!" novalidate [attr.aria-label]="t().reject" (submit)="$event.preventDefault(); reject(why.text())">
        <app-reason-field #why [label]="t().reasonForRejecting" [fieldName]="'reason-' + review().request.id" [error]="missing()?.()" />
        @if (contested()) {
          <p class="m-0">{{ t().secondRejection }}</p>
        }
        <div class="answer-pair">
          <button matButton="filled" type="submit" class="send-reject" [disabled]="sending()">{{ t().reject }}</button>
          <button matButton="outlined" type="button" (click)="cancel()">{{ common().cancel }}</button>
        </div>
      </form>
    } @else {
      <div class="answer-pair">
        <button matButton="filled" type="button" class="approve" [attr.aria-describedby]="titleId()" [disabled]="sending()" (click)="approve()">
          {{ t().approve }}
        </button>
        <button matButton="outlined" type="button" class="reject" [attr.aria-describedby]="titleId()" [disabled]="sending()" (click)="startRejecting()">
          {{ t().reject }}
        </button>
      </div>
    }
    @if (failure(); as text) {
      <p class="error m-0!" role="alert">{{ text() }}</p>
    }
  `,
  host: { class: 'flex flex-col gap-3' },
})
export class ReviewCard {
  protected readonly t = EXTRA_HOURS;
  protected readonly common = COMMON;
  private readonly extraHours = inject(ExtraHoursService);
  private readonly focus = focusAfterRender();

  readonly review = input.required<ExtraHoursReview>();
  readonly decided = output<ReviewOutcome>();

  protected readonly titleId = computed(() => `member-${this.review().request.id}`);
  protected readonly overLimit = computed(() => this.review().weeks.some((week) => week.overLimit));
  protected readonly contested = computed(() => this.review().request.status === 'CONTESTED');
  protected readonly weekLine = weekLine;

  protected readonly rejecting = signal(false);
  protected readonly missing = signal<Text | undefined>(undefined);
  protected readonly failure = signal<Text | null>(null);
  protected readonly sending = signal(false);

  protected startRejecting(): void {
    this.rejecting.set(true);
    this.focus('textarea');
  }

  protected cancel(): void {
    this.rejecting.set(false);
    this.missing.set(undefined);
    this.focus('.reject');
  }

  protected approve(): void {
    this.send(this.extraHours.approve(this.review()), 'approvedOf');
  }

  protected reject(text: string): void {
    const reason = text.trim();
    this.missing.set(reason ? undefined : () => fieldError({ field: 'reason', code: 'required' }));
    if (reason) {
      this.send(this.extraHours.reject(this.review(), reason), 'rejectedOf');
    } else {
      this.focus('textarea');
    }
  }

  private send(call: Observable<ExtraHoursReview>, done: 'approvedOf' | 'rejectedOf'): void {
    if (this.sending()) {
      return;
    }
    this.sending.set(true);
    this.failure.set(null);
    call.subscribe({
      next: () => {
        const { memberName } = this.review();
        this.decided.emit({ done: () => EXTRA_HOURS()[done](memberName) });
      },
      error: (failure: HttpErrorResponse) => {
        this.sending.set(false);
        // 409: it is no longer as it is shown here, so the list loads again
        if (failure.status === 409) {
          this.decided.emit({ refused: failureText(failure) });
        } else {
          this.failure.set(failureText(failure));
        }
      },
    });
  }
}
