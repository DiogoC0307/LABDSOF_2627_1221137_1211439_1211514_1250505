import { texts } from '../shared/language';
import { ExtraHoursKind, ExtraHoursStatus } from './extra-hours.service';

/** The words of the Extra hours page (SCRUM-84). */

export const KIND_LABELS = texts<Readonly<Record<ExtraHoursKind, string>>>(
  { EXTENSION: 'Shift extension', CALL_OUT: 'Off-hours call-out' },
  { EXTENSION: 'Prolongamento do turno', CALL_OUT: 'Chamada fora do horário' },
);

export const STATUS_LABELS = texts<Readonly<Record<ExtraHoursStatus, string>>>(
  {
    IN_PROGRESS: 'In progress',
    WAITING: 'Waiting for approval',
    APPROVED: 'Approved',
    REJECTED: 'Rejected',
    CONTESTED: 'Contested, waiting for approval',
    REJECTED_AGAIN: 'Rejected again',
  },
  {
    IN_PROGRESS: 'A decorrer',
    WAITING: 'À espera de aprovação',
    APPROVED: 'Aprovado',
    REJECTED: 'Rejeitado',
    CONTESTED: 'Contestado, à espera de aprovação',
    REJECTED_AGAIN: 'Rejeitado de novo',
  },
);

export const EXTRA_HOURS = texts(
  {
    onlyProfessionals: 'Only professionals register extra hours.',
    serviceTypeNotLoaded: 'Could not check if you register extra hours.',

    toDecide: 'To decide',
    nothingToDecide: 'Nothing waiting for you.',
    recentlyDecided: 'Recently decided',
    reviewsNotLoaded: 'Could not load the extra hours to decide.',
    weekHours: 'Extra hours of the week',
    overLimit: (name: string) =>
      `Approving it puts ${name} above the weekly limit of extra hours. You can still approve it.`,
    weekSum: (approved: string, now: string, total: string) => `${approved} approved + ${now} now = ${total}`,
    weekLimit: (hours: number) => `The limit is ${hours}\u00a0h.`,
    approve: 'Approve',
    reject: 'Reject',
    reasonForRejecting: 'Reason for rejecting',
    secondRejection: 'This is the second rejection, so it will be final.',
    approvedOf: (name: string) => `Approved: ${name}.`,
    rejectedOf: (name: string) => `Rejected: ${name}.`,

    mine: 'My extra hours',
    registerCallOut: 'Register call-out',
    registerExtension: 'Register extension',
    howToExtend: 'To extend a shift, open the shift in My Shifts and choose "Register extension".',
    noneYet: 'Nothing registered yet.',
    mineNotLoaded: 'Could not load your extra hours.',
    registered: (status: string) => `Registered: ${status}.`,
    sent: (status: string) => `Sent: ${status}.`,
    extensionRegistered: 'Extension registered. Follow it in Extra hours.',
    finalRejection:
      'Rejected again. This is final in Escala. To contest it again, speak to your commander in person.',
    addEnd: 'Add end',
    contest: 'Contest',
    whyContest: 'Why do you not agree? You can contest it once.',

    yourShift: (when: string) => `Your shift: ${when}.`,
    startsAfterShift: 'The extension starts when the shift ended.',
    ongoing: 'It is still going on',
    ongoingHelp: 'Add the end when it is over. The supervisors are asked only then.',
    started: 'Started',
    ended: 'Ended',
    day: 'Day',
    time: 'Time',
    reason: 'Reason',
    register: 'Register',

    since: (when: string) => `Since ${when}`,
    afterShift: (when: string) => `After the shift ${when}`,
    reasonIs: (reason: string) => `Reason: ${reason}`,
    rejectedBecause: (reason: string) => `Rejected: ${reason}`,
    contestedBecause: (comment: string) => `Contested: ${comment}`,
    rejectedAgainBecause: (reason: string) => `Rejected again: ${reason}`,

    notValid: 'Not valid.',
  },
  {
    onlyProfessionals: 'Só os profissionais registam horas extra.',
    serviceTypeNotLoaded: 'Não foi possível verificar se registas horas extra.',

    toDecide: 'Por decidir',
    nothingToDecide: 'Nada à espera de decisão.',
    recentlyDecided: 'Decididos há pouco',
    reviewsNotLoaded: 'Não foi possível carregar as horas extra por decidir.',
    weekHours: 'Horas extra da semana',
    overLimit: (name) =>
      `Com esta aprovação, ${name} passa o limite semanal de horas extra. É possível aprovar na mesma.`,
    weekSum: (approved, now, total) => `${approved} aprovadas + ${now} agora = ${total}`,
    weekLimit: (hours) => `O limite é ${hours}\u00a0h.`,
    approve: 'Aprovar',
    reject: 'Rejeitar',
    reasonForRejecting: 'Motivo da rejeição',
    secondRejection: 'Esta é a segunda rejeição, por isso será definitiva.',
    approvedOf: (name) => `Aprovado: ${name}.`,
    rejectedOf: (name) => `Rejeitado: ${name}.`,

    mine: 'As minhas horas extra',
    registerCallOut: 'Registar chamada',
    registerExtension: 'Registar prolongamento',
    howToExtend: 'Para prolongar um turno, abrir o turno em Os meus turnos e escolher "Registar prolongamento".',
    noneYet: 'Ainda sem registos.',
    mineNotLoaded: 'Não foi possível carregar as tuas horas extra.',
    registered: (status) => `Registado: ${status}.`,
    sent: (status) => `Enviado: ${status}.`,
    extensionRegistered: 'Prolongamento registado. Pode ser seguido em Horas extra.',
    finalRejection:
      'Rejeitado de novo. A decisão é definitiva na Escala. Para voltar a contestar, falar com o comandante em pessoa.',
    addEnd: 'Indicar o fim',
    contest: 'Contestar',
    whyContest: 'Porque não concordas? Só é possível contestar uma vez.',

    yourShift: (when) => `O teu turno: ${when}.`,
    startsAfterShift: 'O prolongamento começa quando o turno acabou.',
    ongoing: 'Ainda está a decorrer',
    ongoingHelp: 'Indicar o fim quando acabar. Só então é pedida a aprovação aos supervisores.',
    started: 'Início',
    ended: 'Fim',
    day: 'Dia',
    time: 'Hora',
    reason: 'Motivo',
    register: 'Registar',

    since: (when) => `Desde ${when}`,
    afterShift: (when) => `Depois do turno ${when}`,
    reasonIs: (reason) => `Motivo: ${reason}`,
    rejectedBecause: (reason) => `Rejeitado: ${reason}`,
    contestedBecause: (comment) => `Contestado: ${comment}`,
    rejectedAgainBecause: (reason) => `Rejeitado de novo: ${reason}`,

    notValid: 'Não é válido.',
  },
);

/** What is wrong with one field, by its name and the API's code. */
export const FIELD_ERRORS = texts(
  {
    'reason required': 'Write a reason.',
    'comment required': 'Write a comment.',
    'startsAt required': 'Fill in the day and time it started.',
    'endsAt required': 'Fill in the day and time it ended.',
    'startsAt in_the_future': 'The start is in the future.',
    'endsAt in_the_future': 'The end is in the future.',
  },
  {
    'reason required': 'Escrever um motivo.',
    'comment required': 'Escrever um comentário.',
    'startsAt required': 'Indicar o dia e a hora do início.',
    'endsAt required': 'Indicar o dia e a hora do fim.',
    'startsAt in_the_future': 'O início está no futuro.',
    'endsAt in_the_future': 'O fim está no futuro.',
  },
);

/** Why it is refused, by the API's code. */
export const ERRORS = texts(
  {
    too_long: 'Use 500 characters at most.',
    ends_before_start: 'The end must be after the start.',
    over_24_hours: 'It can last 24 hours at most.',
    too_old: 'It started more than 30 days ago, so it can no longer be registered.',
    overlaps_shift: 'You had a shift at that time.',
    overlaps_request: 'You already registered this time.',
    unknown_shift: 'This shift is no longer yours.',
    shift_not_ended: 'This shift has not ended yet.',
    cannot_contest: 'It was already contested or decided.',
    time_taken: "You registered this time again, so this one can't be contested.",
    not_in_progress: 'It already has an end.',
    not_waiting: 'Someone already decided it, or it changed. The list is up to date now.',
  },
  {
    too_long: 'Usar no máximo 500 caracteres.',
    ends_before_start: 'O fim tem de ser depois do início.',
    over_24_hours: 'Pode durar no máximo 24 horas.',
    too_old: 'Começou há mais de 30 dias, por isso já não pode ser registado.',
    overlaps_shift: 'Tinhas um turno a essa hora.',
    overlaps_request: 'Já registaste este período.',
    unknown_shift: 'Este turno já não é teu.',
    shift_not_ended: 'Este turno ainda não acabou.',
    cannot_contest: 'Já foi contestado ou decidido.',
    time_taken: 'Registaste este período outra vez, por isso este já não pode ser contestado.',
    not_in_progress: 'Já tem um fim.',
    not_waiting: 'Alguém já decidiu, ou houve uma alteração. A lista já está atualizada.',
  },
);
