import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { Text } from './language';
import { COMMON } from './texts';

/**
 * Whether a request never reached the server. The browser then gives no status; in the installed app the service worker
 * answers in its place, with a 504 that has no body (a 504 of the server has one).
 */
export function noNetwork(error: unknown): boolean {
  return error instanceof HttpErrorResponse && (error.status === 0 || (error.status === 504 && !error.error));
}

/** Why something did not work and what to do, to say after what happened: "Could not load your dates. …" (SCRUM-182). */
export function whyNot(error: unknown): string {
  if (noNetwork(error)) {
    return COMMON().noNetwork;
  }
  return error instanceof HttpErrorResponse && error.status >= 500
    ? COMMON().notAnswering
    : COMMON().tryAgain;
}

/**
 * Something that did not load, in its place on the page: what happened, what to do, and "Try again" (SCRUM-182). The
 * button goes away when it is pressed, so the focus goes to the title of what is loading, given here or by the page.
 */
@Component({
  selector: 'app-load-error',
  imports: [MatButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="error m-0!" role="alert">{{ text()() }}</p>
    <button matButton="outlined" type="button" (click)="tryAgain()">{{ common().tryAgainButton }}</button>
  `,
  host: { class: 'flex flex-col items-start gap-2' },
})
export class LoadError {
  protected readonly common = COMMON;
  readonly text = input.required<Text>();
  readonly title = input<{ focus(): void }>();
  readonly retry = output<void>();

  protected tryAgain(): void {
    this.title()?.focus();
    this.retry.emit();
  }
}
