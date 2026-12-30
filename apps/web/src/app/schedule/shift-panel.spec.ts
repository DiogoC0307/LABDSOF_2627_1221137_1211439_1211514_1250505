import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { http, signInAs, testProviders, users } from '../testing/test-support';
import { Slot } from './piquete';
import { PresenceAnswers } from './presence';
import { fromPiquete } from './schedule-rules';
import { ShiftPanel } from './shift-panel';

/** What a direct assignment changes on a shift (SCRUM-86). The rest of the panel is tested through the week. */
describe('ShiftPanel', () => {
  let fixture: ComponentFixture<ShiftPanel>;
  let page: HTMLElement;

  afterEach(() => {
    http().match(() => true);
    TestBed.resetTestingModule();
    vi.useRealTimers();
    localStorage.clear();
  });

  async function open(role: string, slots: Slot[], now = '2026-12-01T10:00:00Z'): Promise<void> {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) });
    await TestBed.configureTestingModule({
      imports: [ShiftPanel],
      providers: [...testProviders, PresenceAnswers, { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
    }).compileComponents();
    signInAs(role);
    const shift = fromPiquete({
      id: 'p-1',
      dutyDate: '2026-12-05',
      period: 'DAY',
      startsAt: '2026-12-05T08:00:00Z',
      endsAt: '2026-12-05T20:00:00Z',
      minimumCrew: slots.length,
      slots,
    })!;
    fixture = TestBed.createComponent(ShiftPanel);
    fixture.componentRef.setInput('monday', '2026-11-30');
    fixture.componentRef.setInput('shift', shift);
    fixture.componentRef.setInput('weekShifts', [shift]);
    fixture.componentRef.setInput('editable', false);
    page = fixture.nativeElement;
    fixture.detectChanges();
  }

  const nobodyTook: Slot = { id: 's-1', role: 'DRIVER', status: 'OPEN', memberId: null, alertedCoverRequestId: 'c-1' };

  it('TC-SCRUM-86-02 opens the members to assign to a place nobody took', async () => {
    await open('SUPERVISOR', [nobodyTook]);
    expect(page.querySelector('.nobody-took p')?.textContent).toBe('Nobody took the Driver place.');
    page.querySelector<HTMLButtonElement>('.assign-directly')!.click();
    fixture.detectChanges();
    http().expectOne({ method: 'POST', url: '/api/v1/cover-requests/c-1/direct-checks' });
    expect(document.querySelector('app-direct-assign-dialog')?.textContent).toContain(
      'Driver, Saturday 5 December, 08:00 – 20:00',
    );
  });

  it('does not offer it before the alert, nor once the shift started', async () => {
    await open('SUPERVISOR', [{ ...nobodyTook, alertedCoverRequestId: undefined }]);
    expect(page.querySelector('.assign-directly')).toBeNull();
    TestBed.resetTestingModule();
    await open('SUPERVISOR', [nobodyTook], '2026-12-05T09:00:00Z');
    expect(page.querySelector('.assign-directly')).toBeNull();
  });

  it('TC-SCRUM-86-02 shows "Exceptional" with the reason when the API gives it', async () => {
    const mine: Slot = { id: 's-1', role: 'DRIVER', status: 'FILLED', memberId: users[0].id, memberName: 'Synthetic Member' };
    await open('MEMBER', [{ ...mine, exceptionalReason: 'Only driver nearby' }]);
    expect(page.querySelector('.exceptional')?.textContent?.replace(/\s+/g, ' ')).toBe('Exceptional Only driver nearby');
    TestBed.resetTestingModule();
    await open('MEMBER', [mine]);
    expect(page.querySelector('.exceptional')).toBeNull();
  });
});
