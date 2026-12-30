import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  RouteConfigLoadStart,
  Router,
  RouterOutlet,
} from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from './auth/auth.service';
import { Navbar } from './navbar/navbar';
import { keepFocus } from './shared/focus';
import { COMMON, SHELL } from './shared/texts';
import { SignIn } from './sign-in/sign-in';
import { AppUpdate } from './update/app-update';

/** From when the files of a page start to come until the page is there, or the user went somewhere else (SCRUM-190). */
const PAGE_EVENTS = [RouteConfigLoadStart, NavigationEnd, NavigationCancel, NavigationError, NavigationSkipped];

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

/**
 * The shell: the sign-in screen without a session; with one, the navbar at the top and the router outlet (SCRUM-63,
 * SCRUM-77). The navbar's links and the route guards are convenience only: the API checks the role of every request.
 * When a new version is deployed, it offers to reload, signed in or not (SCRUM-166).
 */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, MatButton, Navbar, SignIn],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class App implements OnInit, OnDestroy {
  protected readonly t = SHELL;
  protected readonly common = COMMON;
  protected readonly auth = inject(AuthService);
  protected readonly update = inject(AppUpdate);
  private readonly router = inject(Router);
  private readonly keepFocus = keepFocus();
  /** The route of the page that is coming, or nothing. */
  protected readonly pageLoading = toSignal(
    this.router.events.pipe(
      filter((event) => PAGE_EVENTS.some((type) => event instanceof type)),
      map((event) => (event instanceof RouteConfigLoadStart ? event.route : undefined)),
    ),
  );
  private deferredInstall: BeforeInstallPromptEvent | null = null;
  private readonly onBeforeInstall = (event: Event) => this.captureInstallPrompt(event);

  protected readonly canInstall = signal(false);

  ngOnInit(): void {
    window.addEventListener('beforeinstallprompt', this.onBeforeInstall);
    this.update.start();
  }

  ngOnDestroy(): void {
    window.removeEventListener('beforeinstallprompt', this.onBeforeInstall);
  }

  protected onSignedIn(): void {
    void this.router.navigateByUrl('/').then(() => this.keepFocus('main h1'));
  }

  protected signOut(): void {
    this.auth.signOut();
    void this.router.navigateByUrl('/').then(() => this.keepFocus('.sign-in h2')); // "Who are you?"
  }

  protected async install(): Promise<void> {
    if (!this.deferredInstall) {
      return;
    }
    await this.deferredInstall.prompt();
    this.deferredInstall = null;
    this.canInstall.set(false);
  }

  private captureInstallPrompt(event: Event): void {
    event.preventDefault();
    this.deferredInstall = event as BeforeInstallPromptEvent;
    this.canInstall.set(true);
  }
}
