import { AccessRole } from '../auth/auth.service';
import { capitalized } from './dates';
import { language, texts } from './language';
import { COMMON } from './texts';

export { ROLE_LABELS as FUNCTION_LABELS } from '../schedule/piquete';

type Labels = Readonly<Record<string, string>>;

/**
 * The API's codes in words. One place for all of them, so a code is never shown to a person: the access roles
 * (SCRUM-183), the ranks, rosters and weekdays (SCRUM-185). The functions are the roles of a shift, with its words.
 */
export const ACCESS_ROLE_LABELS = texts<Readonly<Record<AccessRole, string>>>(
  { MEMBER: 'Member', SUPERVISOR: 'Supervisor', ADMIN: 'Admin' },
  { MEMBER: 'Membro', SUPERVISOR: 'Supervisor', ADMIN: 'Administrador' },
);

export const RANK_LABELS = labels(
  {
    CADET: 'Cadet',
    TRAINEE: 'Trainee',
    FIREFIGHTER_3RD_CLASS: 'Firefighter, 3rd class',
    FIREFIGHTER_2ND_CLASS: 'Firefighter, 2nd class',
    FIREFIGHTER_1ST_CLASS: 'Firefighter, 1st class',
    SUB_CHIEF: 'Sub-chief',
    CHIEF: 'Chief',
    OFFICER: 'Officer',
    COMMANDER: 'Commander',
  },
  {
    CADET: 'Cadete',
    TRAINEE: 'Estagiário',
    FIREFIGHTER_3RD_CLASS: 'Bombeiro de 3.ª',
    FIREFIGHTER_2ND_CLASS: 'Bombeiro de 2.ª',
    FIREFIGHTER_1ST_CLASS: 'Bombeiro de 1.ª',
    SUB_CHIEF: 'Subchefe',
    CHIEF: 'Chefe',
    OFFICER: 'Oficial',
    COMMANDER: 'Comandante',
  },
);

export const ROSTER_LABELS = labels(
  {
    COMMAND_ROSTER: 'Command roster',
    ACTIVE_ROSTER: 'Active roster',
    RESERVE_ROSTER: 'Reserve roster',
    HONORARY_ROSTER: 'Honorary roster',
  },
  {
    COMMAND_ROSTER: 'Quadro de comando',
    ACTIVE_ROSTER: 'Quadro ativo',
    RESERVE_ROSTER: 'Quadro de reserva',
    HONORARY_ROSTER: 'Quadro de honra',
  },
);

export const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

export const WEEKDAY_LABELS = labels(
  {
    MON: 'Monday',
    TUE: 'Tuesday',
    WED: 'Wednesday',
    THU: 'Thursday',
    FRI: 'Friday',
    SAT: 'Saturday',
    SUN: 'Sunday',
  },
  {
    MON: 'Segunda-feira',
    TUE: 'Terça-feira',
    WED: 'Quarta-feira',
    THU: 'Quinta-feira',
    FRI: 'Sexta-feira',
    SAT: 'Sábado',
    SUN: 'Domingo',
  },
);

/** What a member answered about a shift they are on (SCRUM-184). */
export const PRESENCE_LABELS = labels(
  { UNCONFIRMED: 'Not answered', COMING: 'Coming', CANNOT_COME: "Can't come", NO_ANSWER: 'No answer' },
  { UNCONFIRMED: 'Por responder', COMING: 'Vem', CANNOT_COME: 'Não pode vir', NO_ANSWER: 'Sem resposta' },
);

export const SERVICE_TYPE_LABELS = labels(
  { PROFESSIONAL: 'Professional', VOLUNTEER: 'Volunteer' },
  { PROFESSIONAL: 'Profissional', VOLUNTEER: 'Voluntário' },
);

// Read with any code of the API; the build still wants every label in both languages
function labels<T extends Labels>(en: T, pt: NoInfer<{ [Code in keyof T]: string }>): () => Labels {
  return texts<Labels>(en, pt);
}

/**
 * The words of a code. A code the app does not know yet is shown as words too in English ("NEW_RANK" is "New rank"); in
 * Portuguese those words would be English, so it is "Outro".
 */
export function inWords(labels: Labels, code: string): string {
  const words = code.replaceAll('_', ' ').toLowerCase();
  return labels[code] ?? (language() === 'pt' ? 'Outro' : capitalized(words));
}

/** A name as the API gives it: for a member who is no longer there it has only these English words. */
export function memberName(name: string): string {
  return name === 'Unknown member' ? COMMON().unknownMember : name;
}
