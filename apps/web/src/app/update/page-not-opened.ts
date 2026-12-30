import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { COMMON, SHELL } from '../shared/texts';
import { RELOAD_PAGE } from './app-update';

/** Whether the server answers. HEAD, because the service worker answers a GET from what it keeps. */
async function serverAnswers(): Promise<boolean> {
  try {
    return (await fetch('/index.html', { method: 'HEAD', cache: 'no-store' })).ok;
  } catch {
    return false;
  }
}

/**
 * In the place of a page whose files did not come when it was opened (SCRUM-190), with what to do about it. Before the
 * service worker has kept the app, that is no network, or a new version that took the old files off the server.
 *
 * The page is only loaded again when the server answers: without network, the browser would show its own error.
 */
@Component({
  selector: 'app-page-not-opened',
  imports: [MatButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ t().pageNotOpened }}</h1>
    <p role="alert">{{ text() }}</p>
    <button matButton="filled" type="button" (click)="tryAgain()">{{ answers() ? t().reload : common().tryAgainButton }}</button>
  `,
})
export class PageNotOpened implements OnInit {
  protected readonly t = SHELL;
  protected readonly common = COMMON;

  // Not AppUpdate.reload(): it waits for the service worker, and before that one has kept the app there is none
  private readonly reloadPage = inject(RELOAD_PAGE);

  /** Null while the server is being asked. */
  protected readonly answers = signal<boolean | null>(null);
  protected readonly text = computed(() => {
    switch (this.answers()) {
      case null:
        return SHELL().checkingNetwork;
      case true:
        return SHELL().reloadToOpen;
      case false:
        return COMMON().noNetwork;
    }
  });

  ngOnInit(): void {
    void this.ask();
  }

  protected async tryAgain(): Promise<void> {
    await this.ask();
    if (this.answers()) {
      this.reloadPage();
    }
  }

  private async ask(): Promise<void> {
    this.answers.set(null);
    this.answers.set(await serverAnswers());
  }
}
