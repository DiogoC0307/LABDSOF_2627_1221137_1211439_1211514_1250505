import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Text } from '../shared/language';
import { LoadError, whyNot } from '../shared/load-error';
import { COMMON } from '../shared/texts';
import { ExtraHoursReviews, ExtraHoursService } from './extra-hours.service';
import { reloadOnNotice } from './reload-on-notice';
import { ExtraHoursDetails } from './request-details';
import { ReviewCard, ReviewOutcome } from './review-card';
import { EXTRA_HOURS } from './texts';

/** The supervisor's side: the requests to decide, and the last ones decided (SCRUM-84). Never their own. */
@Component({
  selector: 'app-extra-hours-reviews',
  imports: [ReviewCard, ExtraHoursDetails, LoadError],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section aria-labelledby="to-decide">
      <h2 id="to-decide" class="m-0 mb-2 text-lg! outline-none" tabindex="-1" #heading>{{ t().toDecide }}</h2>
      <output class="m-0! font-semibold" [class.mb-3!]="done()">{{ done()?.() }}</output>
      @if (refused(); as text) {
        <p class="error" role="alert">{{ text() }}</p>
      }
      @if (error(); as text) {
        <app-load-error class="mb-4" [text]="text" [title]="heading" (retry)="load()" />
      }
      <ul class="to-decide m-0 flex list-none flex-col gap-3 p-0">
        @for (review of reviews()?.toDecide; track review.request.id + review.version) {
          <li class="rounded-2xl border border-line bg-surface p-4" [attr.data-request-id]="review.request.id">
            <app-review-card [review]="review" (decided)="after($event)" />
          </li>
        } @empty {
          @if (reviews()) {
            <li class="text-ink-muted">{{ t().nothingToDecide }}</li>
          } @else if (!error()) {
            <li class="text-ink-muted"><output class="m-0!">{{ common().loading }}</output></li>
          }
        }
      </ul>
    </section>

    @if (reviews()?.decided; as decided) {
      @if (decided.length > 0) {
        <section class="mt-6" aria-labelledby="decided">
          <h2 id="decided" class="m-0 mb-2 text-lg!">{{ t().recentlyDecided }}</h2>
          <ul class="decided m-0 flex list-none flex-col gap-3 p-0">
            @for (review of decided; track review.request.id) {
              <li class="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4" [attr.data-request-id]="review.request.id">
                <h3 class="m-0 text-base">{{ review.memberName }}</h3>
                <app-extra-hours-details [request]="review.request" />
              </li>
            }
          </ul>
        </section>
      }
    }
  `,
})
export class ExtraHoursReviewList {
  protected readonly t = EXTRA_HOURS;
  protected readonly common = COMMON;
  private readonly extraHours = inject(ExtraHoursService);

  protected readonly reviews = signal<ExtraHoursReviews | null>(null);
  protected readonly done = signal<Text | null>(null);
  /** Why the last decision was not taken, and why the list did not load. */
  protected readonly refused = signal<Text | null>(null);
  protected readonly error = signal<Text | null>(null);
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('heading');

  constructor() {
    reloadOnNotice(() => this.load());
  }

  // The card goes away with the button that was pressed, so the focus goes to the title
  protected after(outcome: ReviewOutcome): void {
    this.done.set('done' in outcome ? outcome.done : null);
    this.refused.set('refused' in outcome ? outcome.refused : null);
    this.title().nativeElement.focus();
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.extraHours.reviews().subscribe({
      next: (reviews) => this.reviews.set(reviews),
      error: (error: unknown) => this.error.set(() => `${EXTRA_HOURS().reviewsNotLoaded} ${whyNot(error)}`),
    });
  }
}
