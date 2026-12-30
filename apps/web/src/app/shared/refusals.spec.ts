import { chooseLanguage } from './language';
import { RefusalDetail, refusalText } from './refusals';

/** A cover or a swap that the API refuses, from its code (SCRUM-199). */
describe('refusalText (SCRUM-199)', () => {
  afterEach(() => {
    chooseLanguage('en');
    localStorage.clear();
  });

  it.each<[RefusalDetail, string, string]>([
    [
      { code: 'rules', rules: ['RN06', 'RN07'] },
      'Unavailable then. Not enough rest between this shift and another one.',
      'Indisponível a essa hora. Sem o descanso mínimo entre este turno e outro.',
    ],
    [
      { code: 'no_driver', weekday: 'SATURDAY' },
      "This swap can't be done: the Saturday piquete would have no driver.",
      'Esta troca não pode ser feita: o piquete de sábado ficaria sem condutor.',
    ],
    [
      { code: 'too_soon', minutes: 120 },
      'This shift starts in less than 2 hours. Use "I can\'t come" instead.',
      'Este turno começa daqui a menos de 2 horas. Usar antes "Não posso vir".',
    ],
    [
      { code: 'too_soon', minutes: 90 },
      'This shift starts in less than 90 minutes. Use "I can\'t come" instead.',
      'Este turno começa daqui a menos de 90 minutos. Usar antes "Não posso vir".',
    ],
    [
      { code: 'members_refused', members: [{ memberName: 'Rui Costa', rules: ['RN12'] }, { memberName: 'Ana Silva', rules: [] }] },
      "This swap can't be approved. Rui Costa: Over the weekly hours limit with this shift. Ana Silva: The eligibility rules refuse this assignment.",
      'Esta troca não pode ser aprovada. Rui Costa: Acima do limite de horas semanais com este turno. Ana Silva: As regras não permitem esta atribuição.',
    ],
    [{ code: 'already_closed' }, 'This request is already closed.', 'Este pedido já está fechado.'],
  ])('TC-SCRUM-199-04 writes %o in both languages', (refusalDetail, english, portuguese) => {
    expect(refusalText({ message: 'From the API', refusalDetail })).toBe(english);
    chooseLanguage('pt');
    expect(refusalText({ message: 'From the API', refusalDetail })).toBe(portuguese);
  });

  it('TC-SCRUM-199-04 never shows a code, and has a general sentence for one it does not know', () => {
    expect(refusalText({ refusalDetail: { code: 'rules', rules: ['RN99'] } })).toBe('A rule refuses it.');
    expect(refusalText({ message: 'Said by the API.', refusalDetail: { code: 'new_one' } })).toBe('Said by the API.');
    chooseLanguage('pt');
    expect(refusalText({ refusalDetail: { code: 'rules', rules: ['RN99'] } })).toBe('Uma regra não o permite.');
    expect(refusalText({ message: 'Said by the API.', refusalDetail: { code: 'new_one' } })).toBe('Não é permitido.');
  });

  it('says nothing when the answer gives no reason', () => {
    expect(refusalText({})).toBeNull();
  });
});
