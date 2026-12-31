import { texts } from '../shared/language';

export const UNAVAILABILITY = texts(
  {
    lead: 'Only the dates are kept. Nobody sees why.',
    pickMyself: 'Pick the dates myself',
    form: 'Unavailability',
    wholeDay: 'Leave the times empty for whole days. Lisbon time.',
    save: 'Save',
    savedTitle: "Dates I can't serve",
    remove: 'Remove',
    removePeriod: (days: string, time: string) => `Remove ${days}, ${time}`,
    empty: 'No dates yet.',
    notLoaded: 'Could not load your dates.',
    notRemoved: 'Could not remove the dates.',
    checkDate: 'Check this date.',

    ownWords: 'Say it in your own words',
    freeText: 'Free text',
    // Escala reads messages in Portuguese only
    example: 'não posso sábado de manhã',
    question: "When can't you serve?",
    inPortuguese: 'Write it in Portuguese.',
    send: 'Send',
    reading: 'Reading…',
    nothingFound: 'No dates found in your message. Pick the dates below.',
    notRead: 'Escala could not read your message this time. Your text is still here. Pick the dates below.',
    tooLong: 'This is taking too long. Your text is still here; pick the dates below.',
    isThisRight: 'Is this right?',
    readAutomatically: 'Read automatically',
    dates: 'Dates',
    everyDayHelp: 'The times are for every day. Leave them empty for whole days. Lisbon time.',
    onlyOn: 'Only on (every day if none)',
    confirm: 'Yes, save it',
    changeDates: 'Change dates',
    writeAgain: 'Write again',
    nothingSaved: 'Nothing is saved until you say yes.',
    tooManyMessages: 'You sent 10 messages in the last hour. Try again later, or pick the dates below.',
    notSent: 'Not sent. Try again.',
    notValid: 'Not valid.',
  },
  {
    lead: 'Só as datas ficam guardadas. Ninguém vê o motivo.',
    pickMyself: 'Escolher as datas à mão',
    form: 'Indisponibilidade',
    wholeDay: 'Deixar as horas vazias para dias inteiros. Hora de Lisboa.',
    save: 'Guardar',
    savedTitle: 'Datas em que não posso',
    remove: 'Remover',
    removePeriod: (days, time) => `Remover ${days}, ${time}`,
    empty: 'Ainda sem datas.',
    notLoaded: 'Não foi possível carregar as tuas datas.',
    notRemoved: 'Não foi possível remover as datas.',
    checkDate: 'Verificar esta data.',

    ownWords: 'Dizer por palavras minhas',
    freeText: 'Texto livre',
    example: 'não posso sábado de manhã',
    question: 'Quando não podes?',
    inPortuguese: '', // Said only to who reads the app in English
    send: 'Enviar',
    reading: 'A ler…',
    nothingFound: 'Não há datas na mensagem. Escolher as datas em baixo.',
    notRead: 'A Escala não conseguiu ler a mensagem desta vez. O texto continua aqui. Escolher as datas em baixo.',
    tooLong: 'Está a demorar demasiado. O texto continua aqui; escolher as datas em baixo.',
    isThisRight: 'Está certo?',
    readAutomatically: 'Lido automaticamente',
    dates: 'Datas',
    everyDayHelp: 'As horas são para todos os dias. Deixar vazias para dias inteiros. Hora de Lisboa.',
    onlyOn: 'Só em (todos os dias, se nenhum)',
    confirm: 'Sim, guardar',
    changeDates: 'Alterar datas',
    writeAgain: 'Escrever de novo',
    nothingSaved: 'Nada é guardado antes de confirmar.',
    tooManyMessages: 'Enviaste 10 mensagens na última hora. Tentar mais tarde ou escolher as datas em baixo.',
    notSent: 'Não foi enviado. Tentar de novo.',
    notValid: 'Não é válido.',
  },
);

/** The fields of a period, by hand or from a message. */
export const PART_LABELS = texts(
  { startDate: 'First day', startTime: 'Start time', endDate: 'Last day', endTime: 'End time' },
  { startDate: 'Primeiro dia', startTime: 'Hora de início', endDate: 'Último dia', endTime: 'Hora de fim' },
);

/** What is wrong with the dates of the form, by the API's code. */
export const FORM_ERRORS = texts(
  {
    ends_before_start: 'The end is before the start.',
    in_the_past: 'This period has already ended.',
    too_far_ahead: 'The start is more than 6 months ahead.',
  },
  {
    ends_before_start: 'O fim é antes do início.',
    in_the_past: 'Este período já acabou.',
    too_far_ahead: 'O início é daqui a mais de 6 meses.',
  },
);

export const FORM_REQUIRED = texts(
  { startsAt: 'Choose the first day.', endsAt: 'Choose the last day.' },
  { startsAt: 'Escolher o primeiro dia.', endsAt: 'Escolher o último dia.' },
);

/** What is wrong with a message or with what was read from it, by the API's code. */
export const MESSAGE_ERRORS = texts(
  {
    required: 'Fill in this field.',
    too_long: 'At most 500 characters.',
    ends_before_start: 'The end is before the start.',
    in_the_past: 'This period has already ended.',
    too_far_ahead: 'More than 6 months ahead.',
    no_days: 'No day in these dates matches the weekdays.',
    too_many: 'At most 10 periods.',
    not_deleted: 'That did not work. Try again.',
    not_saved: 'The dates were not saved. Try again.',
  },
  {
    required: 'Preencher este campo.',
    too_long: 'No máximo 500 caracteres.',
    ends_before_start: 'O fim é antes do início.',
    in_the_past: 'Este período já acabou.',
    too_far_ahead: 'Daqui a mais de 6 meses.',
    no_days: 'Nenhum dia nestas datas corresponde aos dias da semana.',
    too_many: 'No máximo 10 períodos.',
    not_deleted: 'Não resultou. Tentar de novo.',
    not_saved: 'As datas não foram guardadas. Tentar de novo.',
  },
);

/** The words of a period (period-words.ts). */
export const PERIODS = texts(
  {
    allDay: 'All day',
    chooseDays: 'Choose the days',
    chooseTimes: 'Choose both times',
    fromTo: (first: string, from: string, last: string, until: string) => `${first} ${from} to ${last} ${until}`,
    nextDay: ' the next day',
    eachDay: ', each day',
    ofYear: (year: string) => ` ${year}`,
    and: ' and ',
    weekdays: [
      'Mondays',
      'Tuesdays',
      'Wednesdays',
      'Thursdays',
      'Fridays',
      'Saturdays',
      'Sundays',
    ],
  },
  {
    allDay: 'Todo o dia',
    chooseDays: 'Escolher os dias',
    chooseTimes: 'Escolher as duas horas',
    fromTo: (first, from, last, until) => `${first} ${from} a ${last} ${until}`,
    nextDay: ' do dia seguinte',
    eachDay: ', cada dia',
    ofYear: (year) => ` de ${year}`,
    and: ' e ',
    weekdays: [
      'segundas-feiras',
      'terças-feiras',
      'quartas-feiras',
      'quintas-feiras',
      'sextas-feiras',
      'sábados',
      'domingos',
    ],
  },
);
