import { effect, inject, Injectable, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { AuthService } from './auth/auth.service';

/**
 * The title of the tab: the page, then the app (WCAG 2.4.2, SCRUM-189). Each route has its own (app.routes.ts). The
 * sign-in screen is not a route: it is there whenever there is no session, whatever the address.
 */
@Injectable({ providedIn: 'root' })
export class PageTitle extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly auth = inject(AuthService);
  private readonly page = signal<string | undefined>(undefined);

  constructor() {
    super();
    effect(() => {
      const page = this.auth.session() ? this.page() : 'Sign in';
      this.title.setTitle(page ? `${page} – Escala` : 'Escala');
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.page.set(this.buildTitle(snapshot));
  }
}
