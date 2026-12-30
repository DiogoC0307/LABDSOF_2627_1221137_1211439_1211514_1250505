import { memberName } from './labels';
import { language, texts } from './language';

/** Why the API refuses a cover or a swap, as a code and its values (RefusalDetail in contracts/openapi.yaml). */
export interface RefusalDetail {
  code: string;
  rules?: string[];
  weekday?: keyof ReturnType<typeof WEEKDAY_NAMES>;
  minutes?: number;
  members?: { memberName: string; rules: string[] }[];
}

/** A refused answer: the code, and the same reason as an English sentence. */
export interface RefusedBody {
  message?: unknown;
  refusalDetail?: RefusalDetail | null;
}

const WEEKDAY_NAMES = texts(
  {
    MONDAY: 'Monday',
    TUESDAY: 'Tuesday',
    WEDNESDAY: 'Wednesday',
    THURSDAY: 'Thursday',
    FRIDAY: 'Friday',
    SATURDAY: 'Saturday',
    SUNDAY: 'Sunday',
  },
  {
    MONDAY: 'segunda-feira',
    TUESDAY: 'terça-feira',
    WEDNESDAY: 'quarta-feira',
    THURSDAY: 'quinta-feira',
    FRIDAY: 'sexta-feira',
    SATURDAY: 'sábado',
    SUNDAY: 'domingo',
  },
);

/** The rules of the eligibility check, for the member the answer is about. */
const RULES = texts(
  {
    RN01: 'Not on the active roster.',
    RN02: 'No valid TAS on the day of the shift.',
    RN03: 'No valid driving licence of the class this vehicle needs on the day of the shift.',
    RN05: 'Already on another shift then.',
    RN06: 'Unavailable then.',
    RN07: 'Not enough rest between this shift and another one.',
    RN08: 'Past the active-roster age limit.',
    RN12: 'Over the weekly hours limit with this shift.',
    RN13: 'On a night shift the night before or after.',
    RN14: 'Shift too long for a volunteer.',
  },
  {
    RN01: 'Fora do quadro ativo.',
    RN02: 'Sem TAS válido no dia do turno.',
    RN03: 'Sem carta de condução válida da categoria que esta viatura exige no dia do turno.',
    RN05: 'Já noutro turno a essa hora.',
    RN06: 'Indisponível a essa hora.',
    RN07: 'Sem o descanso mínimo entre este turno e outro.',
    RN08: 'Acima do limite de idade do quadro ativo.',
    RN12: 'Acima do limite de horas semanais com este turno.',
    RN13: 'Num turno da noite na noite anterior ou seguinte.',
    RN14: 'Turno demasiado longo para um voluntário.',
  },
);

const UNKNOWN_RULE = texts('A rule refuses it.', 'Uma regra não o permite.');

const REFUSALS = texts(
  {
    check_pending: 'Check pending',
    rules: 'The eligibility rules refuse this assignment.',
    colleague_refused: "Your colleague can't take this shift.",
    check_no_longer_valid: "This swap can't be approved: its eligibility check is no longer valid.",
    wrong_function: "This swap can't be asked: you both need the function of the shift you would take.",
    not_a_colleague: "Choose a colleague's shift.",
    already_asked: 'You already asked this colleague to swap these shifts.',
    already_declined: 'This request is already declined.',
    already_closed: 'This request is already closed.',
    not_waiting: 'This swap is no longer waiting for approval.',
    shifts_changed: "This swap can't be done: the shifts have changed.",
    shift_started: "This swap can't be done: one of the shifts has already started.",
    shift_started_before_approval: "This swap can't be approved: one of the shifts has already started.",
  },
  {
    check_pending: 'Verificação pendente',
    rules: 'As regras não permitem esta atribuição.',
    colleague_refused: 'O teu colega não pode ficar com este turno.',
    check_no_longer_valid: 'Esta troca não pode ser aprovada: a verificação das regras já não é válida.',
    wrong_function: 'Esta troca não pode ser pedida: cada um precisa da função do turno com que ficaria.',
    not_a_colleague: 'Escolher o turno de um colega.',
    already_asked: 'Já pediste a este colega para trocar estes turnos.',
    already_declined: 'Este pedido já foi recusado.',
    already_closed: 'Este pedido já está fechado.',
    not_waiting: 'Esta troca já não está à espera de aprovação.',
    shifts_changed: 'Esta troca não pode ser feita: os turnos mudaram.',
    shift_started: 'Esta troca não pode ser feita: um dos turnos já começou.',
    shift_started_before_approval: 'Esta troca não pode ser aprovada: um dos turnos já começou.',
  },
);

const WITH_VALUES = texts(
  {
    tooSoon: (notice: string) => `This shift starts in less than ${notice}. Use "I can't come" instead.`,
    noDriver: (weekday: string) => `This swap can't be done: the ${weekday} piquete would have no driver.`,
    hours: (count: number) => (count === 1 ? '1 hour' : `${count} hours`),
    minutes: (count: number) => (count === 1 ? '1 minute' : `${count} minutes`),
    swapNotApproved: "This swap can't be approved.",
    unknown: 'The rules do not allow it.',
  },
  {
    tooSoon: (notice) => `Este turno começa daqui a menos de ${notice}. Usar antes "Não posso vir".`,
    noDriver: (weekday) => `Esta troca não pode ser feita: o piquete de ${weekday} ficaria sem condutor.`,
    hours: (count) => (count === 1 ? '1 hora' : `${count} horas`),
    minutes: (count) => (count === 1 ? '1 minuto' : `${count} minutos`),
    swapNotApproved: 'Esta troca não pode ser aprovada.',
    unknown: 'Não é permitido.',
  },
);

/** The broken rules in words, one sentence each. */
export function rulesText(codes: readonly string[]): string {
  return [...new Set(codes.map((code) => ruleText(code) ?? UNKNOWN_RULE()))].join(' ');
}

/** One broken rule in words; undefined for a rule the app does not know yet. */
export function ruleText(code: string): string | undefined {
  return (RULES() as Partial<Record<string, string>>)[code];
}

/**
 * The sentence for a refused cover or swap, in the language of the app; null when the answer gives no reason. The
 * English sentence of the API is only for an answer with a code that is not known here.
 */
export function refusalText({ message, refusalDetail }: RefusedBody): string | null {
  const known = refusalDetail ? sentenceOf(refusalDetail) : undefined;
  const said = typeof message === 'string' && message !== '' ? message : null;
  if (known || !(said || refusalDetail)) {
    return known ?? null;
  }
  return language() === 'pt' || !said
    ? WITH_VALUES().unknown
    : said.replace(/\bRN\d+\b/g, UNKNOWN_RULE());
}

function sentenceOf({ code, rules, weekday, minutes, members }: RefusalDetail): string | undefined {
  if (rules?.length) {
    return rulesText(rules);
  }
  const values = WITH_VALUES();
  if (code === 'members_refused' && members?.length) {
    const each = members.map(({ memberName: name, rules: broken }) =>
      `${memberName(name)}: ${broken.length ? rulesText(broken) : REFUSALS().rules}`);
    return `${values.swapNotApproved} ${each.join(' ')}`;
  }
  if (code === 'no_driver' && weekday) {
    return values.noDriver(WEEKDAY_NAMES()[weekday]);
  }
  if (code === 'too_soon' && minutes) {
    return values.tooSoon(minutes % 60 === 0 ? values.hours(minutes / 60) : values.minutes(minutes));
  }
  return (REFUSALS() as Partial<Record<string, string>>)[code];
}
