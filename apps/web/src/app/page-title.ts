import { effect, inject, Injectable, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { AuthService } from './auth/auth.service';
import { PAGES, PageKey } from './shared/texts';

/**
 * The title of the tab: the page, then the app (WCAG 2.4.2, SCRUM-189), in the language of the app (SCRUM-199). Each
 * route has its own (app.routes.ts). The
 * sign-in screen is not a route: it is there whenever there is no session, whatever the address.
 */
@Injectable({ providedIn: 'root' })
export class PageTitle extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly auth = inject(AuthService);
  private readonly page = signal<PageKey | undefined>(undefined);

  constructor() {
    super();
    effect(() => {
      const key = this.auth.session() ? this.page() : 'signIn';
      const page = key && PAGES()[key];
      // The Schedule in Portuguese has the name of the app
      this.title.setTitle(page && page !== 'Escala' ? `${page} – Escala` : 'Escala');
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.page.set(this.buildTitle(snapshot) as PageKey | undefined);
  }
}
