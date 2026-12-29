import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { App } from '../app';
import { RANKS, ROSTER_STATUSES, SERVICE_FUNCTIONS } from './member.service';
import {
  flushNotificationRequests,
  flushRosterRisk,
  flushWeekRequests,
  http,
  setValue,
  signInAs,
  testProviders,
  weekRequest,
} from '../testing/test-support';

const types = [
  { code: 'TAS', name: 'Tripulante de Ambulância de Socorro' },
  { code: 'TAT', name: 'Tripulante de Ambulância de Transporte' },
];

const driver = {
  id: '7d0c2f2e-0000-4000-8000-000000000077',
  fullName: 'Synthetic Driver One',
  accessRole: 'MEMBER',
  active: true,
  rank: 'FIREFIGHTER_1ST_CLASS',
  serviceType: 'VOLUNTEER',
  rosterStatus: 'ACTIVE_ROSTER',
  withinAgeLimit: true,
  functions: ['DRIVER'],
  licences: [{ licenceClass: 'C', expiresOn: '2030-06-30' }],
  certifications: [
    { type: 'TAS', name: 'Tripulante de Ambulância de Socorro', issuedOn: '2024-04-01', expiresOn: '2027-03-31' },
  ],
};

/** Members: registration and editing by the admin, the list for supervisor and admin (SCRUM-77, SCRUM-159). */
describe('Members', () => {
  beforeEach(async () => {
    localStorage.clear();
    signInAs('ADMIN');
    await TestBed.configureTestingModule({
      imports: [App],
      providers: testProviders,
    }).compileComponents();
  });

  afterEach(() => {
    flushWeekRequests();
    flushNotificationRequests();
    http().verify();
    localStorage.clear();
  });

  async function start(url: string) {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl(url);
    fixture.detectChanges();
    return fixture;
  }

  function page(fixture: ComponentFixture<App>): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function field<T extends HTMLElement>(fixture: ComponentFixture<App>, name: string): T {
    const element = page(fixture).querySelector<T>(`[name="${name}"]`);
    if (!element) {
      throw new Error(`no field ${name}`);
    }
    return element;
  }

  /** Opens a member's row in the list. */
  function openRow(fixture: ComponentFixture<App>): HTMLElement {
    const row = page(fixture).querySelector<HTMLElement>(`[data-member-id="${driver.id}"]`)!;
    row.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')!.click();
    fixture.detectChanges();
    return row;
  }

  /** The words of a problem beside its field. */
  function problem(fixture: ComponentFixture<App>, field: string): string | undefined {
    return page(fixture).querySelector(`app-field-error[data-field="${field}"]`)?.textContent?.trim();
  }

  /** Opens the registration form and fills in the member of AC1, with the given TAS expiry. */
  async function fillDriver(fixture: ComponentFixture<App>, tasExpiresOn: string) {
    http().expectOne('/api/v1/certification-types').flush(types);
    fixture.detectChanges();
    await fixture.whenStable();
    page(fixture).querySelector<HTMLButtonElement>('button.add-licence')!.click();
    page(fixture).querySelector<HTMLButtonElement>('button.add-certification')!.click();
    fixture.detectChanges();
    await fixture.whenStable();

    setValue(field(fixture, 'fullName'), 'Synthetic Driver One');
    setValue(field(fixture, 'rank'), 'FIREFIGHTER_1ST_CLASS');
    setValue(field(fixture, 'serviceType'), 'VOLUNTEER');
    setValue(field(fixture, 'rosterStatus'), 'ACTIVE_ROSTER');
    field<HTMLInputElement>(fixture, 'function-DRIVER').click();
    setValue(field(fixture, 'licenceClass-0'), 'C');
    setValue(field(fixture, 'licenceExpiresOn-0'), '2030-06-30');
    setValue(field(fixture, 'certType-0'), 'TAS');
    setValue(field(fixture, 'certIssuedOn-0'), '2024-04-01');
    setValue(field(fixture, 'certExpiresOn-0'), tasExpiresOn);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('TC-SCRUM-77-01 the admin registers a driver with a class C licence and a TAS until 2027-03-31, who then appears in the list', async () => {
    const fixture = await start('/members/new');
    await fillDriver(fixture, '2027-03-31');

    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    const post = http().expectOne({ method: 'POST', url: '/api/v1/members' });
    expect(post.request.body).toEqual({
      fullName: 'Synthetic Driver One',
      rank: 'FIREFIGHTER_1ST_CLASS',
      serviceType: 'VOLUNTEER',
      rosterStatus: 'ACTIVE_ROSTER',
      withinAgeLimit: true,
      contact: null,
      functions: ['DRIVER'],
      licences: [{ licenceClass: 'C', expiresOn: '2030-06-30' }],
      certifications: [{ type: 'TAS', issuedOn: '2024-04-01', expiresOn: '2027-03-31' }],
    });
    post.flush(driver, { status: 201, statusText: 'Created' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(TestBed.inject(Router).url).toBe('/members');
    http().expectOne('/api/v1/members').flush([driver]);
    fixture.detectChanges();
    const row = openRow(fixture);
    expect(row.textContent).toContain('Synthetic Driver One');
    expect(row.textContent).toContain('Active roster');
    expect(row.textContent).toContain('Driver');
    expect(row.querySelector('.licence')?.textContent).toBe('C, until 30 June 2030');
    expect(row.querySelector('.certification')?.textContent).toBe('TAS, until 31 March 2027');
  });

  it('TC-SCRUM-159-01 the Professional or volunteer dropdown sits between Rank and Roster and starts empty on a new member', async () => {
    const fixture = await start('/members/new');
    http().expectOne('/api/v1/certification-types').flush(types);
    fixture.detectChanges();
    await fixture.whenStable();

    const selects = [...page(fixture).querySelectorAll<HTMLSelectElement>('form select')].map((select) => select.name);
    expect(selects.slice(0, 3)).toEqual(['rank', 'serviceType', 'rosterStatus']);
    const serviceType = field<HTMLSelectElement>(fixture, 'serviceType');
    expect(serviceType.value).toBe('');
    expect([...serviceType.options].map((option) => option.textContent?.trim())).toEqual([
      'Choose…',
      'Professional',
      'Volunteer',
    ]);
  });

  it('TC-SCRUM-159-01 a member registered as a volunteer is listed as Volunteer, and editing them to professional sends it', async () => {
    const fixture = await start('/members/new');
    await fillDriver(fixture, '2027-03-31');

    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    const post = http().expectOne({ method: 'POST', url: '/api/v1/members' });
    expect(post.request.body.serviceType).toBe('VOLUNTEER');
    post.flush(driver, { status: 201, statusText: 'Created' });
    await fixture.whenStable();
    http().expectOne('/api/v1/members').flush([driver]);
    fixture.detectChanges();
    expect(page(fixture).querySelector(`[data-member-id="${driver.id}"] .service-type`)?.textContent).toBe('Volunteer');

    await TestBed.inject(Router).navigateByUrl(`/members/${driver.id}/edit`);
    fixture.detectChanges();
    await openEdit(fixture);
    expect(field<HTMLSelectElement>(fixture, 'serviceType').value).toBe('VOLUNTEER');
    setValue(field(fixture, 'serviceType'), 'PROFESSIONAL');
    await fixture.whenStable();
    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();

    const details = http().expectOne({ method: 'PUT', url: `/api/v1/members/${driver.id}` });
    expect(details.request.body.serviceType).toBe('PROFESSIONAL');
    const professional = { ...driver, serviceType: 'PROFESSIONAL' };
    details.flush(professional);
    http().expectOne({ method: 'PUT', url: `/api/v1/members/${driver.id}/certifications` }).flush(professional);
    await fixture.whenStable();
    http().expectOne('/api/v1/members').flush([professional]);
    fixture.detectChanges();
    expect(page(fixture).querySelector(`[data-member-id="${driver.id}"] .service-type`)?.textContent).toBe(
      'Professional',
    );
  });

  it('TC-SCRUM-159-02 a member without Professional or volunteer chosen shows an error and nothing is sent', async () => {
    const fixture = await start('/members/new');
    await fillDriver(fixture, '2027-03-31');
    setValue(field(fixture, 'serviceType'), '');
    await fixture.whenStable();

    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    fixture.detectChanges();

    http().expectNone({ method: 'POST', url: '/api/v1/members' });
    expect(problem(fixture, 'serviceType')).toBe('Choose professional or volunteer.');
    expect(TestBed.inject(Router).url).toBe('/members/new');
  });

  it('TC-SCRUM-77-02 a certification that expires before it was issued shows an error and nothing is sent', async () => {
    const fixture = await start('/members/new');
    await fillDriver(fixture, '2023-12-31');

    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    fixture.detectChanges();

    http().expectNone({ method: 'POST', url: '/api/v1/members' });
    expect(problem(fixture, 'certifications[0].expiresOn')).toContain('expires before it was issued');
    expect(TestBed.inject(Router).url).toBe('/members/new');
  });

  it('TC-SCRUM-77-02 the errors the API answers are shown on the form, which stays open', async () => {
    const fixture = await start('/members/new');
    await fillDriver(fixture, '2027-03-31');

    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    http()
      .expectOne({ method: 'POST', url: '/api/v1/members' })
      .flush(
        { status: 400, errors: [{ field: 'certifications[0].expiresOn', code: 'expires_before_issued' }] },
        { status: 400, statusText: 'Bad Request' },
      );
    fixture.detectChanges();

    expect(problem(fixture, 'certifications[0].expiresOn')).toContain('expires before it was issued');
    expect(TestBed.inject(Router).url).toBe('/members/new');
  });

  it('a driver without a driving licence shows an error and nothing is sent', async () => {
    const fixture = await start('/members/new');
    http().expectOne('/api/v1/certification-types').flush(types);
    fixture.detectChanges();
    await fixture.whenStable();
    setValue(field(fixture, 'fullName'), 'Synthetic Driver Two');
    field<HTMLInputElement>(fixture, 'function-DRIVER').click();
    fixture.detectChanges();
    await fixture.whenStable();

    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    fixture.detectChanges();

    http().expectNone({ method: 'POST', url: '/api/v1/members' });
    expect(problem(fixture, 'licences')).toContain('driving licence');
  });

  /**
   * Opens the edit form the way the browser renders it: no detectChanges() by hand, and the member answers after
   * the certification types (the order that left the form empty in dev, SCRUM-77).
   */
  async function openEdit(fixture: ComponentFixture<App>) {
    http().expectOne('/api/v1/certification-types').flush(types);
    await fixture.whenStable();
    http().expectOne(`/api/v1/members/${driver.id}`).flush({ ...driver, contact: 'synthetic@example.test' });
    await fixture.whenStable();
  }

  it('TC-SCRUM-77-06 editing a driver with a class C licence and a TAS shows those values in the form', async () => {
    const fixture = await start(`/members/${driver.id}/edit`);
    await openEdit(fixture);

    expect(field<HTMLInputElement>(fixture, 'fullName').value).toBe('Synthetic Driver One');
    expect(field<HTMLSelectElement>(fixture, 'rank').value).toBe('FIREFIGHTER_1ST_CLASS');
    expect(field<HTMLInputElement>(fixture, 'contact').value).toBe('synthetic@example.test');
    expect(field<HTMLInputElement>(fixture, 'function-DRIVER').checked).toBe(true);
    expect(field<HTMLInputElement>(fixture, 'function-CREW_CHIEF').checked).toBe(false);
    expect(field<HTMLSelectElement>(fixture, 'licenceClass-0').value).toBe('C');
    expect(field<HTMLInputElement>(fixture, 'licenceExpiresOn-0').value).toBe('2030-06-30');
    expect(field<HTMLSelectElement>(fixture, 'certType-0').value).toBe('TAS');
    expect(field<HTMLInputElement>(fixture, 'certIssuedOn-0').value).toBe('2024-04-01');
    expect(field<HTMLInputElement>(fixture, 'certExpiresOn-0').value).toBe('2027-03-31');
    expect(page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.disabled).toBe(false);
  });

  it('TC-SCRUM-77-07 saving the edit form without changes sends the same data the member has', async () => {
    const fixture = await start(`/members/${driver.id}/edit`);
    await openEdit(fixture);

    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();

    const details = http().expectOne({ method: 'PUT', url: `/api/v1/members/${driver.id}` });
    expect(details.request.body).toEqual({
      fullName: 'Synthetic Driver One',
      rank: 'FIREFIGHTER_1ST_CLASS',
      serviceType: 'VOLUNTEER',
      rosterStatus: 'ACTIVE_ROSTER',
      withinAgeLimit: true,
      contact: 'synthetic@example.test',
      functions: ['DRIVER'],
    });
    details.flush(driver);
    const qualifications = http().expectOne({ method: 'PUT', url: `/api/v1/members/${driver.id}/certifications` });
    expect(qualifications.request.body).toEqual({
      licences: [{ licenceClass: 'C', expiresOn: '2030-06-30' }],
      certifications: [{ type: 'TAS', issuedOn: '2024-04-01', expiresOn: '2027-03-31' }],
    });
    qualifications.flush(driver);
    await fixture.whenStable();
    http().expectOne('/api/v1/members').flush([driver]);
  });

  it('TC-SCRUM-77-08 Save member is disabled until the member is loaded, and stays disabled with an error if loading fails', async () => {
    const fixture = await start(`/members/${driver.id}/edit`);
    http().expectOne('/api/v1/certification-types').flush(types);
    await fixture.whenStable();
    const save = page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!;
    expect(save.disabled).toBe(true);

    http().expectOne(`/api/v1/members/${driver.id}`).flush('fail', { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    expect(page(fixture).querySelector('[role="alert"]')?.textContent).toContain('Could not load the member');
    expect(save.disabled).toBe(true);
    save.click();
    // Submitting the form itself (as the Enter key may) is refused too, not only the disabled button.
    page(fixture).querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    http().expectNone({ method: 'PUT', url: `/api/v1/members/${driver.id}` });
    expect(page(fixture).querySelectorAll('[data-field], [aria-invalid], form [role="alert"]')).toHaveLength(0);
  });

  /** The visible text of a label, without the text of a control inside it (e.g. the options of a select). */
  function visibleText(label: HTMLLabelElement): string {
    return [...label.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent ?? '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  it('TC-SCRUM-77-10 every select and date field of the member form has a visible label that is its accessible name (WCAG 2.5.3)', async () => {
    const fixture = await start('/members/new');
    http().expectOne('/api/v1/certification-types').flush(types);
    fixture.detectChanges();
    await fixture.whenStable();
    page(fixture).querySelector<HTMLButtonElement>('button.add-licence')!.click();
    page(fixture).querySelector<HTMLButtonElement>('button.add-certification')!.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const expected: Record<string, string> = {
      rank: 'Rank',
      serviceType: 'Professional or volunteer',
      rosterStatus: 'Roster',
      'licenceClass-0': 'Licence class 1',
      'licenceExpiresOn-0': 'Licence 1 expires on',
      'certType-0': 'Certification type 1',
      'certIssuedOn-0': 'Certification 1 issued on',
      'certExpiresOn-0': 'Certification 1 expires on',
    };
    const controls = page(fixture).querySelectorAll<HTMLSelectElement | HTMLInputElement>(
      'form select, form input[type="date"]',
    );
    expect(controls.length).toBe(Object.keys(expected).length);
    controls.forEach((control) => {
      const name = control.getAttribute('name')!;
      expect(control.getAttribute('aria-label'), name).toBeNull();
      expect(control.getAttribute('aria-labelledby'), name).toBeNull();
      expect(control.labels?.length, name).toBe(1);
      expect(visibleText(control.labels![0]), name).toBe(expected[name]);
    });
    page(fixture)
      .querySelectorAll<HTMLInputElement>('form input[type="checkbox"]')
      .forEach((box) => {
        expect(box.getAttribute('aria-label'), box.name).toBeNull();
        expect(visibleText(box.labels![0]), box.name).not.toBe('');
      });
  });

  it('TC-SCRUM-158-01 two clicks on Save member before the answer send one registration; the button is disabled until the answer, then enabled again', async () => {
    const fixture = await start('/members/new');
    await fillDriver(fixture, '2027-03-31');
    const save = page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!;

    save.click();
    save.click();
    fixture.detectChanges();

    const post = http().expectOne({ method: 'POST', url: '/api/v1/members' });
    // Off, but not with "disabled", which would take the focus away from it (TC-SCRUM-182-40)
    expect(save.getAttribute('aria-disabled')).toBe('true');
    expect(save.disabled).toBe(false);
    post.flush({ status: 400, errors: [{ field: 'fullName', code: 'required' }] }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();

    expect(save.getAttribute('aria-disabled')).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/members/new');
  });

  it('TC-SCRUM-158-02 two clicks on Save member while editing send the change once; the button is enabled again after an error', async () => {
    const fixture = await start(`/members/${driver.id}/edit`);
    http().expectOne('/api/v1/certification-types').flush(types);
    http().expectOne(`/api/v1/members/${driver.id}`).flush(driver);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const save = page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!;

    save.click();
    save.click();
    fixture.detectChanges();

    http().expectOne({ method: 'PUT', url: `/api/v1/members/${driver.id}` }).flush(driver);
    expect(save.getAttribute('aria-disabled')).toBe('true');
    expect(save.disabled).toBe(false);
    http()
      .expectOne({ method: 'PUT', url: `/api/v1/members/${driver.id}/certifications` })
      .flush('fail', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(save.getAttribute('aria-disabled')).toBeNull();
  });

  it('the admin edits a member: details and certifications are saved, then the list is shown', async () => {
    const fixture = await start(`/members/${driver.id}/edit`);
    http().expectOne('/api/v1/certification-types').flush(types);
    http().expectOne(`/api/v1/members/${driver.id}`).flush({ ...driver, contact: 'synthetic@example.test' });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(field<HTMLInputElement>(fixture, 'fullName').value).toBe('Synthetic Driver One');
    expect(field<HTMLInputElement>(fixture, 'certExpiresOn-0').value).toBe('2027-03-31');

    setValue(field(fixture, 'certExpiresOn-0'), '2030-02-28');
    fixture.detectChanges();
    await fixture.whenStable();
    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();

    const details = http().expectOne({ method: 'PUT', url: `/api/v1/members/${driver.id}` });
    expect(details.request.body.contact).toBe('synthetic@example.test');
    details.flush(driver);
    const qualifications = http().expectOne({ method: 'PUT', url: `/api/v1/members/${driver.id}/certifications` });
    expect(qualifications.request.body.certifications[0].expiresOn).toBe('2030-02-28');
    qualifications.flush(driver);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(TestBed.inject(Router).url).toBe('/members');
    http().expectOne('/api/v1/members').flush([driver]);
  });

  it('the supervisor reads the list without contacts and cannot register or edit', async () => {
    localStorage.clear();
    signInAs('SUPERVISOR');
    const fixture = await start('/members');
    http().expectOne('/api/v1/members').flush([driver]);
    fixture.detectChanges();

    expect(openRow(fixture).querySelector('.licence')).not.toBeNull();
    expect(page(fixture).textContent).toContain('Synthetic Driver One');
    expect(page(fixture).querySelector('.contact')).toBeNull();
    expect(page(fixture).querySelector('a.register')).toBeNull();
    expect(page(fixture).querySelector('a.edit')).toBeNull();
  });

  it('the admin sees the contact, the register link and an edit link per member', async () => {
    const fixture = await start('/members');
    http().expectOne('/api/v1/members').flush([{ ...driver, contact: 'synthetic@example.test' }]);
    fixture.detectChanges();

    openRow(fixture);
    expect(page(fixture).querySelector('.contact')?.textContent).toContain('synthetic@example.test');
    expect(page(fixture).querySelector('a.register')?.getAttribute('href')).toBe('/members/new');
    expect(page(fixture).querySelector('a.edit')?.getAttribute('href')).toBe(`/members/${driver.id}/edit`);
  });

  /** The list of the supervisor or the admin with these members, over the synthetic driver's data. */
  async function list(...members: object[]) {
    const fixture = await start('/members');
    http()
      .expectOne('/api/v1/members')
      .flush(members.map((member, i) => ({ ...driver, id: `${driver.id.slice(0, -2)}${10 + i}`, ...member })));
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  function names(fixture: ComponentFixture<App>): string[] {
    return [...page(fixture).querySelectorAll('.card-rows strong')].map((name) => name.textContent!);
  }

  it('TC-SCRUM-185-03 every code of a member is in words, in the list and in the form', async () => {
    const codes = /\b(CADET|TRAINEE|CHIEF|OFFICER|COMMANDER|DRIVER|MEMBER|SUPERVISOR|ADMIN|PROFESSIONAL|VOLUNTEER)\b|[A-Z]_[A-Z]/;
    const every = RANKS.map((rank, i) => ({
      rank,
      rosterStatus: ROSTER_STATUSES[i % ROSTER_STATUSES.length],
      accessRole: ['MEMBER', 'SUPERVISOR', 'ADMIN'][i % 3],
      functions: i === 0 ? [] : SERVICE_FUNCTIONS.slice(0, (i % 3) + 1),
      licences: i === 0 ? [] : driver.licences,
      certifications: i === 0 ? [] : driver.certifications,
    }));
    const fixture = await list({ rank: null }, { rank: 'NEW_RANK' }, ...every);
    page(fixture).querySelectorAll<HTMLButtonElement>('.member').forEach((row) => row.click());
    fixture.detectChanges();
    const text = page(fixture).querySelector('main')!.textContent!;
    expect(text).not.toMatch(codes);
    for (const words of ['Firefighter, 3rd class', 'Sub-chief', 'Reserve roster', 'Supervisor', 'New rank', 'No functions', 'None']) {
      expect(text).toContain(words);
    }

    await TestBed.inject(Router).navigateByUrl('/members/new');
    fixture.detectChanges();
    http().expectOne('/api/v1/certification-types').flush(types);
    fixture.detectChanges();
    const form = page(fixture).querySelector('main')!.textContent!;
    expect(form).toContain('Firefighter, 3rd class');
    expect(form).not.toMatch(codes);
  });

  it('TC-SCRUM-185-03 the search finds a name without its accents and the filter keeps one function; both say how many', async () => {
    const fixture = await list(
      { fullName: 'Synthetic Simões', functions: ['DRIVER'] },
      { fullName: 'Synthetic Lopes', functions: ['CREW_CHIEF', 'DRIVER'] },
      { fullName: 'Synthetic Antunes', functions: ['CREW_MEMBER'] },
    );
    const button = (label: string) =>
      [...page(fixture).querySelectorAll<HTMLButtonElement>('[role="group"] button')].find(
        (each) => each.textContent?.trim() === label,
      )!;
    const search = field<HTMLInputElement>(fixture, 'search');
    const count = () => page(fixture).querySelector('output.count')?.textContent?.trim();
    expect(visibleText(search.labels![0]) || search.labels![0].querySelector('.sr-only')?.textContent).toBe('Search by name');
    expect(names(fixture)).toHaveLength(3);
    expect(count()).toBe('');

    setValue(search, ' SIMOES');
    fixture.detectChanges();
    expect(names(fixture)).toEqual(['Synthetic Simões']);
    expect(count()).toBe('1 of 3 members');

    setValue(search, '');
    button('Drivers').click();
    fixture.detectChanges();
    expect(names(fixture)).toEqual(['Synthetic Simões', 'Synthetic Lopes']);
    expect(button('Drivers').getAttribute('aria-pressed')).toBe('true');
    expect(button('All 3').getAttribute('aria-pressed')).toBe('false');

    setValue(search, 'antunes');
    fixture.detectChanges();
    expect(names(fixture)).toEqual([]);
    expect(page(fixture).querySelector('.card-rows')?.textContent).toContain('No members match.');

    setValue(search, '');
    button('All 3').click();
    fixture.detectChanges();
    expect(names(fixture)).toHaveLength(3);
  });

  it('TC-SCRUM-185-03 a row is a button that says if it is open, with "Edit" beside it and not inside it', async () => {
    const fixture = await list({}, { fullName: 'Synthetic Driver Two' });
    const [first, second] = page(fixture).querySelectorAll<HTMLButtonElement>('button.member');
    expect(first.getAttribute('aria-expanded')).toBe('false');
    expect(page(fixture).querySelector('.details')).toBeNull();

    first.click();
    second.click();
    fixture.detectChanges();
    expect(first.getAttribute('aria-expanded')).toBe('true');
    expect(page(fixture).querySelectorAll('.details')).toHaveLength(2);
    expect(first.getAttribute('aria-controls')).toBe(page(fixture).querySelector('.details')!.id);
    const edit = page(fixture).querySelector('a.edit')!;
    expect(edit.closest('button')).toBeNull();
    expect(edit.getAttribute('aria-label')).toBe('Edit Synthetic Driver One');

    first.click();
    fixture.detectChanges();
    expect(first.getAttribute('aria-expanded')).toBe('false');
    expect(page(fixture).querySelectorAll('.details')).toHaveLength(1);
  });

  const said = (fixture: ComponentFixture<App>) => page(fixture).querySelector<HTMLElement>('.saved');

  it('TC-SCRUM-182-42 after "Save member" the list says who was added, with the focus there, and forgets it', async () => {
    const fixture = await start('/members/new');
    document.body.append(page(fixture));
    await fillDriver(fixture, '2027-03-31');
    const save = page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!;
    save.focus();
    save.click();
    http().expectOne({ method: 'POST', url: '/api/v1/members' }).flush(driver, { status: 201, statusText: 'Created' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(said(fixture)?.textContent).toBe('Synthetic Driver One was added.');
    expect(document.activeElement).toBe(said(fixture));
    http().expectOne('/api/v1/members').flush([driver]);
    fixture.detectChanges();
    expect(said(fixture)).not.toBeNull();

    await TestBed.inject(Router).navigateByUrl('/settings');
    await TestBed.inject(Router).navigateByUrl('/members');
    fixture.detectChanges();
    expect(said(fixture)).toBeNull();
    http().match(() => true);
    fixture.destroy();
  });

  it('TC-SCRUM-182-42 a member that was edited is said as changed, and not as added', async () => {
    const fixture = await start(`/members/${driver.id}/edit`);
    http().expectOne('/api/v1/certification-types').flush(types);
    http().expectOne(`/api/v1/members/${driver.id}`).flush(driver);
    await fixture.whenStable();
    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    http().expectOne({ method: 'PUT', url: `/api/v1/members/${driver.id}` }).flush(driver);
    http().expectOne({ method: 'PUT', url: `/api/v1/members/${driver.id}/certifications` }).flush(driver);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(said(fixture)?.textContent).toBe('The changes to Synthetic Driver One were saved.');
    http().expectOne('/api/v1/members').flush([driver]);
  });

  it('TC-SCRUM-182-42 the licence class starts at "Choose…", and a licence without it is not saved', async () => {
    const fixture = await start('/members/new');
    await fillDriver(fixture, '2027-03-31');
    page(fixture).querySelector<HTMLButtonElement>('button.add-licence')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const licenceClass = field<HTMLSelectElement>(fixture, 'licenceClass-1');
    expect(licenceClass.selectedOptions[0].text).toBe('Choose…');
    setValue(field(fixture, 'licenceExpiresOn-1'), '2031-06-30');

    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    fixture.detectChanges();
    http().expectNone({ method: 'POST', url: '/api/v1/members' });
    expect(problem(fixture, 'licences[1].licenceClass')).toBe('Choose the licence class.');
  });

  it.each(['licence', 'certification'])('TC-SCRUM-182-40 after "Remove" of the last %s, the focus is on the button that adds one', async (what) => {
    const fixture = await start('/members/new');
    document.body.append(page(fixture));
    http().expectOne('/api/v1/certification-types').flush(types);
    await fixture.whenStable();
    const add = page(fixture).querySelector<HTMLButtonElement>(`button.add-${what}`)!;
    add.click();
    fixture.detectChanges();
    const remove = page(fixture).querySelector<HTMLButtonElement>(`button[aria-label="Remove ${what} 1"]`)!;
    remove.focus();
    remove.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(page(fixture).querySelector('.remove')).toBeNull();
    expect(document.activeElement).toBe(add);
    page(fixture).remove();
  });

  it.each([
    [503, 'Escala is not answering. Try again in a moment.'],
    [0, 'There is no network. Check it, then try again.'],
  ])('TC-SCRUM-182-38 "Loading…", then why the members did not load (%i), and "Try again"', async (status, why) => {
    const fixture = await start('/members');
    document.body.append(page(fixture));
    const loading = () => [...page(fixture).querySelectorAll('main output')].map((each) => each.textContent?.trim());
    expect(loading()).toContain('Loading…');
    for (const url of ['/api/v1/members', '/api/v1/expiring-certifications']) {
      http().expectOne(url).flush(status === 0 ? null : 'fail', { status, statusText: 'Failed' });
    }
    fixture.detectChanges();
    expect(page(fixture).querySelector('[role="alert"]')?.textContent).toBe(`Could not load the members. ${why}`);
    expect(loading()).not.toContain('Loading…');

    page(fixture).querySelector<HTMLButtonElement>('app-load-error button')!.click();
    fixture.detectChanges();
    expect(loading()).toContain('Loading…');
    expect(page(fixture).querySelector('[role="alert"]')).toBeNull();
    expect(document.activeElement?.textContent).toBe('Members');
    // The box of the admin did not come either, and it says nothing of it: it is asked again with the list
    http().expectOne('/api/v1/expiring-certifications').flush(expiringSoon);
    http().expectOne('/api/v1/members').flush([driver]);
    fixture.detectChanges();
    expect(loading()).not.toContain('Loading…');
    expect(page(fixture).querySelector(`[data-member-id="${driver.id}"]`)).not.toBeNull();
    expect(expiringRows(fixture)).toHaveLength(4);
    page(fixture).remove();
  });

  it('TC-SCRUM-185-03 "No members yet." is only for a list that was loaded', async () => {
    const fixture = await start('/members');
    expect(page(fixture).textContent).not.toContain('No members');
    http().expectOne('/api/v1/members').flush('fail', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(page(fixture).querySelector('[role="alert"]')?.textContent).toContain('Could not load the members');
    expect(page(fixture).textContent).not.toContain('No members');
  });

  it('TC-SCRUM-185-04 each problem is under its field, tied to it, and the first field has the focus', async () => {
    const fixture = await start('/members/new');
    http().expectOne('/api/v1/certification-types').flush(types);
    document.body.append(page(fixture));
    await fixture.whenStable();
    page(fixture).querySelector<HTMLButtonElement>('button.add-licence')!.click();
    page(fixture).querySelector<HTMLButtonElement>('button.add-certification')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    await fixture.whenStable();

    for (const [name, path, words] of [
      ['fullName', 'fullName', 'Enter the name.'],
      ['serviceType', 'serviceType', 'Choose professional or volunteer.'],
      ['licenceClass-0', 'licences[0].licenceClass', 'Choose the licence class.'],
      ['licenceExpiresOn-0', 'licences[0].expiresOn', 'Enter the expiry date.'],
      ['certIssuedOn-0', 'certifications[0].issuedOn', 'Enter the issue date.'],
      ['certExpiresOn-0', 'certifications[0].expiresOn', 'Enter the expiry date.'],
    ]) {
      const control = field(fixture, name);
      expect(control.getAttribute('aria-invalid'), name).toBe('true');
      expect(control.getAttribute('aria-describedby'), name).toBe(`error-${path}`);
      expect(document.getElementById(`error-${path}`)?.textContent, name).toBe(words);
      expect(control.closest('.field')?.contains(document.getElementById(`error-${path}`)), name).toBe(true);
    }
    expect(page(fixture).querySelectorAll('[aria-invalid]')).toHaveLength(6);
    expect(document.activeElement).toBe(field(fixture, 'fullName'));

    // the rows go by number: without the first one, its problem is not left on another
    page(fixture).querySelector<HTMLButtonElement>('button[aria-label="Remove licence 1"]')!.click();
    page(fixture).querySelector<HTMLButtonElement>('button.add-licence')!.click();
    fixture.detectChanges();
    expect(problem(fixture, 'licences[0].expiresOn')).toBeUndefined();
    expect(problem(fixture, 'certifications[0].issuedOn')).toBe('Enter the issue date.');
  });

  it('TC-SCRUM-185-04 no answer of the API is left out: a known field has it, anything else is said over the button', async () => {
    const fixture = await start('/members/new');
    await fillDriver(fixture, '2027-03-31');
    const save = page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!;
    const answer = (errors: object[]) => {
      save.click();
      http().expectOne({ method: 'POST', url: '/api/v1/members' }).flush({ status: 400, errors }, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();
    };

    answer([
      { field: 'licences[0].licenceClass', code: 'duplicate' },
      { field: 'fullName', code: 'too_long' },
      { field: 'rank', code: 'a_new_code' },
    ]);
    expect(problem(fixture, 'licences[0].licenceClass')).toBe('This one is in the list twice.');
    expect(problem(fixture, 'fullName')).toContain('at most 120 characters');
    expect(problem(fixture, 'rank')).toBe('Check this field.');
    expect(page(fixture).querySelector('form [role="alert"]')).toBeNull();

    answer([{ field: 'functions[0]', code: 'required' }]);
    expect(page(fixture).querySelector('form [role="alert"]')?.textContent).toContain('not saved');
  });

  it('the guard sends a supervisor away from the registration form', async () => {
    localStorage.clear();
    signInAs('SUPERVISOR');
    await start('/members/new');
    http().expectNone('/api/v1/certification-types');
    weekRequest().flush([]);
    flushRosterRisk();
    expect(TestBed.inject(Router).url).toBe('/');
  });

  /** SCRUM-81: the admin's certifications to renew, as the API sorts them, earliest first. */
  const expiringSoon = {
    today: '2026-12-26',
    withinDays: 30,
    certifications: [
      {
        memberId: driver.id,
        memberName: 'Synthetic Driver One',
        certificationCode: 'TAT',
        certificationName: 'Tripulante de Ambulância de Transporte',
        expiresOn: '2026-12-20',
        daysLeft: -6,
        expired: true,
      },
      {
        memberId: '7d0c2f2e-0000-4000-8000-000000000078',
        memberName: 'Synthetic Crew Two',
        certificationCode: 'TAS',
        certificationName: 'Tripulante de Ambulância de Socorro',
        expiresOn: '2026-12-26',
        daysLeft: 0,
        expired: false,
      },
      {
        memberId: '7d0c2f2e-0000-4000-8000-000000000079',
        memberName: 'Synthetic Crew Three',
        certificationCode: 'TAS',
        certificationName: 'Tripulante de Ambulância de Socorro',
        expiresOn: '2026-12-27',
        daysLeft: 1,
        expired: false,
      },
      {
        memberId: '7d0c2f2e-0000-4000-8000-000000000080',
        memberName: 'Synthetic Crew Four',
        certificationCode: 'TAS',
        certificationName: 'Tripulante de Ambulância de Socorro',
        expiresOn: '2027-01-07',
        daysLeft: 12,
        expired: false,
      },
    ],
  };

  const expiringRows = (fixture: ComponentFixture<App>) =>
    [...page(fixture).querySelectorAll('.expiring li')].map((row) => row.textContent!.replace(/\s+/g, ' ').trim());

  it('TC-SCRUM-81-01 the admin sees who, which certification and when, expired first, each linked to the member', async () => {
    const fixture = await start('/members');
    http().expectOne('/api/v1/members').flush([driver]);
    http().expectOne('/api/v1/expiring-certifications').flush(expiringSoon);
    fixture.detectChanges();

    expect(page(fixture).querySelector('#expiring-title')?.textContent?.trim()).toBe('Expiring soon (next 30 days)');
    expect(expiringRows(fixture)).toEqual([
      'Synthetic Driver One TAT, until 20 December 2026 Expired',
      'Synthetic Crew Two TAS, until 26 December 2026 Expires today',
      'Synthetic Crew Three TAS, until 27 December 2026 Expires tomorrow',
      'Synthetic Crew Four TAS, until 7 January 2027 Expires in 12 days',
    ]);
    expect(page(fixture).querySelector('.expiring li.expired')?.textContent).toContain('Synthetic Driver One');
    expect(page(fixture).querySelectorAll('.expiring li.expired')).toHaveLength(1);
    expect(page(fixture).querySelector('.expiring a')?.getAttribute('href')).toBe(`/members/${driver.id}/edit`);
    expect(page(fixture).querySelector('.expiring [title]')?.getAttribute('title')).toBe(
      'Tripulante de Ambulância de Transporte',
    );
  });

  it('TC-SCRUM-81-01 the box is not there when nothing is to renew, or when the list does not load', async () => {
    let fixture = await start('/members');
    http().expectOne('/api/v1/members').flush([driver]);
    http().expectOne('/api/v1/expiring-certifications').flush({ ...expiringSoon, certifications: [] });
    fixture.detectChanges();
    expect(page(fixture).querySelector('.expiring')).toBeNull();
    fixture.destroy();

    fixture = await start('/members');
    http().expectOne('/api/v1/members').flush([driver]);
    http().expectOne('/api/v1/expiring-certifications').flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(page(fixture).querySelector('.expiring')).toBeNull();
    expect(page(fixture).querySelector('[role="alert"]')).toBeNull();
    expect(page(fixture).textContent).toContain('Synthetic Driver One');
  });

  it('TC-SCRUM-81-03 the supervisor does not ask for, nor see, the certifications to renew', async () => {
    localStorage.clear();
    signInAs('SUPERVISOR');
    const fixture = await start('/members');
    http().expectOne('/api/v1/members').flush([driver]);
    http().expectNone('/api/v1/expiring-certifications');
    fixture.detectChanges();
    expect(page(fixture).querySelector('.expiring')).toBeNull();
  });
});
