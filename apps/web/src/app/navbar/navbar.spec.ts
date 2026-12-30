import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '../auth/auth.service';
import { MyServiceType } from '../extra-hours/my-service-type';
import { SESSION_KEY, flushWeekRequests, http, serviceType, signInAs, testProviders } from '../testing/test-support';
import { Navbar } from './navbar';

/**
 * The navbar (SCRUM-167): pages by role with an icon and a label, the current page, and the user's account with Sign
 * out and Install (SCRUM-183), in the phone layout (top bar and bottom tab bar) and the layout from 768px. jsdom applies no media
 * queries, so both layouts are in the page here; which one shows is checked through their classes.
 */
describe('Navbar', () => {
  let fixture: ComponentFixture<Navbar>;

  async function render(role: string, url = '/', professional = false) {
    localStorage.clear();
    signInAs(role);

    await TestBed.configureTestingModule({
      imports: [Navbar],
      providers: [...testProviders, serviceType(professional)],
    }).compileComponents();
    
    fixture = TestBed.createComponent(Navbar);
    await navigate(url);
  }

  /** RouterLinkActive sets isActive in a microtask after the navigation, so the page renders twice. */
  async function navigate(url: string) {
    await TestBed.inject(Router).navigateByUrl(url);
    fixture.detectChanges();

    await fixture.whenStable();
    fixture.detectChanges();
  }

  function page(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  /** The phone tab bar and the bar from 768px */
  function navs(): { tabBar: HTMLElement; desktop: HTMLElement } {
    const [tabBar, desktop] = Array.from(
      page().querySelectorAll<HTMLElement>('nav[aria-label="Main"]'),
    );
    
    return { tabBar, desktop };
  }

  /** A link's visible text, without its icon's name. */
  function label(link: Element): string {
    const icon = link.querySelector('mat-icon')?.textContent ?? '';
    return link.textContent!.replace(icon, '').trim();
  }

  function labels(nav: HTMLElement, selector = 'a'): string[] {
    return Array.from(nav.querySelectorAll(selector), label);
  }

  afterEach(() => localStorage.clear());

  it('shows the phone bars below 768px and the single bar from 768px', async () => {
    await render('MEMBER');
    const [phoneTop, desktop] = Array.from(page().querySelectorAll('header'));
    expect(phoneTop.classList).toContain('md:hidden');
    expect(navs().tabBar.classList).toContain('md:hidden');
    expect(navs().tabBar.classList).toContain('fixed');
    expect(desktop.classList).toContain('hidden');
    expect(desktop.classList).toContain('md:block');
    expect(desktop.contains(navs().desktop)).toBe(true);
  });

  it("a member sees Schedule and When I can't, not Members, in both layouts", async () => {
    await render('MEMBER');
    expect(labels(navs().tabBar)).toEqual(['Schedule', "When I can't"]);
    expect(labels(navs().desktop)).toEqual(['Schedule', "When I can't"]);
  });

  it('"SUPERVISOR" also sees Members, in both layouts', async () => {
    await render('SUPERVISOR');
    expect(labels(navs().tabBar)).toEqual(['Schedule', "When I can't", 'Extra hours', 'Members']);
    expect(labels(navs().desktop)).toEqual(['Schedule', "When I can't", 'Extra hours', 'Members']);
  });

  it('"ADMIN" also sees Members and Settings (SCRUM-74), in both layouts', async () => {
    await render('ADMIN');
    expect(labels(navs().tabBar)).toEqual(['Schedule', "When I can't", 'Members', 'Settings']);
    expect(labels(navs().desktop)).toEqual(['Schedule', "When I can't", 'Members', 'Settings']);
  });

  it('TC-SCRUM-182-09 Extra hours stays in the menu when Escala could not check if they are a professional', async () => {
    TestBed.overrideProvider(MyServiceType, {
      useValue: { professional: signal(null), error: signal('Could not check.') },
    });
    await render('MEMBER');
    expect(labels(navs().tabBar)).toEqual(['Schedule', "When I can't", 'Extra hours']);
    expect(labels(navs().desktop)).toEqual(['Schedule', "When I can't", 'Extra hours']);
  });

  it('TC-SCRUM-84-06 Extra hours is for supervisors and professionals: a volunteer has no entry', async () => {
    await render('MEMBER', '/', true);
    expect(labels(navs().tabBar)).toEqual(['Schedule', "When I can't", 'Extra hours']);
    expect(labels(navs().desktop)).toEqual(['Schedule', "When I can't", 'Extra hours']);
  });

  describe('until their own record is read, no entry goes to where another one was (SCRUM-221)', () => {
    /** The app is opened, with what this device keeps. */
    async function open() {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [Navbar],
        providers: [...testProviders, MyServiceType],
      }).compileComponents();
      fixture = TestBed.createComponent(Navbar);
      await navigate('/');
    }

    const record = () => http().expectOne((request) => /^\/api\/v1\/members\/[^/]+$/.test(request.url));

    function recordSays(type: 'PROFESSIONAL' | 'VOLUNTEER') {
      record().flush({ serviceType: type });
      fixture.detectChanges();
    }

    /** The places of the bar, the same in both layouts; '' is a place with nothing to see or to press. */
    function places(): string[] {
      const [phone, desktop] = [navs().tabBar, navs().desktop].map((nav) =>
        Array.from(nav.querySelectorAll('a'), (link) => (link.classList.contains('invisible') ? '' : label(link))),
      );
      expect(desktop).toEqual(phone);
      return phone;
    }

    const TWO = ['Schedule', "When I can't"];
    const THREE = [...TWO, 'Extra hours'];
    const NOT_KNOWN = [...TWO, ''];

    beforeEach(() => {
      localStorage.clear();
      signInAs('MEMBER');
    });

    it.each([
      ['PROFESSIONAL', THREE],
      ['VOLUNTEER', TWO],
    ] as const)('TC-SCRUM-221-24 opened again, the bar of a %s is right from the first moment, also with no network', async (type, bar) => {
      await open();
      recordSays(type);
      expect(places()).toEqual(bar);

      await open();
      expect(places()).toEqual(bar);
      record().error(new ProgressEvent('error'));
      fixture.detectChanges();
      expect(places()).toEqual(bar);
    });

    it('TC-SCRUM-221-25 signing out takes it from the device, and it does not come back with a late answer', async () => {
      await open();
      recordSays('PROFESSIONAL');
      expect(JSON.parse(localStorage.getItem(SESSION_KEY)!)).toMatchObject({ professional: true });
      await open();
      const late = record();
      const auth = TestBed.inject(AuthService);
      auth.signOut();
      late.flush({ serviceType: 'PROFESSIONAL' });
      expect(Object.keys(localStorage)).toEqual([]);

      // The next one on this device, who is not known yet
      auth.signIn('next').subscribe();
      http()
        .expectOne('/api/v1/auth/mock-sign-in')
        .flush({ token: 'mock.next', memberId: 'next', role: 'MEMBER', fullName: 'Synthetic Next' });
      fixture.detectChanges();
      expect(places()).toEqual(NOT_KNOWN);
    });

    it('TC-SCRUM-221-25 an answer for who was here before is not kept for who is signed in now on another tab', async () => {
      await open();
      const next = JSON.stringify({ token: 'mock.next', memberId: 'next', role: 'MEMBER', fullName: 'Synthetic Next' });
      localStorage.setItem(SESSION_KEY, next);
      recordSays('PROFESSIONAL');
      expect(localStorage.getItem(SESSION_KEY)).toBe(next);
    });

    it.each([
      ['PROFESSIONAL', 'VOLUNTEER', THREE, TWO],
      ['VOLUNTEER', 'PROFESSIONAL', TWO, THREE],
    ] as const)('TC-SCRUM-221-26 what the server says replaces what was kept: %s, then %s', async (before, now, barBefore, barNow) => {
      await open();
      recordSays(before);
      await open();
      expect(places()).toEqual(barBefore);
      recordSays(now);
      expect(places()).toEqual(barNow);
      await open();
      expect(places()).toEqual(barNow);
    });

    it.each([
      ['a professional', () => recordSays('PROFESSIONAL'), THREE],
      ['a volunteer', () => recordSays('VOLUNTEER'), TWO],
      [
        'nobody could say',
        () => {
          record().error(new ProgressEvent('error'));
          fixture.detectChanges();
        },
        THREE,
      ],
    ] as const)('TC-SCRUM-221-27 the first time, the place of "Extra hours" is there with nothing in it: %s', async (_, answer, bar) => {
      await open();
      expect(places()).toEqual(NOT_KNOWN);
      expect(navs().tabBar.style.getPropertyValue('--tabs')).toBe('3');
      answer();
      expect(places()).toEqual(bar);
    });

    it('TC-SCRUM-221-27 a supervisor always has "Extra hours", and an admin waits as a member does', async () => {
      signInAs('SUPERVISOR');
      await open();
      expect(places()).toEqual([...THREE, 'Members']);
      signInAs('ADMIN');
      await open();
      expect(places()).toEqual([...NOT_KNOWN, 'Members', 'Settings']);
    });
  });

  it('every page has its icon next to a visible label', async () => {
    await render('ADMIN', '/', true);
    for (const nav of [navs().tabBar, navs().desktop]) {
      const icons = Array.from(nav.querySelectorAll('a mat-icon'), (icon) =>
        icon.textContent!.trim(),
      );
      expect(icons).toEqual(['calendar_month', 'event_busy', 'schedule', 'group', 'settings']);
      nav.querySelectorAll('mat-icon').forEach((icon) => {
        expect(icon.classList).toContain('material-symbols-outlined');
        expect(icon.getAttribute('aria-hidden')).toBe('true');
      });
    }
  });

  it('TC-SCRUM-184-11a from 768px each entry has its icon over its name, and beside it from 1280px, closer when they are five', async () => {
    await render('ADMIN', '/', true);
    const { desktop } = navs();
    const entries = Array.from(desktop.querySelectorAll('a'));
    expect(entries).toHaveLength(5);
    entries.forEach((entry) => {
      expect(entry.classList).toContain('flex-col');
      expect(entry.classList).toContain('xl:flex-row');
    });
    expect(desktop.classList).not.toContain('xl:gap-5');

    TestBed.resetTestingModule();
    await render('SUPERVISOR');
    expect(navs().desktop.classList).toContain('xl:gap-5');
  });

  it('marks only the current page, also under it, and Schedule only on its own route', async () => {
    await render('ADMIN', '/members/new');
    expect(labels(navs().tabBar, 'a[aria-current="page"]')).toEqual(['Members']);
    expect(labels(navs().desktop, 'a[aria-current="page"]')).toEqual(['Members']);

    await navigate('/');
    expect(labels(navs().tabBar, 'a[aria-current="page"]')).toEqual(['Schedule']);
    expect(labels(navs().desktop, 'a[aria-current="page"]')).toEqual(['Schedule']);
    expect(page().querySelectorAll('a[aria-current]')).toHaveLength(2);
  });

  it('TC-SCRUM-182-28 Schedule stays marked when the member goes to "Weekly Schedule" and back to "My Shifts"', async () => {
    await render('MEMBER');
    const schedule = await RouterTestingHarness.create('/');
    flushWeekRequests();
    schedule.detectChanges();

    for (const view of ['Weekly Schedule', 'My Shifts']) {
      const options = Array.from(schedule.routeNativeElement!.querySelectorAll<HTMLButtonElement>('button[aria-pressed]'));
      options.find((option) => option.textContent!.trim() === view)!.click();
      await schedule.fixture.whenStable();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(labels(navs().tabBar, 'a[aria-current="page"]'), view).toEqual(['Schedule']);
      expect(labels(navs().desktop, 'a[aria-current="page"]'), view).toEqual(['Schedule']);
    }
    expect(TestBed.inject(Router).url).toBe('/');
  });

  it("TC-SCRUM-183-02a: the account is at the right end of both bars, with the user's name and role", async () => {
    await render('ADMIN');
    const ends = page().querySelectorAll('header > div > div:last-child');
    expect(ends).toHaveLength(2);
    ends.forEach((end) => {
      expect(Array.from(end.children, (each) => each.localName)).toEqual(['app-notification-bell', 'app-account-menu']);
      const button = end.querySelector('.account-button')!;
      expect(button.getAttribute('aria-label')).toBe('Your account: Synthetic Admin, Admin');
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(button.querySelector('app-person-circle')?.getAttribute('data-initials')).toBe('SA');
      // The name shows only from 1024px, where the bar has room for it
      expect(button.querySelector('.session')?.textContent).toBe('Synthetic Admin');
      expect(button.querySelector('.session')?.classList).toContain('hidden');
      expect(button.querySelector('.session')?.classList).toContain('lg:block');
    });
    expect(page().textContent).not.toContain('Sign out');
  });

  /** Opens the account menu of the phone bar or of the one from 768px; it shows in the overlay container. */
  function openAccount(bar: 'phone' | 'desktop'): HTMLElement {
    page().querySelectorAll<HTMLButtonElement>('.account-button')[bar === 'phone' ? 0 : 1].click();
    fixture.detectChanges();
    return document.querySelector<HTMLElement>('[role="dialog"][aria-label="Your account"]')!;
  }

  it.each(['phone', 'desktop'] as const)('TC-SCRUM-183-02b: Sign out is in the account menu (%s)', async (bar) => {
    await render('SUPERVISOR');
    let signedOut = 0;
    fixture.componentInstance.signOut.subscribe(() => signedOut++);
    const menu = openAccount(bar);
    expect(menu.querySelector('.account-name')?.textContent?.trim()).toBe('Synthetic Supervisor');
    expect(menu.querySelector('.account-role')?.textContent).toBe('Supervisor');
    expect(Array.from(menu.querySelectorAll('button'), label)).toEqual(['Sign out']);

    menu.querySelector<HTMLButtonElement>('.sign-out')!.click();
    fixture.detectChanges();
    expect(signedOut).toBe(1);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it.each(['phone', 'desktop'] as const)(
    'TC-SCRUM-183-02c: the account menu offers Install only when the browser allows it (%s)',
    async (bar) => {
      await render('MEMBER');
      let installs = 0;
      fixture.componentInstance.install.subscribe(() => installs++);
      fixture.componentRef.setInput('canInstall', true);
      fixture.detectChanges();

      const menu = openAccount(bar);
      expect(Array.from(menu.querySelectorAll('button'), label)).toEqual(['Install Escala', 'Sign out']);
      menu.querySelector<HTMLButtonElement>('.install')!.click();
      expect(installs).toBe(1);
    },
  );

  it('TC-SCRUM-183-02d: Escape closes the account menu', async () => {
    await render('MEMBER');
    openAccount('phone');
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
    fixture.detectChanges();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(page().querySelector('.account-button')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('TC-SCRUM-183-02e: opened again right after Escape, before the page is drawn, the account menu shows', async () => {
    await render('MEMBER');
    openAccount('phone');
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
    expect(openAccount('phone')).not.toBeNull();
    expect(page().querySelector('.account-button')?.getAttribute('aria-expanded')).toBe('true');
  });
});
