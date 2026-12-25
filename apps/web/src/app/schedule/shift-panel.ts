import {
  ChangeDetectionStrategy,
  Component,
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
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { finalize } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { CandidateChecks, CandidateQuestion, candidateQuestion } from './candidate-checks';
import { longDay, todayInLisbon } from './iso-week';
import { LICENCE_CLASSES, LicenceClass, PresenceStatus, ROLE_LABELS, SLOT_ROLES, SlotRole } from './piquete';
import { ScheduleDirectory } from './schedule-directory';
import { ScheduleDraftService } from './schedule-draft.service';
import { scheduleDialogConfig } from './schedule-dialogs';
import { SwapDialog } from './swap-dialog';
import { DraftShift, licenceOf, onTasOf, tasOf } from './schedule-model';
import {
  Candidate,
  MINUTES_IN_DAY,
  RoleState,
  candidates,
  endAfter,
  parseTime,
  rangeLabel,
  readNeeded,
  roleState,
  rolesOf,
  tasError,
  timeLabel,
} from './schedule-rules';
import { RegisterExtension } from '../extra-hours/register-extension';
import { TimeField, WHOLE_HOURS, endHours, endLabel } from './time-field';

// Number of candidates to show before the "Show all" button appears
const NUM_CANDIDATES = 3;

/** Why a member the worker refused is listed under "Can't come during this shift", by rule (RF22, SCRUM-161). */
function cantComeReason(rule: string, licence: LicenceClass | null): string | null {
  switch (rule) {
    case 'RN03':
      return licence
        ? `No valid class ${licence} driving licence on the day of this shift.`
        : 'No valid driving licence of the class this vehicle needs on the day of this shift.';
    case 'RN08':
      return 'Past the active-roster age limit.';
    default:
      return null;
  }
}

// The refusals listed under "Can't come during this shift": unavailable then (RN06), or not allowed to (RN03, RN08)
const CANT_COME_RULES = ['RN03', 'RN06', 'RN08'];

export type PresenceDecision = 'COMING' | 'CANNOT_COME';

interface PresenceResponse {
  slotId: string;
  presenceStatus: PresenceStatus;
  slotStatus: string;
  slotFreed: boolean;
}

export interface AssignedPersonView {
  id: string;
  name: string;
  me: boolean; // The person signed in: their row stands out (SCRUM-67)
  slotId?: string;
  presenceStatus?: PresenceStatus | null;
  canSayComing: boolean;
  canSayCannot: boolean;
  canAskSwap: boolean;
}

interface RoleSection {
  role: SlotRole;
  name: string;
  required: number;
  state: RoleState; // Ex: "1 of 1 · Full", "2 of 3 · Needs 1"
  pill: string;
  tas: number; // How many of its people need a valid TAS (0 when "Requires TAS" is off)
  licence: LicenceClass | null; // For the Driver role, the licence class it needs (SCRUM-161); null when none is
  error: string | null; // A Needed or With TAS number that can't be taken, as the supervisor typed it
  groups: SlotGroupView[];
}

/**
 * The role's slots that require TAS, or the others (SCRUM-168): who is on them and who can take them. A role with no
 * TAS has one group and no title.
 */
interface SlotGroupView {
  requiresTas: boolean;
  title: string | null; // "With TAS" or "Without TAS" when the role has both, or only slots with TAS
  label: string; // "Driver" or "Driver with TAS", for the buttons' names
  pill: string | null;
  state: RoleState;
  people: AssignedPersonView[];
  check: 'checking' | 'done' | 'failed'; // The eligibility worker's answer about who can take the group
  shown: Candidate[];
  hidden: number;
}

// The slots of a role that are alike: with TAS or without
interface Group {
  role: SlotRole;
  requiresTas: boolean;
}

function groupKey(group: Group): string {
  return `${group.role}|${group.requiresTas}`;
}

/** 
 * The role's groups: the slots that require TAS, then the others
*/
function groupsOf(shift: DraftShift, role: SlotRole): { requiresTas: boolean; required: number }[] {
  const tas = Math.min(tasOf(shift, role), shift.crew[role]);
  const others = shift.crew[role] - tas;
  return [
    ...(tas > 0 ? [{ requiresTas: true, required: tas }] : []),
    ...(others > 0 || tas === 0 ? [{ requiresTas: false, required: others }] : []),
  ];
}

/**
 * A selected shift side panel component with its date, time, roles, assigned people, and candidates
 */
@Component({
  selector: 'app-shift-panel',
  imports: [MatButton, MatIconButton, TimeField, RegisterExtension],
  templateUrl: './shift-panel.html',
  styleUrl: './shift-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-0 flex-col' },
})
export class ShiftPanel {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  protected readonly auth = inject(AuthService);
  private readonly draft = inject(ScheduleDraftService);
  private readonly directory = inject(ScheduleDirectory);
  private readonly checks = inject(CandidateChecks);
  protected readonly directoryError = this.directory.error; // The members could not be loaded
  private readonly injector = inject(Injector);

  readonly monday = input.required<string>();
  readonly shift = input.required<DraftShift>();
  readonly weekShifts = input.required<DraftShift[]>(); // For who is already on a shift at the same time
  readonly editable = input.required<boolean>();
  readonly note = input<string | null>(null); // For shifts that have already happened

  readonly closed = output<void>();
  readonly deleteRequested = output<void>();
  readonly presenceUpdated = output<void>();

  protected readonly updatingPresenceId = signal<string | null>(null);
  protected readonly presenceError = signal<string | null>(null);
  protected readonly presenceOverrides = signal<Record<string, PresenceStatus>>({});

  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  protected readonly day = computed(() => longDay(this.shift().dutyDate));
  protected readonly time = computed(() => rangeLabel(this.shift().start, this.shift().end));

  // Start and end time input fields values and dropdown options
  protected readonly startShown = computed(() => timeLabel(this.shift().start));
  protected readonly endShown = computed(() => endLabel(this.shift().end));
  protected readonly startOptions = WHOLE_HOURS;
  protected readonly endOptions = computed(() => endHours(this.shift().start));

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

  private readonly expanded = signal<ReadonlySet<string>>(new Set());

  // A Needed or With TAS number the panel can't take, by role, until the box is left
  private readonly typedError = signal<Partial<Record<SlotRole, string>>>({});

  /** The shift needs only one role: its button can't take it off, as a shift keeps at least one role. */
  protected readonly oneRole = computed(() => rolesOf(this.shift().crew).length === 1);

  /** Every role, and whether the shift needs it: the role buttons on top of the panel. */
  protected readonly roleChoices = computed(() => {
    const crew = this.shift().crew;
    return SLOT_ROLES.map((role) => ({
      role,
      name: ROLE_LABELS[role],
      chosen: crew[role] > 0,
      locked: crew[role] > 0 && this.oneRole(),
    }));
  });

  /**
   * What the eligibility worker is asked for each role the shift needs, while it can be changed (SCRUM-171): the
   * shift's times and who is on the week's other shifts. A new question is asked when either changes.
   */
  private readonly questions = computed(() => {
    if (!this.editable()) {
      return new Map<string, CandidateQuestion>();
    }
    const shift = this.shift();
    const week = this.weekShifts();
    return new Map(
      rolesOf(shift.crew).flatMap((role) =>
        groupsOf(shift, role).map(({ requiresTas }) => [
          groupKey({ role, requiresTas }),
          candidateQuestion(shift, role, week, requiresTas),
        ]),
      ),
    );
  });

  /** Only the roles the shift needs get a section. */
  protected readonly sections = computed<RoleSection[]>(() => {
    const shift = this.shift();
    const currentMemberId = this.auth.session()?.memberId ?? null;
    const isSupervisor = this.auth.isSupervisor();
    const overrides = this.presenceOverrides();

    return rolesOf(shift.crew).map((role) => {
      const required = shift.crew[role];
      const tas = tasOf(shift, role);
      const people: AssignedPersonView[] = shift.assigned[role].map((id, index) => {
        const matchingSlot = shift.slots.find((slot) => slot.role === role && slot.memberId === id);
        const key = matchingSlot?.id ?? `${shift.id}-${role}-${index}`;
        const presenceStatus = overrides[key] ?? matchingSlot?.presenceStatus ?? null;
        const mayAnswer = Boolean(matchingSlot?.id) && (isSupervisor || id === currentMemberId);
        const closed = presenceStatus === 'CANNOT_COME' || presenceStatus === 'NO_ANSWER';
        return {
          id,
          name: this.nameOf(shift, id),
          me: id === currentMemberId,
          slotId: matchingSlot?.id,
          presenceStatus,
          canSayComing: mayAnswer && presenceStatus !== 'COMING' && !closed,
          canSayCannot: mayAnswer && !closed,
          canAskSwap:
            id === currentMemberId &&
            !this.editable() &&
            Boolean(matchingSlot?.id) &&
            shift.dutyDate >= todayInLisbon(),
        };
      });
      const state = roleState(required, people.length);
      const onTas = onTasOf(shift, role);
      const split = tas > 0;
      const groups = groupsOf(shift, role).map(({ requiresTas, required: groupRequired }) => {
        const key = groupKey({ role, requiresTas });
        const question = this.questions().get(key);
        const check = question ? this.checks.checks()[question.key] : undefined;
        const eligible = new Set(
          check?.state === 'done'
            ? check.answers
                .filter((answer) => answer.result === 'ELIGIBLE')
                .map((answer) => answer.memberId)
            : [],
        );
        const all = candidates(shift, role, this.directory.members(), this.weekShifts(), eligible);
        const shown = this.expanded().has(key) ? all : all.slice(0, NUM_CANDIDATES);
        const groupPeople = people.filter((person) => onTas.includes(person.id) === requiresTas);
        const groupState = roleState(groupRequired, groupPeople.length);
        const tasTitle = requiresTas ? 'With TAS' : 'Without TAS';
        return {
          requiresTas,
          title: split ? tasTitle : null,
          label: requiresTas ? `${ROLE_LABELS[role]} with TAS` : ROLE_LABELS[role],
          pill: split ? pill(groupState, groupRequired, groupPeople.length) : null,
          state: groupState,
          people: groupPeople,
          check: check?.state ?? 'checking',
          shown,
          hidden: all.length - shown.length,
        };
      });
      return {
        role,
        name: ROLE_LABELS[role],
        required,
        state,
        pill: pill(state, required, people.length),
        tas,
        licence: role === 'DRIVER' ? licenceOf(shift) : null,
        error: this.typedError()[role] ?? null,
        groups,
      };
    });
  });

  /**
   * Who the worker found can't come for some or all of the shift's time (RN06, from "When I can't"), or can't take
   * it: no valid licence of the class the Driver role needs (RN03) or past the age limit (RN08), with the rule's
   * sentence (RF22, SCRUM-161).
   */
  protected readonly cantCome = computed(() => {
    const licence = licenceOf(this.shift());
    const reasons = new Map<string, Set<string>>();
    for (const question of this.questions().values()) {
      const check = this.checks.checks()[question.key];
      if (check?.state === 'done') {
        check.answers
          .filter((answer) => answer.rules.some((rule) => CANT_COME_RULES.includes(rule)))
          .forEach((answer) => {
            const theirs = reasons.get(answer.memberId) ?? new Set<string>();
            answer.rules
              .map((rule) => cantComeReason(rule, licence))
              .forEach((reason) => reason && theirs.add(reason));
            reasons.set(answer.memberId, theirs);
          });
      }
    }
    return [...reasons]
      .map(([id, theirs]) => ({ id, name: this.directory.name(id), reason: [...theirs].join(' ') }))
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  protected readonly licenceClasses = LICENCE_CLASSES;

  /**
   * Returns the name of a member, either from the directory or from the shift's slots
   */
  private nameOf(shift: DraftShift, id: string): string {
    return (
      this.directory.members().find((member) => member.id === id)?.name ??
      shift.slots.find((slot) => slot.memberId === id)?.memberName ??
      this.directory.name(id)
    );
  }

  constructor() {
    // Each question goes to the worker once
    effect(() => {
      const questions = [...this.questions().values()];
      untracked(() => questions.forEach((question) => this.checks.ask(question)));
    });

    // A newly selected shift starts with short candidate lists and takes the focus, so the panel is read from its top.
    const shiftId = computed(() => this.shift().id);
    effect(() => {
      shiftId();
      untracked(() => {
        this.expanded.set(new Set());
        this.typedError.set({});
        this.presenceError.set(null);
        afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
      });
    });
  }

  protected askSwap(person: AssignedPersonView): void {
    if (!person.slotId) {
      return;
    }
    this.dialog.open(SwapDialog, scheduleDialogConfig({ kind: 'ask', slotId: person.slotId }, 'dialog'));
  }

  protected confirmPresence(person: AssignedPersonView, decision: PresenceDecision): void {
    if (!person.slotId || this.updatingPresenceId() === person.slotId) {
      return;
    }
    this.presenceError.set(null);
    this.updatingPresenceId.set(person.slotId);

    this.http
      .post<PresenceResponse>(`/api/v1/slots/${person.slotId}/presence`, { decision })
      .pipe(finalize(() => this.updatingPresenceId.set(null)))
      .subscribe({
        next: (res) => {
          this.presenceOverrides.update((prev) => ({
            ...prev,
            [person.slotId!]: res.presenceStatus,
          }));
          this.presenceUpdated.emit();
        },
        error: (failure: HttpErrorResponse) => {
          this.presenceError.set(
            failure.status === 403 ? 'Only the member on this shift can confirm it.' : 'Could not update shift confirmation.',
          );
        },
      });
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
    const error = tasOf(this.shift(), role) > 0 ? tasError(count, tasOf(this.shift(), role)) : null;
    this.showError(role, error);
    if (!error) {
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
    const error = tasError(this.shift().crew[role], Number(digits));
    this.showError(role, error);
    if (!error) {
      this.draft.setTas(this.monday(), this.shift().id, role, Number(digits));
    }
  }

  /** Puts the number with TAS back in a box left with one the panel couldn't take. */
  protected showTas(role: SlotRole, field: HTMLInputElement): void {
    field.value = String(tasOf(this.shift(), role));
    this.showError(role, null);
  }

  private showError(role: SlotRole, error: string | null): void {
    this.typedError.update((errors) => ({ ...errors, [role]: error ?? undefined }));
  }

  protected assign(role: SlotRole, memberId: string, requiresTas = false): void {
    this.draft.assign(this.monday(), this.shift().id, role, memberId, requiresTas);
  }

  protected unassign(role: SlotRole, memberId: string): void {
    this.draft.unassign(this.monday(), this.shift().id, role, memberId);
  }

  /** Asks the worker again about a group whose check failed. */
  protected checkAgain(role: SlotRole, requiresTas = false): void {
    const question = this.questions().get(groupKey({ role, requiresTas }));
    if (question) {
      this.checks.retry(question);
    }
  }

  protected showAll(role: SlotRole, requiresTas = false): void {
    this.expanded.update((keys) => new Set([...keys, groupKey({ role, requiresTas })]));
  }
}

function pill(state: RoleState, required: number, assigned: number): string {
  return state === 'full'
    ? `${assigned} of ${required} · Full`
    : `${assigned} of ${required} · Needs ${required - assigned}`;
}
