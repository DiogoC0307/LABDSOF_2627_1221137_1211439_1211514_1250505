import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Router, TitleStrategy } from '@angular/router';
import { App } from './app';
import { PageTitle } from './page-title';
import { notificationCopy } from './notifications/notification-text';
import { AppNotification } from './notifications/notification.service';
import { chooseLanguage } from './shared/language';
import {
  flushDraftRequests,
  flushNotificationRequests,
  flushWeekRequests,
  http,
  setValue,
  signInAs,
  testProviders,
} from './testing/test-support';

/** Another language chosen in the account menu while the app is open (SCRUM-199). */
describe('Changing the language (SCRUM-199)', () => {
  beforeEach(async () => {
    localStorage.clear();
    signInAs('MEMBER');
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [...testProviders, { provide: TitleStrategy, useExisting: PageTitle }],
    }).compileComponents();
  });

  afterEach(() => {
    flushWeekRequests();
    flushNotificationRequests();
    http().verify();
    chooseLanguage('en');
    localStorage.clear();
  });

  async function open(address: string): Promise<ComponentFixture<App>> {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl(address);
    fixture.detectChanges();
    return fixture;
  }

  const page = (fixture: ComponentFixture<App>) => fixture.nativeElement as HTMLElement;

  function choose(fixture: ComponentFixture<App>, name: string): void {
    page(fixture).querySelector<HTMLButtonElement>('.account-button')!.click();
    fixture.detectChanges();
    const option = Array.from(document.querySelectorAll('.language label')).find((each) =>
      each.textContent!.includes(name),
    )!;
    option.querySelector('input')!.click();
    fixture.detectChanges();
  }

  it('TC-SCRUM-199-03 keeps what is being written, and the error on the screen changes too', async () => {
    const fixture = await open('/unavailability');
    http().expectOne('/api/v1/unavailability-messages/settings').flush({ aiEnabled: false });
    http().expectOne('/api/v1/unavailabilities').flush(null, { status: 503, statusText: 'Down' });
    fixture.detectChanges();
    await fixture.whenStable();
    const time = page(fixture).querySelector<HTMLInputElement>('[name="startTime"]')!;
    setValue(time, '08:30');
    expect(page(fixture).querySelector('app-load-error')?.textContent).toContain('Escala is not answering.');

    choose(fixture, 'Português');
    await fixture.whenStable();
    expect(page(fixture).querySelector('h1')?.textContent).toBe('Quando não posso');
    expect(page(fixture).querySelector('app-load-error')?.textContent).toContain('A Escala não está a responder.');
    expect(page(fixture).querySelector('[name="startTime"]')).toBe(time);
    expect(time.value).toBe('08:30');
    expect(TestBed.inject(Title).getTitle()).toBe('Quando não posso – Escala');
    expect(localStorage.getItem('escala.language')).toBe('pt');
  });

  it('TC-SCRUM-199-03 the menu has each language in its own words, and says which one is on', async () => {
    const fixture = await open('/');
    flushWeekRequests();
    flushDraftRequests();
    choose(fixture, 'Português');
    const options = Array.from(document.querySelectorAll<HTMLElement>('.language label'));
    expect(options.map((each) => [each.textContent!.trim(), each.lang, each.querySelector('input')!.checked])).toEqual([
      ['Português', 'pt-PT', true],
      ['English', 'en', false],
    ]);
    expect(document.querySelector('.language legend')?.textContent).toBe('Idioma');
    options[1].querySelector('input')!.click();
    fixture.detectChanges();
    expect(document.querySelector('.language legend')?.textContent).toBe('Language');
  });

  it('TC-SCRUM-199-03 stays after "Sign out"', async () => {
    const fixture = await open('/unavailability');
    http().match(() => true);
    choose(fixture, 'Português');
    document.querySelector<HTMLButtonElement>('.sign-out')!.click();
    fixture.detectChanges();
    http()
      .match('/api/v1/auth/mock-users')
      .forEach((request) => request.flush([]));
    fixture.detectChanges();
    expect(localStorage.getItem('escala.language')).toBe('pt');
    expect(page(fixture).querySelector('.sign-in h2')?.textContent).toContain('Quem és?');
  });

  it('TC-SCRUM-199-04 writes the notifications in the language', () => {
    const notification = {
      id: 'n1',
      type: 'COVER_OVERLOAD',
      week: '2026-W53',
      createdAt: '2026-12-26T10:00:00Z',
      read: false,
      note: 'Sentence of the API',
    } as AppNotification;
    const overload = { memberName: 'Ana Silva', covers: 5, month: '2026-12', average: 1.5, multiple: 2 };
    chooseLanguage('pt');
    expect(notificationCopy({ ...notification, overload }).detail).toBe(
      'Ana Silva cobriu 5 turnos em dezembro, mais do que o dobro da média do corpo (1,5). Convém pedir a outros membros.',
    );
    expect(notificationCopy(notification).detail).toBe('Sentence of the API');
    expect(
      notificationCopy({
        ...notification,
        type: 'COVER_REQUESTED',
        role: 'DRIVER',
        startsAt: '2026-12-26T20:00:00Z',
        endsAt: '2026-12-27T08:00:00Z',
      }),
    ).toEqual({ title: 'Podes cobrir um turno?', detail: 'Condutor, sáb, 26 dez, 20:00 – 08:00 (dia seguinte)' });
    const shift = { ...notification, role: 'DRIVER' as const, startsAt: '2026-12-26T20:00:00Z', endsAt: '2026-12-27T00:00:00Z' };
    expect(notificationCopy({ ...shift, type: 'COVER_ASSIGNED', note: 'Falta um condutor' }).detail).toBe(
      'Condutor, sáb, 26 dez, 20:00 – 24:00. Ninguém aceitou, por isso um supervisor escolheu-te. Motivo: Falta um condutor',
    );
    const swap = { ...shift, counterpartRole: 'DRIVER' as const, previousStartsAt: shift.startsAt, previousEndsAt: shift.endsAt };
    expect(notificationCopy({ ...swap, type: 'SWAP_DECLINED', note: 'Sentence of the API' })).toEqual({
      title: 'A troca não pode ser feita',
      detail: expect.stringMatching(/Esta troca não pode ser feita: um de vocês não pode ficar com o turno do outro\.$/),
    });
    expect(notificationCopy({ ...swap, type: 'SWAP_REJECTED', reason: 'SHIFT_CHANGED', note: 'Sentence of the API' })).toEqual({
      title: 'A troca não pode ser feita',
      detail: expect.stringMatching(/Um dos dois turnos mudou, por isso a troca não avançou\.$/),
    });
  });
});
