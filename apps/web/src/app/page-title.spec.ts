import { Title } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';
import { Router, TitleStrategy } from '@angular/router';
import { routes } from './app.routes';
import { AuthService } from './auth/auth.service';
import { PageTitle } from './page-title';
import { PAGES, PageKey } from './shared/texts';
import { signInAs, testProviders } from './testing/test-support';

describe('PageTitle', () => {
  beforeEach(() => {
    localStorage.clear();
    signInAs('ADMIN');
    TestBed.configureTestingModule({
      providers: [...testProviders, { provide: TitleStrategy, useExisting: PageTitle }],
    });
  });

  afterEach(() => localStorage.clear());

  const title = () => {
    TestBed.tick();
    return TestBed.inject(Title).getTitle();
  };

  it('TC-SCRUM-189-01 every page has a title of its own in the tab, with the name of the app', async () => {
    const pages = routes.filter((route) => route.path !== '**');
    const titles = pages.map((route) => PAGES()[route.title as PageKey]);
    expect(titles.every(Boolean)).toBe(true);
    expect(new Set(titles).size).toBe(pages.length);

    for (const { path, title: name } of pages) {
      await TestBed.inject(Router).navigateByUrl(`/${path!.replace(':id', 'm1')}`);
      expect(title(), path).toBe(`${PAGES()[name as PageKey]} – Escala`);
    }
  });

  it('TC-SCRUM-189-02 without a session the title is of the sign-in screen, whatever the address', async () => {
    await TestBed.inject(Router).navigateByUrl('/members');
    expect(title()).toBe('Members – Escala');
    TestBed.inject(AuthService).signOut();
    expect(title()).toBe('Sign in – Escala');
  });
});
