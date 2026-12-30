import { TestBed } from '@angular/core/testing';
import { chooseLanguage } from '../shared/language';
import { http, testProviders } from '../testing/test-support';
import { SettingsHistory } from './settings-history';

describe('SettingsHistory (SCRUM-199)', () => {
  afterEach(() => {
    http().verify();
    chooseLanguage('en');
    localStorage.clear();
  });

  it('TC-SCRUM-199-03, 04 changes the language of what was already read, with no new request', async () => {
    await TestBed.configureTestingModule({ imports: [SettingsHistory], providers: testProviders }).compileComponents();
    const fixture = TestBed.createComponent(SettingsHistory);
    fixture.componentRef.setInput('title', document.body);
    fixture.detectChanges();
    const made = { changedBy: 'Synthetic Admin', changedAt: '2026-12-30T20:06:00Z' };
    http()
      .expectOne('/api/v1/hour-limits/history')
      .flush([{ ...made, limit: 'WEEKLY_VOLUNTEER', oldValue: 24, newValue: 20 }]);
    http()
      .expectOne('/api/v1/corps-settings/history')
      .flush([
        { ...made, setting: 'APPROVAL_REQUIRED', oldValue: 'false', newValue: 'true' },
        { ...made, setting: 'APPROVING_ROLES', oldValue: 'ADMIN', newValue: 'CHIEF' },
        { ...made, setting: 'OVERLOAD_MULTIPLE', oldValue: '2.0', newValue: '1.5' },
        { ...made, setting: 'COVER_ALERT_WAIT_MINUTES', oldValue: '0', newValue: '15' },
      ]);
    fixture.detectChanges();
    const changes = () =>
      [...(fixture.nativeElement as HTMLElement).querySelectorAll('li li')].map((each) =>
        each.textContent!.replace(/\s+/g, ' ').trim(),
      );
    expect(changes()).toContain('Who can approve: Chief added, Admin removed');

    chooseLanguage('pt');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('h3').textContent).toBe('30 de dezembro de 2026, 20:06');
    expect(changes()).toEqual([
      'Aprovação do supervisor: Desligado para Ligado',
      'Quem pode aprovar: adicionado: Chefe, retirado: Administrador',
      'Avisos de coberturas, vezes a média: 2 para 1,5',
      'Alerta de que ninguém pode cobrir, minutos de espera: 0 para 15',
      'Voluntários, máximo de horas semanais: 24 h para 20 h',
    ]);
  });
});
