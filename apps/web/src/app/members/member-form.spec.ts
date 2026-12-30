import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { http, signInAs, testProviders } from '../testing/test-support';
import { MemberForm } from './member-form';

const TYPES = [{ code: 'TAS', name: 'Tripulante de Ambulância de Socorro' }];
const MEMBER = {
  id: 'm-ana',
  fullName: 'Synthetic Driver',
  accessRole: 'MEMBER',
  active: true,
  rank: 'FIREFIGHTER_1ST_CLASS',
  serviceType: 'VOLUNTEER',
  rosterStatus: 'ACTIVE_ROSTER',
  withinAgeLimit: true,
  functions: ['CREW_MEMBER'],
  licences: [],
  certifications: [],
};

/** What the member form says while it loads, and when it does not (SCRUM-182). The form itself is in members.spec.ts. */
describe('Member form, loading', () => {
  afterEach(() => {
    http().verify();
    document.querySelectorAll('body > div').forEach((each) => each.remove());
    localStorage.clear();
  });

  function open(id: string | null): ComponentFixture<MemberForm> {
    signInAs('ADMIN');
    TestBed.configureTestingModule({
      imports: [MemberForm],
      providers: [
        ...testProviders,
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap(id ? { id } : {}) } } },
      ],
    });
    const fixture = TestBed.createComponent(MemberForm);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    return fixture;
  }

  const page = (fixture: ComponentFixture<MemberForm>) => fixture.nativeElement as HTMLElement;
  const alert = (fixture: ComponentFixture<MemberForm>) => page(fixture).querySelector('[role="alert"]')?.textContent;
  const formShown = (fixture: ComponentFixture<MemberForm>) => !page(fixture).querySelector('form')!.classList.contains('hidden!');
  const nameOf = (fixture: ComponentFixture<MemberForm>) => page(fixture).querySelector<HTMLInputElement>('[name="fullName"]')!;

  it('TC-SCRUM-182-13 "Loading…" and no form until the member is here; an error that can be tried again', async () => {
    const fixture = open('m-ana');
    http().expectOne('/api/v1/certification-types').flush(TYPES);
    fixture.detectChanges();
    expect(page(fixture).textContent).toContain('Loading…');
    expect(formShown(fixture)).toBe(false);

    http().expectOne('/api/v1/members/m-ana').flush('fail', { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();
    expect(alert(fixture)).toBe('Could not load the member. Escala is not answering. Try again in a moment.');
    expect(page(fixture).textContent).not.toContain('Loading…');
    expect(formShown(fixture)).toBe(false);

    page(fixture).querySelector<HTMLButtonElement>('app-load-error button')!.click();
    fixture.detectChanges();
    expect(page(fixture).textContent).toContain('Loading…');
    expect(document.activeElement).toBe(page(fixture).querySelector('h1'));
    http().expectOne('/api/v1/members/m-ana').flush(MEMBER);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(alert(fixture)).toBeUndefined();
    expect(formShown(fixture)).toBe(true);
    expect(nameOf(fixture).value).toBe('Synthetic Driver');
  });

  it('TC-SCRUM-182-13 for a new member, trying the certifications again keeps what was written', async () => {
    const fixture = open(null);
    await fixture.whenStable();
    expect(formShown(fixture)).toBe(true);
    const name = nameOf(fixture);
    name.value = 'Synthetic New';
    name.dispatchEvent(new Event('input'));
    http().expectOne('/api/v1/certification-types').error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(alert(fixture)).toBe('Could not load the certification types. There is no network. Check it, then try again.');

    page(fixture).querySelector<HTMLButtonElement>('app-load-error button')!.click();
    fixture.detectChanges();
    http().expectOne('/api/v1/certification-types').flush(TYPES);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(alert(fixture)).toBeUndefined();
    expect(nameOf(fixture)).toBe(name);
    expect(name.value).toBe('Synthetic New');
  });
});
