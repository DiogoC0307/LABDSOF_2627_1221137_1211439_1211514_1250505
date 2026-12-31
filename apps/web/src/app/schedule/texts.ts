import { texts } from '../shared/language';
import { SlotRole } from './piquete';

/** The Schedule page: its views, the fire risk, the week and the week selector. */
export const SCHEDULE = texts(
  {
    title: 'Schedule',
    views: 'Schedule view',
    mine: 'My Shifts',
    week: 'Weekly Schedule',

    risk: (level: string, rcm: number) => `Fire risk today: ${level} (${rcm})`,
    riskLevels: { 1: 'low', 2: 'moderate', 3: 'high', 4: 'very high', 5: 'maximum' } as Record<number, string>,
    riskIsOld: (age: string) =>
      `IPMA last updated this ${age} ago, so it may be out of date and the risk may be higher now. The schedule is unchanged.`,
    lessThanAnHour: 'less than 1 h',

    previousWeek: 'Previous week',
    nextWeek: 'Next week',
    chooseWeek: 'Choose week',
    calendar: 'Choose a week',
    previousMonth: 'Previous month',
    nextMonth: 'Next month',
    weekOf: (range: string, days: string) => `Week of ${range}: ${days}`,
    goToThisWeek: 'Go to this week',

    goToDay: 'Go to a day',
    dayStates: { none: 'no shifts', full: 'full', short: 'needs people' },
    daysOfWeek: 'Days of the week',
    todayIs: (weekday: string, day: number) => `Today, ${weekday} ${day}`,
    today: 'Today',
    thisWeek: 'This week',
    needAnswer: 'Need your answer',
    earlierDays: 'Earlier days',
    hideEarlier: 'Hide earlier days',
    showDay: (day: string) => `Show ${day}`,
    showDays: (count: number) => `Show ${count} earlier days`,
    noShiftsYet: 'No shifts yet.',
    noneInPast: 'There were no shifts in this week.',
    nonePublished: 'No shifts are published for this week yet.',
    addFirst: 'No shifts yet. Add the first one.',
    noneMine: 'You have no shifts this week.',
    otherWeeks: 'The arrows above show other weeks.',
    seeWeek: 'See the weekly schedule',

    addShift: 'Add shift',
    addShiftOn: (day: string) => `Add shift on ${day}`,
    addShiftAt: (range: string, weekday: string) => `Add shift ${range} on ${weekday}`,
    editSchedule: 'Edit schedule',
    stopEditing: 'Stop editing',
    discardChanges: 'Discard changes',
    discard: 'Discard',
    publishing: 'Publishing…',
    publishSchedule: 'Publish schedule',
    publish: 'Publish',
    shiftDetails: 'Shift details',

    notLoadedStatus: 'Not loaded',
    pastWeek: "Past week · can't be changed",
    checkingMembers: 'Publishing · checking members',
    changes: (count: number) => `${count} ${count === 1 ? 'change' : 'changes'}`,
    notPublished: ' not published',
    draftNotChecked: ' · draft not checked',
    editing: 'Editing · no changes yet',
    noShifts: 'No shifts yet',
    published: 'Published',

    alreadyHappened: "This shift has already happened, so it can't be changed.",
    weekIsPublished: 'This week is published. Press "Edit schedule" to make changes.',
    saveFailed:
      'Your latest changes could not be saved. They are kept on this device for now, and saved with your next change.',
    stillChecking:
      'Still checking the members on this week. It is published when the checks finish, unless one finds a ' +
      'conflict; nobody has been told yet. Reload the page in a moment to see it.',
    publishFailed: 'Could not publish the week. Nothing was published; try again.',
    changedWhileChecked: 'The week changed while it was being checked. Nothing was published; publish again.',
    weekNotLoaded: "Could not load the week's schedule.",
    membersNotLoaded: 'Could not load the members.',
    offline: 'You are offline.',
    notAnswering: 'Escala is not answering.',
    lastRoster: 'Showing the last loaded roster.',
    lastRosterAt: (time: string) => `Showing the last loaded roster, last updated at ${time}.`,
    lastRosterOn: (day: string, time: string) => `Showing the last loaded roster, last updated on ${day} at ${time}.`,
  },
  {
    title: 'Escala',
    views: 'Vista da escala',
    mine: 'Os meus turnos',
    week: 'Escala semanal',

    risk: (level, rcm) => `Risco de incêndio hoje: ${level} (${rcm})`,
    riskLevels: { 1: 'reduzido', 2: 'moderado', 3: 'elevado', 4: 'muito elevado', 5: 'máximo' },
    riskIsOld: (age) =>
      `O IPMA atualizou esta informação há ${age}, por isso pode estar desatualizada e o risco pode ser maior agora. ` +
      'A escala não foi alterada.',
    lessThanAnHour: 'menos de 1 h',

    previousWeek: 'Semana anterior',
    nextWeek: 'Semana seguinte',
    chooseWeek: 'Escolher semana',
    calendar: 'Escolher uma semana',
    previousMonth: 'Mês anterior',
    nextMonth: 'Mês seguinte',
    weekOf: (range, days) => `Semana de ${range}: ${days}`,
    goToThisWeek: 'Ir para esta semana',

    goToDay: 'Ir para um dia',
    dayStates: { none: 'sem turnos', full: 'completo', short: 'falta gente' },
    daysOfWeek: 'Dias da semana',
    todayIs: (weekday, day) => `Hoje, ${weekday}, ${day}`,
    today: 'Hoje',
    thisWeek: 'Esta semana',
    needAnswer: 'À espera da tua resposta',
    earlierDays: 'Dias anteriores',
    hideEarlier: 'Esconder dias anteriores',
    showDay: (day) => `Mostrar ${day}`,
    showDays: (count) => `Mostrar ${count} dias anteriores`,
    noShiftsYet: 'Ainda sem turnos.',
    noneInPast: 'Não houve turnos nesta semana.',
    nonePublished: 'Ainda não há turnos publicados para esta semana.',
    addFirst: 'Ainda sem turnos. Adicionar o primeiro.',
    noneMine: 'Não tens turnos esta semana.',
    otherWeeks: 'As setas em cima mostram outras semanas.',
    seeWeek: 'Ver a escala semanal',

    addShift: 'Adicionar turno',
    addShiftOn: (day) => `Adicionar turno: ${day}`,
    addShiftAt: (range, weekday) => `Adicionar turno ${range}, ${weekday}`,
    editSchedule: 'Editar escala',
    stopEditing: 'Parar de editar',
    discardChanges: 'Descartar alterações',
    discard: 'Descartar',
    publishing: 'A publicar…',
    publishSchedule: 'Publicar escala',
    publish: 'Publicar',
    shiftDetails: 'Detalhes do turno',

    notLoadedStatus: 'Não carregada',
    pastWeek: 'Semana passada · não pode ser alterada',
    checkingMembers: 'A publicar · a verificar os membros',
    changes: (count) => `${count} ${count === 1 ? 'alteração' : 'alterações'}`,
    notPublished: ' por publicar',
    draftNotChecked: ' · rascunho não verificado',
    editing: 'A editar · ainda sem alterações',
    noShifts: 'Ainda sem turnos',
    published: 'Publicada',

    alreadyHappened: 'Este turno já aconteceu, por isso não pode ser alterado.',
    weekIsPublished: 'Esta semana está publicada. Para a alterar, usar "Editar escala".',
    saveFailed:
      'Não foi possível guardar as últimas alterações. Por agora ficam neste dispositivo e são guardadas com a próxima alteração.',
    stillChecking:
      'Os membros desta semana ainda estão a ser verificados. A semana é publicada quando a verificação acabar, a não ' +
      'ser que haja um conflito; ainda ninguém foi avisado. Recarregar a página daqui a pouco para ver.',
    publishFailed: 'Não foi possível publicar a semana. Nada foi publicado; tentar de novo.',
    changedWhileChecked: 'A semana mudou enquanto era verificada. Nada foi publicado; publicar de novo.',
    weekNotLoaded: 'Não foi possível carregar a escala da semana.',
    membersNotLoaded: 'Não foi possível carregar os membros.',
    offline: 'Sem ligação à rede.',
    notAnswering: 'A Escala não está a responder.',
    lastRoster: 'Esta é a última escala carregada.',
    lastRosterAt: (time) => `Esta é a última escala carregada, atualizada às ${time}.`,
    lastRosterOn: (day, time) => `Esta é a última escala carregada, atualizada em ${day}, às ${time}.`,
  },
);

/** A shift in a few words, on its card and at the top of its details. */
export const SHIFT = texts(
  {
    new: 'New',
    edited: 'Edited',
    you: 'You',
    youAre: (role: string) => `You · ${role}`,
    withTas: (role: string) => `${role} with TAS`,
    full: 'Full',
    chooseRoles: 'Choose roles',
    noRoles: 'No roles yet',
    needs: (people: string) => `Needs ${people}`,
    people: (assigned: number, required: number) =>
      `${assigned} of ${required} ${required === 1 ? 'firefighter' : 'firefighters'}`,
    comingShort: 'Coming',
    youAreComing: "You said you're coming",
    coming: "I'm coming",
    cannotCome: "I can't come",
    onDay: (day: string) => ` on ${day}`,
  },
  {
    new: 'Novo',
    edited: 'Editado',
    you: 'Tu',
    youAre: (role) => `Tu · ${role}`,
    withTas: (role) => `${role} com TAS`,
    full: 'Completo',
    chooseRoles: 'Escolher funções',
    noRoles: 'Ainda sem funções',
    needs: (people) => `${/^1\b[^,]*$/.test(people) ? 'Falta' : 'Faltam'} ${people}`,
    people: (assigned, required) => `${assigned} de ${required} ${required === 1 ? 'bombeiro' : 'bombeiros'}`,
    comingShort: 'Vens',
    youAreComing: 'Disseste que vens',
    coming: 'Vou',
    cannotCome: 'Não posso vir',
    onDay: (day) => `: ${day}`,
  },
);

/** People missing from a shift, by function: "2 crew members". */
export const MISSING = texts<Record<SlotRole, (count: number) => string>>(
  {
    CREW_CHIEF: (count) => (count === 1 ? '1 crew chief' : `${count} crew chiefs`),
    DRIVER: (count) => (count === 1 ? '1 driver' : `${count} drivers`),
    CREW_MEMBER: (count) => (count === 1 ? '1 crew member' : `${count} crew members`),
  },
  {
    CREW_CHIEF: (count) => (count === 1 ? '1 chefe de equipa' : `${count} chefes de equipa`),
    DRIVER: (count) => (count === 1 ? '1 condutor' : `${count} condutores`),
    CREW_MEMBER: (count) => (count === 1 ? '1 elemento da equipa' : `${count} elementos da equipa`),
  },
);

/** The questions before a shift is deleted or a week published, and the conflicts that stop it. */
export const DIALOGS = texts(
  {
    deleteTitle: 'Delete this shift?',
    takenOff: (people: number) => `The ${people} ${people === 1 ? 'person' : 'people'} on it will be taken off.`,
    afterPublish: 'Members only see this after you publish.',
    keepShift: 'Keep shift',
    deleteShift: 'Delete shift',
    discardTitle: (changes: number) => `Discard ${changes} changes?`,
    discardText: (range: string) => `${range} goes back to what members see now. You can't undo this.`,
    keepEditing: 'Keep editing',
    discard: 'Discard',
    publishTitle: "Publish this week's schedule?",
    publishText: (range: string, changes: number) =>
      `${range} · ${changes} unpublished ${changes === 1 ? 'change' : 'changes'}. Members will see the new shifts and who is on them.`,
    publish: 'Publish',
    weekChanged: 'The week changed while you were editing',
    conflicts: 'The schedule has conflicts',
    nothingPublished:
      'Nothing was published, and your changes are still here. Check who is on each shift now, then publish again.',
    showShift: 'Show shift',
    back: 'Back to the schedule',
    backAndFix: 'Go back and fix',
  },
  {
    deleteTitle: 'Eliminar este turno?',
    takenOff: (people) =>
      people === 1 ? 'A pessoa que está no turno sai dele.' : `As ${people} pessoas que estão no turno saem dele.`,
    afterPublish: 'Os membros só veem isto depois de a escala ser publicada.',
    keepShift: 'Manter turno',
    deleteShift: 'Eliminar turno',
    discardTitle: (changes) => `Descartar ${changes} alterações?`,
    discardText: (range) => `A semana de ${range} volta ao que os membros veem agora. Não é possível anular.`,
    keepEditing: 'Continuar a editar',
    discard: 'Descartar',
    publishTitle: 'Publicar a escala desta semana?',
    publishText: (range, changes) =>
      `${range} · ${changes} ${changes === 1 ? 'alteração' : 'alterações'} por publicar. Os membros vão ver os novos turnos e quem está neles.`,
    publish: 'Publicar',
    weekChanged: 'A semana mudou durante a edição',
    conflicts: 'A escala tem conflitos',
    nothingPublished:
      'Nada foi publicado e as alterações continuam aqui. Verificar quem está agora em cada turno e publicar de novo.',
    showShift: 'Mostrar turno',
    back: 'Voltar à escala',
    backAndFix: 'Voltar e corrigir',
  },
);
