import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { scheduleDialogConfig } from '../schedule/schedule-dialogs';
import { Text } from '../shared/language';
import { LoadError, whyNot } from '../shared/load-error';
import { COMMON } from '../shared/texts';
import { reloadOnNotice } from './reload-on-notice';
import { ExtraHours, ExtraHoursService } from './extra-hours.service';
import { MyRequest } from './my-request';
import { RegisterExtraHoursDialog } from './register-dialog';
import { EXTRA_HOURS, STATUS_LABELS } from './texts';

/** The professional's own extra hours: register a call-out, and follow each request (SCRUM-84). */
@Component({
  selector: 'app-my-extra-hours',
  imports: [LoadError, MatButton, MyRequest],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section aria-labelledby="my-extra-hours">
      <div class="mb-2 flex flex-wrap items-center justify-between gap-3">
        <h2 id="my-extra-hours" class="m-0 text-lg! outline-none" tabindex="-1" #heading>{{ t().mine }}</h2>
        <button matButton="filled" type="button" class="register-call-out" (click)="register()">{{ t().registerCallOut }}</button>
      </div>
      <p class="lead">{{ t().howToExtend }}</p>
      <output class="m-0! font-semibold" [class.mb-3!]="done()">{{ done()?.() }}</output>
      @if (error(); as text) {
        <app-load-error class="mb-4" [text]="text" [title]="heading" (retry)="load()" />
      }
      <ul class="m-0 flex list-none flex-col gap-3 p-0">
        @for (request of requests(); track request.id) {
          <li class="rounded-2xl border border-line bg-surface p-4" [attr.data-request-id]="request.id">
            <app-my-request [request]="request" (saved)="show($event)" />
          </li>
        } @empty {
          @if (requests()) {
            <li class="text-ink-muted">{{ t().noneYet }}</li>
          } @else if (!error()) {
            <li class="text-ink-muted"><output class="m-0!">{{ common().loading }}</output></li>
          }
        }
      </ul>
    </section>
  `,
})
export class MyExtraHours {
  protected readonly t = EXTRA_HOURS;
  protected readonly common = COMMON;
  private readonly extraHours = inject(ExtraHoursService);
  private readonly dialog = inject(MatDialog);

  protected readonly requests = signal<ExtraHours[] | null>(null);
  protected readonly error = signal<Text | null>(null);
  protected readonly done = signal<Text | null>(null);
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('heading');

  constructor() {
    reloadOnNotice(() => this.load());
  }

  protected register(): void {
    this.dialog
      .open<RegisterExtraHoursDialog, unknown, ExtraHours>(RegisterExtraHoursDialog, scheduleDialogConfig(null, 'dialog'))
      .afterClosed()
      .subscribe((saved) => {
        if (saved) {
          this.done.set(() => EXTRA_HOURS().registered(STATUS_LABELS()[saved.status].toLowerCase()));
          this.load();
        }
      });
  }

  // The button that sent it is gone, so the focus goes to the title
  protected show(saved: ExtraHours): void {
    this.requests.update((all) => all?.map((each) => (each.id === saved.id ? saved : each)) ?? null);
    this.done.set(() => EXTRA_HOURS().sent(STATUS_LABELS()[saved.status].toLowerCase()));
    this.title().nativeElement.focus();
  }

  protected load(): void {
    this.error.set(null);
    this.extraHours.mine().subscribe({
      next: (requests) => this.requests.set(requests),
      error: (error: unknown) => this.error.set(() => `${EXTRA_HOURS().mineNotLoaded} ${whyNot(error)}`),
    });
  }
}
