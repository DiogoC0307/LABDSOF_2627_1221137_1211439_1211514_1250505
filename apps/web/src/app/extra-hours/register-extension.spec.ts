import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { WeekSchedule } from '../schedule/week-schedule';
import { flushWeekRequests, http, serviceType, signInAs, testProviders, weekRequest } from '../testing/test-support';

/** "Register extension" on a shift of My shifts (SCRUM-84). It is Wednesday 2026-11-25, 10:00. */
describe('Register extension', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-11-25T10:00:00Z'), toFake: ['Date'] }));

  afterEach(() => {
    http().match('/api/v1/extra-hours');
    flushWeekRequests();
    vi.useRealTimers();
    localStorage.clear();
  });

  function shift(startsAt: string, endsAt: string, memberId = '00000000-0000-4000-8000-000000000001') {
    return {
      id: 'p-1',
      dutyDate: startsAt.slice(0, 10),
      period: 'DAY',
      startsAt,
      endsAt,
      minimumCrew: 1,
      slots: [{ id: 's-1', role: 'DRIVER', status: 'FILLED', memberId, memberName: 'Synthetic Name' }],
    };
  }

  async function open(piquete: object, professional = true) {
    signInAs('MEMBER');
    TestBed.configureTestingModule({
      imports: [WeekSchedule],
      providers: [
        ...testProviders,
        serviceType(professional),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    const fixture = TestBed.createComponent(WeekSchedule);
    fixture.detectChanges();
    weekRequest().flush([piquete]);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-shift-id="p-1"]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  function offered(): HTMLButtonElement | null {
    return document.querySelector<HTMLButtonElement>('.register-extension');
  }

  it('TC-SCRUM-84-01 opens the form for the shift, a night one with the day it ended', async () => {
    const fixture = await open(shift('2026-11-23T20:00:00Z', '2026-11-24T08:00:00Z'));
    offered()!.click();
    await fixture.whenStable();
    const dialog = document.querySelector('app-register-extra-hours-dialog')!;
    expect(dialog.textContent).toContain('Mon 23 Nov, 20:00 – Tue 24 Nov, 08:00');

    dialog.querySelector<HTMLInputElement>('[name="ongoing"]')!.click();
    const reason = dialog.querySelector<HTMLTextAreaElement>('[name="reason"]')!;
    reason.value = 'Fire';
    reason.dispatchEvent(new Event('input'));
    dialog.querySelector<HTMLButtonElement>('.register')!.click();
    const sent = http().expectOne({ method: 'POST', url: '/api/v1/extra-hours' });
    expect(sent.request.body).toEqual({ kind: 'EXTENSION', slotId: 's-1', endsAt: null, reason: 'Fire' });
    sent.flush({ status: 'IN_PROGRESS' });
    await fixture.whenStable();
    expect(document.body.textContent).toContain('Extension registered. Follow it in Extra hours.');
  });

  it('TC-SCRUM-84-01 is not offered before the shift ends', async () => {
    await open(shift('2026-11-25T08:00:00Z', '2026-11-25T10:01:00Z'));
    expect(offered()).toBeNull();
  });

  it("TC-SCRUM-84-01 is not offered on a colleague's shift", async () => {
    await open(shift('2026-11-24T08:00:00Z', '2026-11-24T20:00:00Z', '99999999-9999-4999-8999-999999999999'));
    expect(offered()).toBeNull();
  });

  it('TC-SCRUM-84-06 is not offered to a volunteer', async () => {
    await open(shift('2026-11-24T08:00:00Z', '2026-11-24T20:00:00Z'), false);
    expect(offered()).toBeNull();
  });
});
