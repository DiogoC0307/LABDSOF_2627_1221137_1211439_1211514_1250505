import { TestBed } from '@angular/core/testing';
import { http, signInAs, testProviders } from '../testing/test-support';
import { CorpsSettings } from './corps-settings';

/** The admin's switch for the supervisor's approval of swaps and covers (SCRUM-74). */
describe('Corps settings', () => {
  beforeEach(async () => {
    localStorage.clear();
    signInAs('ADMIN');
    await TestBed.configureTestingModule({ imports: [CorpsSettings], providers: testProviders }).compileComponents();
  });

  afterEach(() => {
    http().verify();
    localStorage.clear();
  });

  function render() {
    const fixture = TestBed.createComponent(CorpsSettings);
    fixture.detectChanges();
    return fixture;
  }

  it('shows the switch off by default, labelled, and turns approval on with an approving rank', () => {
    const fixture = render();
    http().expectOne('/api/v1/corps-settings').flush({ approvalRequired: false, approvingRank: null });
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    const toggle = page.querySelector<HTMLInputElement>('input[name="approvalRequired"]')!;
    expect(toggle.getAttribute('role')).toBe('switch');
    expect(toggle.checked).toBe(false);
    expect(toggle.closest('label')?.textContent).toContain("Swaps and covers need the supervisor's approval");
    expect(page.querySelector('select[name="approvingRank"]')).toBeNull();

    toggle.click();
    fixture.detectChanges();
    const rank = page.querySelector<HTMLSelectElement>('select[name="approvingRank"]')!;
    expect(page.querySelector(`label[for="${rank.id}"]`)?.textContent).toContain('Who may approve');
    rank.value = 'FIREFIGHTER_1ST_CLASS';
    rank.dispatchEvent(new Event('change'));
    page.querySelector<HTMLButtonElement>('button.save')!.click();
    fixture.detectChanges();

    const saved = http().expectOne((req) => req.method === 'PUT' && req.url === '/api/v1/corps-settings');
    expect(saved.request.body).toEqual({ approvalRequired: true, approvingRank: 'FIREFIGHTER_1ST_CLASS' });
    saved.flush({ approvalRequired: true, approvingRank: 'FIREFIGHTER_1ST_CLASS' });
    fixture.detectChanges();
    expect(page.querySelector('[role="status"]')?.textContent?.trim()).toBe('Saved.');
  });

  it('says when the settings could not be saved', () => {
    const fixture = render();
    http().expectOne('/api/v1/corps-settings').flush({ approvalRequired: true, approvingRank: null });
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.save')!.click();
    http()
      .expectOne((req) => req.method === 'PUT' && req.url === '/api/v1/corps-settings')
      .flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain(
      'Could not save the settings.',
    );
  });
});
