import { ACCESS_ROLE_LABELS, RANK_LABELS, inWords } from '../shared/labels';
import { language, texts } from '../shared/language';

export const SETTINGS = texts(
  {
    approvalTitle: 'Supervisor can approve swaps and covers',
    approvalOn: 'Changes wait until someone with one of these roles approves them.',
    approvalOff: 'Changes are applied immediately. The supervisor is notified.',
    whoCanApprove: 'Who can approve',
    addRole: 'Add role',
    removeRole: (role: string) => `Remove ${role}`,
    overloadTitle: 'Monthly cover warnings',
    overloadMultiple: 'Warn at times the average',
    overloadAllowed: 'Allow up to times without warnings',
    alertWait: 'Wait minutes before alerting that nobody can cover',
    alertWaitNote: '0 alerts at once.',
    certificationsTitle: 'Warn certification renewal',
    warningDays: 'Warn days before expiration',
    multipleError: 'Write a number from 1 to 10, with one decimal at most.',
    allowedError: 'Write a whole number from 0 to 30.',
    alertWaitError: 'Write a whole number of minutes from 0 to 120.',
    warningDaysError: 'Write a whole number of days from 1 to 365.',
    save: 'Save changes',
    saved: 'Saved.',
    notLoaded: 'Could not load the settings.',
    notSaved: 'Could not save the settings. Try again.',
    onlyLimitsSaved: 'The hour limits and the minimum rest were saved, but the approval setting was not. Try again.',
  },
  {
    approvalTitle: 'O supervisor pode aprovar trocas e coberturas',
    approvalOn: 'As alterações esperam até alguém com uma destas funções as aprovar.',
    approvalOff: 'As alterações são aplicadas de imediato. O supervisor é notificado.',
    whoCanApprove: 'Quem pode aprovar',
    addRole: 'Adicionar função',
    removeRole: (role) => `Retirar ${role}`,
    overloadTitle: 'Avisos mensais de coberturas',
    overloadMultiple: 'Avisar a partir de quantas vezes a média',
    overloadAllowed: 'Coberturas permitidas sem aviso',
    alertWait: 'Minutos de espera antes do alerta de que ninguém pode cobrir',
    alertWaitNote: 'Com 0, o alerta é imediato.',
    certificationsTitle: 'Aviso de renovação de certificações',
    warningDays: 'Dias de aviso antes de caducarem',
    multipleError: 'Escrever um número de 1 a 10, no máximo com uma casa decimal.',
    allowedError: 'Escrever um número inteiro de 0 a 30.',
    alertWaitError: 'Escrever um número inteiro de minutos, de 0 a 120.',
    warningDaysError: 'Escrever um número inteiro de dias, de 1 a 365.',
    save: 'Guardar alterações',
    saved: 'Guardado.',
    notLoaded: 'Não foi possível carregar as definições.',
    notSaved: 'Não foi possível guardar as definições. Tentar de novo.',
    onlyLimitsSaved:
      'Os limites de horas e o descanso mínimo foram guardados, mas a definição de aprovação não. Tentar de novo.',
  },
);

/** The hour limits (SCRUM-177) and the minimum rest (SCRUM-203). */
export const HOUR_LIMITS = texts(
  {
    hourLimits: 'Hour limits',
    minimumRest: 'Minimum rest',
    volunteers: 'Volunteers',
    professionals: 'Professionals',
    fields: {
      maxShift: 'Maximum shift hours',
      maxWeekly: 'Maximum weekly hours',
      maxExtra: 'Maximum weekly extra hours',
      beforeNext: 'Required before next shift',
      afterShort: 'Required after less than 12\u00a0h',
      afterDay: 'Required after 12\u00a0h or more, day shift',
      afterNight: 'Required after 12\u00a0h or more, night shift',
      afterFullDay: 'Required after 24\u00a0h or more',
    },
    shorterThan: 'A shift must be shorter than this.',
    volunteersCanHave: (hours: string) => `Volunteers can have shifts of less than ${hours}.`,
    notLoaded: 'Could not load the hour limits and the minimum rest.',
    errors: {
      required: 'Enter the hours.',
      invalid: 'Use a whole number.',
      outOfRange: (min: number, max: number) => `Use a number from ${min} to ${max}.`,
    },
  },
  {
    hourLimits: 'Limites de horas',
    minimumRest: 'Descanso mínimo',
    volunteers: 'Voluntários',
    professionals: 'Profissionais',
    fields: {
      maxShift: 'Máximo de horas por turno',
      maxWeekly: 'Máximo de horas semanais',
      maxExtra: 'Máximo de horas extra semanais',
      beforeNext: 'Exigido antes do turno seguinte',
      afterShort: 'Exigido após menos de 12\u00a0h',
      afterDay: 'Exigido após 12\u00a0h ou mais, turno de dia',
      afterNight: 'Exigido após 12\u00a0h ou mais, turno da noite',
      afterFullDay: 'Exigido após 24\u00a0h ou mais',
    },
    shorterThan: 'Um turno tem de ser mais curto do que isto.',
    volunteersCanHave: (hours) => `Os voluntários podem ter turnos de menos de ${hours}.`,
    notLoaded: 'Não foi possível carregar os limites de horas e o descanso mínimo.',
    errors: {
      required: 'Indicar as horas.',
      invalid: 'Usar um número inteiro.',
      outOfRange: (min, max) => `Usar um número de ${min} a ${max}.`,
    },
  },
);

/** The sidebar with every change to the settings. */
export const HISTORY = texts(
  {
    title: 'Changes',
    show: 'Show',
    hide: 'Hide changes',
    none: 'No changes yet',
    notLoaded: 'Could not load the changes.',
    on: 'On',
    off: 'Off',
    fromTo: (old: string, now: string) => `${old} to ${now}`,
    added: (role: string) => `${role} added`,
    removed: (role: string) => `${role} removed`,
    limits: {
      WEEKLY_VOLUNTEER: 'Volunteers, maximum weekly hours',
      EXTRA_VOLUNTEER: 'Volunteers, maximum weekly extra hours',
      VOLUNTEER_SHIFT_LIMIT: 'Volunteers, maximum shift hours',
      WEEKLY_PROFESSIONAL: 'Professionals, maximum weekly hours',
      EXTRA_PROFESSIONAL: 'Professionals, maximum weekly extra hours',
      REST_AFTER_VOLUNTEER_SHIFT: 'Volunteers, rest before next shift',
      REST_AFTER_SHORT_SHIFT: 'Professionals, rest after less than 12\u00a0h',
      REST_AFTER_DAY_SHIFT: 'Professionals, rest after a day shift of 12\u00a0h or more',
      REST_AFTER_NIGHT_SHIFT: 'Professionals, rest after a night shift of 12\u00a0h or more',
      REST_AFTER_FULL_DAY_SHIFT: 'Professionals, rest after 24\u00a0h or more',
    },
    settings: {
      APPROVAL_REQUIRED: 'Supervisor approval',
      APPROVING_ROLES: 'Who can approve',
      OVERLOAD_MULTIPLE: 'Cover warnings, times the average',
      OVERLOAD_MINIMUM: 'Cover warnings, times allowed without warnings',
      CERTIFICATION_WARNING_DAYS: 'Certification warning, days before expiration',
      COVER_ALERT_WAIT_MINUTES: 'Alert that nobody can cover, minutes to wait',
    },
  },
  {
    title: 'Alterações',
    show: 'Mostrar',
    hide: 'Esconder alterações',
    none: 'Ainda sem alterações',
    notLoaded: 'Não foi possível carregar as alterações.',
    on: 'Ligado',
    off: 'Desligado',
    fromTo: (old, now) => `${old} para ${now}`,
    added: (role) => `adicionado: ${role}`,
    removed: (role) => `retirado: ${role}`,
    limits: {
      WEEKLY_VOLUNTEER: 'Voluntários, máximo de horas semanais',
      EXTRA_VOLUNTEER: 'Voluntários, máximo de horas extra semanais',
      VOLUNTEER_SHIFT_LIMIT: 'Voluntários, máximo de horas por turno',
      WEEKLY_PROFESSIONAL: 'Profissionais, máximo de horas semanais',
      EXTRA_PROFESSIONAL: 'Profissionais, máximo de horas extra semanais',
      REST_AFTER_VOLUNTEER_SHIFT: 'Voluntários, descanso antes do turno seguinte',
      REST_AFTER_SHORT_SHIFT: 'Profissionais, descanso após menos de 12\u00a0h',
      REST_AFTER_DAY_SHIFT: 'Profissionais, descanso após um turno de dia de 12\u00a0h ou mais',
      REST_AFTER_NIGHT_SHIFT: 'Profissionais, descanso após um turno da noite de 12\u00a0h ou mais',
      REST_AFTER_FULL_DAY_SHIFT: 'Profissionais, descanso após 24\u00a0h ou mais',
    },
    settings: {
      APPROVAL_REQUIRED: 'Aprovação do supervisor',
      APPROVING_ROLES: 'Quem pode aprovar',
      OVERLOAD_MULTIPLE: 'Avisos de coberturas, vezes a média',
      OVERLOAD_MINIMUM: 'Avisos de coberturas, permitidas sem aviso',
      CERTIFICATION_WARNING_DAYS: 'Aviso de certificações, dias antes de caducarem',
      COVER_ALERT_WAIT_MINUTES: 'Alerta de que ninguém pode cobrir, minutos de espera',
    },
  },
);

/** A role that may approve, in words: the admins, or a rank. */
export function roleLabel(role: string): string {
  return role === 'ADMIN' ? ACCESS_ROLE_LABELS().ADMIN : inWords(RANK_LABELS(), role);
}

export function decimal(value: number): string {
  return language() === 'pt' ? String(value).replace('.', ',') : String(value);
}
