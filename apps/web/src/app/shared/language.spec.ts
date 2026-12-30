import { longDay, monthTitle, shortDay } from '../schedule/iso-week';
import { weekRange } from '../schedule/week-label';
import { capitalized, dateFormat } from './dates';
import { chooseLanguage, deviceLanguage, language, texts } from './language';

describe('The language of the app (SCRUM-199)', () => {
  afterEach(() => {
    chooseLanguage('en');
    localStorage.clear();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  function deviceIn(code: string): void {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue(code);
  }

  it.each(['pt-PT', 'pt', 'pt-BR', 'PT-pt'])('TC-SCRUM-199-01 a device in %s gets Portuguese', (code) => {
    deviceIn(code);
    expect(deviceLanguage()).toBe('pt');
  });

  it.each(['en-GB', 'es-ES', 'fr', 'ptx', ''])('TC-SCRUM-199-02 a device in "%s" gets English', (code) => {
    deviceIn(code);
    expect(deviceLanguage()).toBe('en');
  });

  it('TC-SCRUM-199-01 the first time it opens in the language of the device, and tells the page', async () => {
    deviceIn('pt-PT');
    vi.resetModules();
    const opened = await import('./language');
    expect(opened.language()).toBe('pt');
    expect(document.documentElement.lang).toBe('pt-PT');
  });

  it('TC-SCRUM-199-03 the choice is kept on the device and wins over the language of the device', async () => {
    chooseLanguage('pt');
    expect(document.documentElement.lang).toBe('pt-PT');
    deviceIn('en-GB');
    vi.resetModules();
    expect((await import('./language')).language()).toBe('pt');
  });

  it('TC-SCRUM-199-03 changes the texts at once, also with no storage', () => {
    const hello = texts('Hello', 'Olá');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(hello()).toBe('Hello');
    chooseLanguage('pt');
    expect(language()).toBe('pt');
    expect(hello()).toBe('Olá');
  });

  it('TC-SCRUM-199-04 writes the dates in the language', () => {
    const short = dateFormat({ timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
    const withTime = dateFormat({
      timeZone: 'UTC',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const day = new Date('2026-12-26T08:05:00Z');
    expect(longDay('2026-12-26')).toBe('Saturday 26 December');
    expect(short(day)).toBe('Sat 26 Dec');

    chooseLanguage('pt');
    expect(longDay('2026-12-26')).toBe('sábado, 26 de dezembro');
    expect(short(day)).toBe('sáb, 26 dez');
    expect(withTime(day)).toBe('26 de dezembro de 2026, 08:05');
    expect(shortDay('2026-12-29')).toBe('Ter 29');
    expect(monthTitle('2026-12-01')).toBe('Dezembro de 2026');
    expect(weekRange('2026-11-23')).toBe('23 – 29 de novembro de 2026');
    expect(weekRange('2026-11-30')).toBe('30 nov – 6 dez 2026');
    expect(capitalized('às')).toBe('Às');
  });
});
