import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { http, signInAs, testProviders } from '../testing/test-support';
import { chooseLanguage } from '../shared/language';
import { DirectAssignDialog } from './direct-assign-dialog';
import { DirectCandidate } from './direct-checks';
import { RosterChanges } from './roster-changes';

const CHECKS = '/api/v1/cover-requests/c-1/direct-checks';
const ASSIGN = '/api/v1/cover-requests/c-1/assign';

/** The supervisor assigns someone to a place nobody took (SCRUM-86). */
describe('DirectAssignDialog', () => {
  let fixture: ComponentFixture<DirectAssignDialog>;
  let page: HTMLElement;
  let reloads: number;
  let shown: (string | undefined)[]; // What was brought into view: jsdom has no layout, a browser does (TC-SCRUM-230-11)

  beforeEach(async () => {
    shown = [];
    Element.prototype.scrollIntoView = function () {
      shown.push(this.textContent?.trim());
    };
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
      imports: [DirectAssignDialog],
      providers: [
        ...testProviders,
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: MAT_DIALOG_DATA, useValue: { coverRequestId: 'c-1', place: () => 'Driver, Sat 5 Dec, 20:00 – 24:00' } },
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
      ],
    }).compileComponents();
    signInAs('SUPERVISOR');
    reloads = 0;
    TestBed.inject(RosterChanges).changed.subscribe(() => reloads++);
    fixture = TestBed.createComponent(DirectAssignDialog);
    page = fixture.nativeElement;
    document.body.append(page);
    fixture.detectChanges();
  });

  afterEach(() => {
    http().verify();
    page.remove();
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    vi.useRealTimers();
    chooseLanguage('en');
    localStorage.clear();
    localStorage.clear();
  });

  it('TC-SCRUM-199-04 is in Portuguese too, with the rules in words', () => {
    chooseLanguage('pt');
    answer(everyKind);

    expect(words('h2')).toBe('Atribuir diretamente');
    expect([...page.querySelectorAll('.member')].map((each) => each.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Synthetic Carla',
      'Synthetic Bruno Precisa de confirmação Disse que não pode vir durante este turno. Acima do limite de horas semanais com este turno.',
      'Synthetic Ana Fora do quadro ativo. Disse que não pode vir durante este turno.',
    ]);
  });

  const candidate = (id: string, result: DirectCandidate['result'], ...rules: string[]): DirectCandidate => ({
    memberId: id,
    memberName: `Synthetic ${id}`,
    checkId: `check-${id}`,
    result,
    rules,
  });
  const everyKind = [
    candidate('Ana', 'INELIGIBLE', 'RN01', 'RN06'),
    candidate('Bruno', 'OVERRIDABLE', 'RN06', 'RN12'),
    candidate('Carla', 'ELIGIBLE'),
  ];

  function answer(candidates: DirectCandidate[]): void {
    http().expectOne({ method: 'POST', url: CHECKS }).flush({ status: 'DONE', candidates });
    fixture.detectChanges();
  }

  const words = (selector: string) => page.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  const radio = (id: string) => page.querySelector<HTMLInputElement>(`input[type="radio"][value="${id}"]`)!;

  function choose(id: string): void {
    radio(id).click();
    fixture.detectChanges();
  }

  function write(reason: string): void {
    const box = page.querySelector('textarea')!;
    box.value = reason;
    box.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function press(): void {
    page.querySelector<HTMLButtonElement>('button.assign')!.click();
    fixture.detectChanges();
  }

  it('waits for the checks, and lists who can be chosen first, with why the others can not', () => {
    expect(words('output')).toBe('Checking who can be assigned…');
    http().expectOne({ method: 'POST', url: CHECKS }).flush({ status: 'CHECKING', candidates: [] });
    vi.advanceTimersByTime(500);
    http().expectOne({ method: 'GET', url: CHECKS }).flush({ status: 'DONE', candidates: everyKind });
    fixture.detectChanges();

    expect(words('output')).toBe('');
    const members = [...page.querySelectorAll('.member')].map((each) => each.textContent?.replace(/\s+/g, ' ').trim());
    expect(members).toEqual([
      'Synthetic Carla',
      "Synthetic Bruno Override Said they can't come during this shift. Over the weekly hours limit with this shift.",
      "Synthetic Ana Not on the active roster. Said they can't come during this shift.",
    ]);
    expect([radio('Carla'), radio('Bruno'), radio('Ana')].map((each) => each.disabled)).toEqual([false, false, true]);
  });

  it('TC-SCRUM-86-02 assigns a member who passes every rule, with the reason', () => {
    answer(everyKind);
    choose('Carla');
    expect(page.querySelector('input[type="checkbox"]')).toBeNull();
    write('  Only driver nearby ');
    press();

    const sent = http().expectOne({ method: 'POST', url: ASSIGN });
    expect(sent.request.body).toEqual({
      memberId: 'Carla',
      checkId: 'check-Carla',
      overrideConfirmed: false,
      reason: 'Only driver nearby',
    });
    press(); // Sent once
    sent.flush({});
    fixture.detectChanges();
    expect(words('output')).toBe('Synthetic Carla was assigned, and was told with your reason.');
    expect(page.querySelector('form')).toBeNull();
    expect(document.activeElement).toBe(page.querySelector('h2'));
    expect(reloads).toBe(1);
  });

  it('TC-SCRUM-86-03 asks to confirm an override, again for each member', () => {
    answer([...everyKind, candidate('Dora', 'OVERRIDABLE', 'RN12')]);
    choose('Bruno');
    write('Nobody else');
    press();
    expect(words('#confirm-error')).toBe('Confirm the override.');
    const box = () => page.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(box().getAttribute('aria-describedby')).toBe('confirm-error');

    box().click();
    fixture.detectChanges();
    choose('Dora');
    expect(box().checked).toBe(false);
    expect(words('.confirm')).toBe('Assign Synthetic Dora anyway. Over the weekly hours limit with this shift.');
    box().click();
    fixture.detectChanges();
    press();
    const sent = http().expectOne({ method: 'POST', url: ASSIGN });
    expect(sent.request.body).toMatchObject({ memberId: 'Dora', overrideConfirmed: true });
    sent.flush({});
  });

  it('TC-SCRUM-86-06 says what is missing under each field, and sends nothing', () => {
    answer(everyKind);
    press();
    expect(words('#member-error')).toBe('Choose a member.');
    expect(words('#direct-reason-error')).toBe('Write a reason.');
    expect(document.activeElement).toBe(radio('Carla'));

    choose('Carla');
    write('   ');
    press();
    expect(page.querySelector('#member-error')).toBeNull();
    expect(page.querySelector('textarea')!.getAttribute('aria-describedby')).toBe('direct-reason-error');
    expect(document.activeElement).toBe(page.querySelector('textarea'));
    http().expectNone(ASSIGN);
  });

  it('checks everyone again when something changed, and keeps the reason', () => {
    answer(everyKind);
    choose('Carla');
    write('Only driver nearby');
    press();
    http().expectOne(ASSIGN).flush({ code: 'check_outdated' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(words('.error')).toContain('Something changed since the check, so nobody was assigned.');

    answer([candidate('Carla', 'INELIGIBLE', 'RN05'), candidate('Bruno', 'ELIGIBLE')]);
    expect(radio('Carla').disabled).toBe(true);
    expect(page.querySelector('textarea')!.value).toBe('Only driver nearby');
    expect(page.querySelector('#member-error')).toBeNull();
  });

  it.each([
    ['already_filled', 'Someone else already has this place.'],
    ['awaiting_approval', 'A member accepted this place. It waits for a supervisor to approve it.'],
    ['closed', 'This place is no longer open to cover.'],
  ])('ends when the place is gone: %s', (code, text) => {
    answer(everyKind);
    choose('Carla');
    write('Only driver nearby');
    press();
    http().expectOne(ASSIGN).flush({ code }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(words('output')).toBe(text);
    expect(page.querySelector('button.assign')).toBeNull();
    expect(reloads).toBe(1);
  });

  it('can send again after an error of the server', () => {
    answer(everyKind);
    choose('Carla');
    write('Only driver nearby');
    press();
    http().expectOne(ASSIGN).flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(words('.error')).toBe('Could not assign. Escala is not answering. Try again in a moment.');
    press();
    http().expectOne(ASSIGN).flush({});
  });

  it('TC-SCRUM-230-09 "Choose a member." is above the members, and comes into view', () => {
    answer(everyKind);
    write('Only driver nearby');
    press();
    expect(page.querySelector('legend')!.nextElementSibling?.id).toBe('member-error');
    expect(shown).toEqual(['Choose a member.']);
    expect(document.activeElement).toBe(radio('Carla'));
  });

  it('TC-SCRUM-230-10 "Could not assign" is next to the button, "Something changed" at the top, and both come into view', () => {
    answer(everyKind);
    choose('Carla');
    write('Only driver nearby');
    press();
    http().expectOne(ASSIGN).flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(page.querySelector('form')!.lastElementChild?.getAttribute('role')).toBe('alert');
    expect(shown).toEqual(['Could not assign. Escala is not answering. Try again in a moment.']);

    press();
    expect(page.querySelector('[role="alert"]')).toBeNull();
    http().expectOne(ASSIGN).flush({ code: 'check_outdated' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    answer(everyKind);
    expect(page.querySelector('form [role="alert"]')).toBeNull();
    expect(shown[1]).toContain('Something changed since the check');
  });

  it('says when nobody can be assigned, and checks again who could not be checked', () => {
    answer([candidate('Ana', 'NOT_CHECKED')]);
    expect(words('output')).toBe('Nobody can be assigned to this place.');
    expect(words('.member')).toBe("Synthetic Ana Couldn't be checked.");
    expect(page.querySelector('textarea')).toBeNull();
    page.querySelector<HTMLButtonElement>('button.check-again')!.click();
    answer([candidate('Ana', 'ELIGIBLE')]);
    expect(radio('Ana').disabled).toBe(false);
  });

  it('says when the checks do not come, and tries again', () => {
    http().expectOne(CHECKS).flush({ status: 'CHECKING', candidates: [] });
    for (let asked = 0; asked < 39; asked++) {
      vi.advanceTimersByTime(500);
      http().expectOne({ method: 'GET', url: CHECKS }).flush({ status: 'CHECKING', candidates: [] });
    }
    vi.advanceTimersByTime(500);
    http().match(CHECKS);
    fixture.detectChanges();
    expect(words('app-load-error p')).toBe('Could not check who can be assigned. Try again.');
    page.querySelector<HTMLButtonElement>('app-load-error button')!.click();
    answer(everyKind);
    expect(page.querySelectorAll('.member')).toHaveLength(3);
  });
});
