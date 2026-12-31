import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { AuthService } from '../auth/auth.service';
import { RegisterExtension } from '../extra-hours/register-extension';
import { CandidateChecks, CandidateQuestion, candidateQuestion } from './candidate-checks';
import { cantComeReason } from './cant-come-reason';
import { DirectAssignDialog } from './direct-assign-dialog';
import { capitalized } from '../shared/dates';
import { keepFocus } from '../shared/focus';
import { PRESENCE_LABELS, SERVICE_TYPE_LABELS, inWords } from '../shared/labels';
import { Text, language } from '../shared/language';
import { LoadError } from '../shared/load-error';
import { nowEveryMinute } from '../shared/now';
import { PersonCircle } from '../shared/person-circle';
import { COMMON } from '../shared/texts';
import { dayAndMonth, longDay, shortWeekday, todayInLisbon } from './iso-week';
import { PlaceToAnswer, PresenceAnswers, PresenceDecision } from './presence';
import { LICENCE_CLASSES, LicenceClass, ROLE_LABELS, SLOT_ROLES, SlotRole } from './piquete';
import { ScheduleDirectory } from './schedule-directory';
import { ScheduleDraftService } from './schedule-draft.service';
import { scheduleDialogConfig } from './schedule-dialogs';
import { SwapDialog } from './swap-dialog';
import { DraftShift, licenceOf, tasOf } from './schedule-model';
import {
  Candidate,
  MINUTES_IN_DAY,
  ShiftPlace,
  candidates,
  endAfter,
  hasEnded,
  hasStarted,
  isFull,
  parseTime,
  peopleLabel,
  placesOf,
  rangeLabel,
  readNeeded,
  rolesOf,
  stateLabel,
  tasError,
  timeLabel,
} from './schedule-rules';
export type { PresenceDecision } from './presence'; // The notifications list reads it from here (SCRUM-184 part B)
import { PANEL, SHIFT_FORM } from './shift-texts';
import { ShiftTimes, endLabel } from './shift-times';
import { SHIFT } from './texts';

// Number of candidates to show before the "Show all" button appears
const NUM_CANDIDATES = 3;

// Refused only by these, a member is not listed under "can't come": they are never asked for this place (RN01, not on the
// active roster; RN02, no TAS for one that needs it), or the week shows it already (RN05, on another shift then)
const NOT_LISTED = new Set(['RN01', 'RN02', 'RN05']);

/** A place on the shift as a row: who holds it, or nobody yet. */
interface PlaceRow extends ShiftPlace {
  name: string | null; // null: nobody yet
  me: boolean; // The person signed in: their row stands out (SCRUM-67)
  roleName: string; // "Driver" or "Driver with TAS"
  exceptional: string | null; // Why a supervisor assigned them directly, when I may read it (SCRUM-86)
  answer: string | null; // "Coming", "Not answered"; null when the place is not published with this person
  coming: boolean;
  place: PlaceToAnswer | null; // To answer for, by the member or a supervisor
  canSayComing: boolean;
  canSayCannot: boolean;
  canAskSwap: boolean;
  hasActions: boolean; // The supervisor's row opens on what they can do for this person
}

// What a role needs, in "Edit times and places"
interface RoleSection {
  role: SlotRole;
  name: string;
  required: number;
  tas: number; // How many of its people need a valid TAS (0 when "Requires TAS" is off)
  licence: LicenceClass | null; // For the Driver role, the licence class it needs (SCRUM-161); null when none is
  error: string | null; // A Needed or With TAS number that can't be taken, as the supervisor typed it
}

// The places of a role that are alike: with TAS or without (SCRUM-168)
interface Group {
  role: SlotRole;
  requiresTas: boolean;
}

function groupKey(group: Group): string {
  return `${group.role}|${group.requiresTas}`;
}

function groupName(group: Group): string {
  return group.requiresTas ? SHIFT().withTas(ROLE_LABELS()[group.role]) : ROLE_LABELS()[group.role];
}

/**
 * A shift (SCRUM-184): its day, time and crew, one row for each place, with the member's own answers at the bottom.
 *
 * While the supervisor can change it, an open place shows who can take it: under the crew on a computer, in its place
 * on a phone. "Edit times and places" has the times, the roles and how many people each needs.
 */
@Component({
  selector: 'app-shift-panel',
  imports: [
    LoadError,
    MatButton,
    MatIcon,
    MatIconButton,
    NgTemplateOutlet,
    PersonCircle,
    RegisterExtension,
    ShiftTimes,
  ],
  templateUrl: './shift-panel.html',
  styleUrl: './shift-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-0 flex-col' },
})
export class ShiftPanel {
  protected readonly t = PANEL;
  protected readonly common = COMMON;
  protected readonly form = SHIFT_FORM;
  protected readonly words = SHIFT;
  private readonly dialog = inject(MatDialog);
  protected readonly auth = inject(AuthService);
  private readonly draft = inject(ScheduleDraftService);
  private readonly checks = inject(CandidateChecks);
  protected readonly presence = inject(PresenceAnswers);
  private readonly now = nowEveryMinute();
  protected readonly directory = inject(ScheduleDirectory);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly keepFocus = keepFocus();

  readonly monday = input.required<string>();
  readonly shift = input.required<DraftShift>();
  readonly weekShifts = input.required<DraftShift[]>(); // For who is already on a shift at the same time
  readonly editable = input.required<boolean>();
  readonly note = input<string | null>(null); // For shifts that have already happened
  readonly wide = input(true); // Beside the week on a computer, or over it on a phone

  readonly closed = output<void>();
  readonly deleteRequested = output<void>();

  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly offerTitle = viewChild<ElementRef<HTMLElement>>('offerTitle');

  protected readonly day = computed(() => capitalized(longDay(this.shift().dutyDate)));
  protected readonly time = computed(() => rangeLabel(this.shift().start, this.shift().end));
  protected readonly shortDate = computed(
    () => `${shortWeekday(this.shift().dutyDate)}${language() === 'pt' ? ',' : ''} ${dayAndMonth(this.shift().dutyDate)}`,
  ); // "Sat 26 December"
  protected readonly people = computed(() => peopleLabel(this.shift()));
  protected readonly full = computed(() => isFull(this.shift()));
  protected readonly state = computed(() => stateLabel(this.shift()));

  private readonly editPressed = signal(false);
  protected readonly editing = computed(() => this.editPressed() && this.editable());
  protected readonly openRow = signal<string | null>(null); // The person whose actions are shown, by place
  private readonly chosen = signal<Group | null>(null); // The open place pressed

  // A new start keeps the end time; when the end is then at or before the start, it is the next day's.
  protected readonly takeStart = (text: string): string | null => {
    const start = parseTime(text);
    if (start === null || start >= MINUTES_IN_DAY) {
      return null;
    }

    const shift = this.shift();
    if (start !== shift.start) {
      this.draft.setTimes(
        this.monday(),
        shift.id,
        start,
        endAfter(start, shift.end % MINUTES_IN_DAY),
      );
    }
    return timeLabel(start);
  };

  /** An end at or before the start is on the next day: 20:00 to 08:00 is a night shift. */
  protected readonly takeEnd = (text: string): string | null => {
    const time = parseTime(text);
    if (time === null) {
      return null;
    }
    const shift = this.shift();
    const end = endAfter(shift.start, time);
    if (end !== shift.end) {
      this.draft.setTimes(this.monday(), shift.id, shift.start, end);
    }
    return endLabel(end);
  };

  private readonly expanded = signal(false); // All who can come, not only the first

  // A Needed or With TAS number the panel can't take, by role, until the box is left
  private readonly typedError = signal<Partial<Record<SlotRole, Text>>>({});

  /** The shift needs only one role: its button can't take it off, as a shift keeps at least one role. */
  protected readonly oneRole = computed(() => rolesOf(this.shift().crew).length === 1);

  /** Every role, and whether the shift needs it: the role buttons on top of the panel. */
  protected readonly roleChoices = computed(() => {
    const crew = this.shift().crew;
    return SLOT_ROLES.map((role) => ({
      role,
      name: ROLE_LABELS()[role],
      chosen: crew[role] > 0,
      locked: crew[role] > 0 && this.oneRole(),
    }));
  });

  /** Who is on the shift, and the places with nobody yet. */
  protected readonly rows = computed<PlaceRow[]>(() => {
    const shift = this.shift();
    const me = this.auth.session()?.memberId ?? null;
    const isSupervisor = this.auth.isSupervisor();

    return placesOf(shift).map((place) => {
      const { role, memberId } = place;
      const mine = memberId !== null && memberId === me;
      const name = memberId === null ? null : this.nameOf(shift, memberId);
      const slot =
        memberId === null ? undefined : shift.slots.find((each) => each.role === role && each.memberId === memberId);
      const status = slot ? this.presence.statusOf(slot) : null;
      // The API takes an answer for a shift that has ended, and asks for someone to cover it
      const mayAnswer = Boolean(slot?.id) && (isSupervisor || mine) && !hasEnded(shift, this.now());
      const closed = status === 'CANNOT_COME' || status === 'NO_ANSWER';
      const canSayComing = mayAnswer && status !== 'COMING' && !closed;
      const canSayCannot = mayAnswer && !closed;
      return {
        ...place,
        name,
        me: mine,
        roleName: groupName(place),
        exceptional: slot?.exceptionalReason ?? null,
        answer: status ? inWords(PRESENCE_LABELS(), status) : null,
        coming: status === 'COMING',
        place: slot ? { slotId: slot.id, shift: () => `${this.day()}, ${this.time()}`, member: mine ? null : name } : null,
        canSayComing,
        canSayCannot,
        canAskSwap: mine && !this.editable() && Boolean(slot?.id) && !hasStarted(shift, this.now()),
        hasActions: memberId !== null && (this.editable() || (isSupervisor && !mine && canSayCannot)),
      };
    });
  });

  // The place of the person signed in, answered for at the bottom
  protected readonly mine = computed(() => this.rows().find((row) => row.me) ?? null);

  /** The places nobody took: the API gives them only to a supervisor, once they were alerted (SCRUM-86). */
  protected readonly nobodyTook = computed(() =>
    this.shift()
      .slots.filter((slot) => slot.alertedCoverRequestId && !hasStarted(this.shift(), this.now()))
      .map((slot) => ({
        coverRequestId: slot.alertedCoverRequestId!,
        roleName: groupName({ role: slot.role as SlotRole, requiresTas: slot.requiresTas ?? false }),
      })),
  );

  // The kinds of place with nobody yet
  private readonly openGroups = computed<Group[]>(() => {
    const open = this.rows().filter((row) => row.memberId === null);
    return open.filter((row, index) => open.findIndex((each) => groupKey(each) === groupKey(row)) === index);
  });

  /** The place being filled: the one pressed; on a computer, the first open one until another is. */
  protected readonly filling = computed(() => {
    if (!this.editable() || this.editing()) {
      return null;
    }
    const chosen = this.chosen();
    const open = this.openGroups();
    const still = open.find((group) => chosen !== null && groupKey(group) === groupKey(chosen));
    return still ?? (this.wide() ? (open[0] ?? null) : null);
  });

  // On a phone the candidates take the place of the crew
  protected readonly onlyCandidates = computed(() => !this.wide() && this.filling() !== null);

  /**
   * What the eligibility worker is asked about each kind of open place, while the shift can be changed (SCRUM-171): the
   * shift's times and who is on the week's other shifts. A new question is asked when either changes.
   */
  private readonly questions = computed(() => {
    if (!this.editable()) {
      return new Map<string, CandidateQuestion>();
    }
    return new Map(
      this.openGroups().map((group) => [
        groupKey(group),
        candidateQuestion(this.shift(), group.role, this.weekShifts(), group.requiresTas),
      ]),
    );
  });

  /** Who can take the place being filled, as the worker answered. */
  protected readonly offer = computed(() => {
    const group = this.filling();
    if (!group) {
      return null;
    }
    const question = this.questions().get(groupKey(group));
    const check = question ? this.checks.checks()[question.key] : undefined;
    const eligible = new Set(
      check?.state === 'done'
        ? check.answers.filter((answer) => answer.result === 'ELIGIBLE').map((answer) => answer.memberId)
        : [],
    );
    const all = candidates(this.shift(), group.role, this.directory.members(), this.weekShifts(), eligible);
    const shown = this.expanded() ? all : all.slice(0, NUM_CANDIDATES);
    return {
      ...group,
      name: groupName(group),
      title: PANEL().addA(`${groupName(group).charAt(0).toLowerCase()}${groupName(group).slice(1)}`),
      check: this.directory.loaded() ? (check?.state ?? 'checking') : 'checking', // Without the members nobody is free
      count: all.length,
      shown: shown.map((candidate: Candidate) => ({
        ...candidate,
        serviceType: candidate.member.serviceType ? inWords(SERVICE_TYPE_LABELS(), candidate.member.serviceType) : null,
      })),
      hidden: all.length - shown.length,
      // Whom the worker could not check: they may be free (SCRUM-182)
      notChecked:
        check?.state === 'done'
          ? check.answers.filter(({ result }) => result === 'NOT_CHECKED').map(({ memberId }) => this.directory.name(memberId))
          : [],
    };
  });

  /** What each role the shift needs asks for, in "Edit times and places". */
  protected readonly sections = computed<RoleSection[]>(() => {
    const shift = this.shift();
    return rolesOf(shift.crew).map((role) => ({
      role,
      name: ROLE_LABELS()[role],
      required: shift.crew[role],
      tas: tasOf(shift, role),
      licence: role === 'DRIVER' ? licenceOf(shift) : null,
      error: this.typedError()[role]?.() ?? null,
    }));
  });

  protected readonly isPast = computed(() => this.shift().dutyDate < todayInLisbon());
  protected readonly licence = computed(() => licenceOf(this.shift()));

  /**
   * Who the worker found can't come for some or all of the shift's time (RN06, from "When I can't"), or can't take
   * it, with the sentence of every rule they break (RF22, SCRUM-161, SCRUM-182).
   */
  protected readonly cantCome = computed(() => {
    const group = this.filling();
    const question = group ? this.questions().get(groupKey(group)) : undefined;
    const check = question ? this.checks.checks()[question.key] : undefined;
    if (check?.state !== 'done' || !this.directory.loaded()) {
      return [];
    }
    return check.answers
      .filter((answer) => answer.rules.some((rule) => !NOT_LISTED.has(rule)))
      .map((answer) => ({
        id: answer.memberId,
        name: this.directory.name(answer.memberId),
        reason: answer.rules.map((rule) => cantComeReason(rule, this.licence())).join(' '),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  protected readonly licenceClasses = LICENCE_CLASSES;

  /**
   * Returns the name of a member, either from the directory or from the shift's slots; "" until the members are here, as
   * on the shift's card
   */
  private nameOf(shift: DraftShift, id: string): string {
    return (
      this.directory.members().find((member) => member.id === id)?.name ??
      shift.slots.find((slot) => slot.memberId === id)?.memberName ??
      (this.directory.loaded() || this.directory.error() ? this.directory.name(id) : '')
    );
  }

  constructor() {
    // Each question goes to the worker once
    effect(() => {
      const questions = [...this.questions().values()];
      untracked(() => questions.forEach((question) => this.checks.ask(question)));
    });

    // The answer is given and its button is gone: on to what else can be done for the same person. The title when the place
    // was given up, as nothing is left to do for them
    this.presence.answered.pipe(takeUntilDestroyed()).subscribe(() => {
      const next = this.presence.said().gaveUp ? [] : ['.row-actions button', '.actions button'];
      this.keepFocus(...next, 'h2');
    });

    // A newly selected shift starts with short candidate lists and takes the focus, so the panel is read from its top.
    const shiftId = computed(() => this.shift().id);
    effect(() => {
      shiftId();
      untracked(() => {
        this.editPressed.set(false);
        this.typedError.set({});
        this.presence.clear();
        this.showCrew();
      });
    });
  }

  protected askSwap(row: PlaceRow): void {
    if (row.place) {
      const { role, requiresTas } = row;
      const day = this.shift().dutyDate;
      const time = this.time();
      const shift = () => `${groupName({ role, requiresTas })}, ${longDay(day)}, ${time}`;
      this.dialog.open(SwapDialog, scheduleDialogConfig({ kind: 'ask', slotId: row.place.slotId, shift }, 'dialog'));
    }
  }

  protected assignDirectly(coverRequestId: string, roleName: string): void {
    const place = () => `${roleName}, ${this.day()}, ${this.time()}`;
    this.dialog
      .open(DirectAssignDialog, scheduleDialogConfig({ coverRequestId, place }, 'dialog'))
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.keepFocus('h2')); // Once assigned, its button is gone
  }

  protected answer(row: PlaceRow, decision: PresenceDecision): void {
    if (row.place) {
      this.presence.answer(row.place, decision);
    }
  }

  /** Why the last answer for this person was not sent. */
  protected failedFor(row: PlaceRow): string | null {
    const failed = this.presence.failed();
    return failed && failed.slotId === row.place?.slotId ? failed.message() : null;
  }

  protected isFilling(row: PlaceRow): boolean {
    const filling = this.filling();
    return filling !== null && groupKey(filling) === groupKey(row);
  }

  /** Shows what can be done for a person on the shift, or hides it. */
  protected toggleRow(row: PlaceRow): void {
    this.openRow.update((key) => (key === row.key ? null : row.key));
  }

  /** The people for an open place: under the crew on a computer, in the place of the crew on a phone. */
  protected fill(row: PlaceRow): void {
    this.chosen.set({ role: row.role, requiresTas: row.requiresTas });
    this.expanded.set(false);
    if (this.wide()) {
      afterNextRender(() => this.offerTitle()?.nativeElement.focus(), { injector: this.injector });
    } else {
      this.focusHeading();
    }
  }

  protected edit(): void {
    this.editPressed.set(true);
    this.focusHeading();
  }

  /** Back to the crew, from "Edit times and places" or from the people for a place. */
  protected showCrew(): void {
    this.editPressed.set(false);
    this.chosen.set(null);
    this.openRow.set(null);
    this.expanded.set(false);
    this.focusHeading();
  }

  // What is shown changed: it is read from its title
  private focusHeading(): void {
    afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
  }

  /** Adds a role the shift needs, for 1 person, or takes it off with the people assigned to it (not its only role). */
  protected toggleRole(role: SlotRole): void {
    const crew = this.shift().crew;
    if (crew[role] > 0 && this.oneRole()) {
      return;
    }
    const count = crew[role] > 0 ? 0 : 1;
    this.draft.setNeeded(this.monday(), this.shift().id, role, count);
  }

  /**
   * Digits only, 1 to 20. An empty box or 0 changes nothing, so the role stays while its number is rewritten; the
   * role's button takes it off the shift.
   */
  protected setNeeded(role: SlotRole, field: HTMLInputElement): void {
    const { shown, count } = readNeeded(field.value);
    field.value = shown;
    if (count === 0) {
      return;
    }
    // Fewer than the people who need a TAS is not taken: the error says so until the box is left (SCRUM-168)
    const withTas = tasOf(this.shift(), role);
    const wrong = withTas > 0 && tasError(count, withTas) !== null;
    this.showError(role, wrong ? () => tasError(count, withTas) ?? '' : null);
    if (!wrong) {
      this.draft.setNeeded(this.monday(), this.shift().id, role, count);
    }
  }

  /** Puts the count back in a box left empty, at 0 or below the number with TAS. */
  protected showNeeded(role: SlotRole, field: HTMLInputElement): void {
    field.value = String(this.shift().crew[role]);
    this.showError(role, null);
  }

  /** The licence class the Driver role needs; "" is "Not required" (SCRUM-161). */
  protected setLicence(value: string): void {
    const licence = (LICENCE_CLASSES as readonly string[]).includes(value) ? (value as LicenceClass) : null;
    if (licence !== licenceOf(this.shift())) {
      this.draft.setLicence(this.monday(), this.shift().id, licence);
    }
  }

  /** "Requires TAS" on: every person of the role needs one, the usual ambulance crew; off: none do (SCRUM-168). */
  protected toggleTas(role: SlotRole, on: boolean): void {
    this.showError(role, null);
    this.draft.setTas(this.monday(), this.shift().id, role, on ? this.shift().crew[role] : 0);
  }

  /** 1 to the number needed is taken; 0 or more is not, and the error says why until the box is left. */
  protected setTas(role: SlotRole, field: HTMLInputElement): void {
    const digits = field.value.replace(/\D/g, '').slice(0, 2);
    field.value = digits;
    const needed = this.shift().crew[role];
    const withTas = Number(digits);
    const wrong = tasError(needed, withTas) !== null;
    this.showError(role, wrong ? () => tasError(needed, withTas) ?? '' : null);
    if (!wrong) {
      this.draft.setTas(this.monday(), this.shift().id, role, withTas);
    }
  }

  /** Puts the number with TAS back in a box left with one the panel couldn't take. */
  protected showTas(role: SlotRole, field: HTMLInputElement): void {
    field.value = String(tasOf(this.shift(), role));
    this.showError(role, null);
  }

  private showError(role: SlotRole, error: Text | null): void {
    this.typedError.update((errors) => ({ ...errors, [role]: error ?? undefined }));
  }

  protected assign(group: Group, memberId: string): void {
    this.draft.assign(this.monday(), this.shift().id, group.role, memberId, group.requiresTas);
    this.showCrew();
  }

  protected unassign(row: PlaceRow): void {
    if (row.memberId !== null) {
      this.draft.unassign(this.monday(), this.shift().id, row.role, row.memberId);
      this.showCrew();
    }
  }

  protected loadMembers(): void {
    this.directory.load();
    this.focusHeading();
  }

  /** Asks the worker again about a place whose check failed. */
  protected checkAgain(group: Group): void {
    const question = this.questions().get(groupKey(group));
    if (question) {
      this.checks.retry(question);
      this.keepFocus('#offer-title');
    }
  }

  protected showAll(): void {
    this.expanded.set(true);
    this.keepFocus(`.candidate:nth-child(${NUM_CANDIDATES + 1}) button`, '#offer-title'); // The first that was not shown
  }
}
