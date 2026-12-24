import { TestBed } from '@angular/core/testing';
import { http, signInAs, testProviders } from '../testing/test-support';
import { AuthService } from '../auth/auth.service';
import { CoverBalance } from './cover-balance';

const MEMBER_ID = '00000000-0000-4000-8000-000000000001';
const URL = `/api/v1/members/${MEMBER_ID}/cover-balance`;

/** The member's private cover balance below My Shifts (SCRUM-82). */
describe('Cover balance', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [CoverBalance], providers: testProviders }).compileComponents();
  });

  afterEach(() => {
    http().verify();
    localStorage.clear();
  });

  function render(balance: object) {
    signInAs('MEMBER');
    const fixture = TestBed.createComponent(CoverBalance);
    fixture.detectChanges();
    const read = http().expectOne(URL);
    expect(read.request.method).toBe('GET');
    read.flush({ given: 0, received: 0, hidden: false, since: '2025-12-24T15:00:00Z', ...balance });
    fixture.detectChanges();
    return { fixture, page: fixture.nativeElement as HTMLElement };
  }

  function button(page: HTMLElement, label: string): HTMLButtonElement | undefined {
    return [...page.querySelectorAll<HTMLButtonElement>('button')].find((each) => each.textContent?.trim() === label);
  }

  it('TC-SCRUM-82-01 shows the covers given and received in the last 12 months, and no one else', () => {
    const { page } = render({ given: 3, received: 1 });

    const card = page.querySelector('section.cover-balance')!;
    expect(card.querySelector('h2')?.textContent?.trim()).toBe('My covers, last 12 months');
    expect(card.getAttribute('aria-labelledby')).toBe(card.querySelector('h2')?.id);
    expect(page.querySelector('.cover-balance-counts')?.textContent?.trim()).toBe('Covers given: 3 · received: 1');
    // No comparison, average or ranking
    expect(page.textContent).not.toMatch(/average|rank|others/i);
  });

  it('TC-SCRUM-82-04 a member with no covers sees 0 and 0', () => {
    const { page } = render({});
    expect(page.querySelector('.cover-balance-counts')?.textContent?.trim()).toBe('Covers given: 0 · received: 0');
  });

  it('TC-SCRUM-82-03 Hide keeps a single line with Show, kept on the server, and the keyboard focus moves to Show', async () => {
    const { fixture, page } = render({ given: 2, received: 0 });

    button(page, 'Hide')!.click();
    fixture.detectChanges();
    const hide = http().expectOne((req) => req.method === 'PUT' && req.url === URL);
    expect(hide.request.body).toEqual({ hidden: true });
    hide.flush({ given: 2, received: 0, hidden: true, since: '2025-12-24T15:00:00Z' });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(page.querySelector('section.cover-balance')).toBeNull();
    expect(page.querySelector('.cover-balance-hidden')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Cover balance hidden · Show',
    );
    expect(document.activeElement).toBe(button(page, 'Show'));

    button(page, 'Show')!.click();
    fixture.detectChanges();
    const show = http().expectOne((req) => req.method === 'PUT' && req.url === URL);
    expect(show.request.body).toEqual({ hidden: false });
    show.flush({ given: 2, received: 0, hidden: false, since: '2025-12-24T15:00:00Z' });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(page.querySelector('.cover-balance-counts')?.textContent?.trim()).toBe('Covers given: 2 · received: 0');
    expect(document.activeElement).toBe(button(page, 'Hide'));
  });

  it('opens hidden when the member hid it on another device', () => {
    const { page } = render({ hidden: true });
    expect(page.querySelector('section.cover-balance')).toBeNull();
    expect(button(page, 'Show')).toBeDefined();
  });

  it('says when Hide could not be saved, and keeps the card as it was', () => {
    const { fixture, page } = render({ given: 1 });

    button(page, 'Hide')!.click();
    fixture.detectChanges();
    http()
      .expectOne((req) => req.method === 'PUT' && req.url === URL)
      .flush('', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(page.querySelector('[role="alert"]')?.textContent?.trim()).toBe('Could not save. Try again.');
    expect(page.querySelector('section.cover-balance')).not.toBeNull();
  });

  it('shows nothing when the balance cannot be read, and asks nothing when nobody is signed in', () => {
    signInAs('MEMBER');
    const fixture = TestBed.createComponent(CoverBalance);
    fixture.detectChanges();
    http().expectOne(URL).flush('', { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent?.trim()).toBe('');

    TestBed.inject(AuthService).session.set(null);
    const signedOut = TestBed.createComponent(CoverBalance);
    signedOut.detectChanges();
    http().expectNone(URL);
  });
});
