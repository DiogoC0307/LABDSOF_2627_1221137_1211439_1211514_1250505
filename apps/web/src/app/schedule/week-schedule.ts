import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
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
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { NgTemplateOutlet } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { Observable, Subscription, forkJoin, map, of } from 'rxjs';
import { AuthService, LAST_PIQUETES_KEY } from '../auth/auth.service';
import { addDays, isoWeek, longDay, mondayOf, shortDay, todayInLisbon, weekDays } from './iso-week';
import { Piquete, ROLE_LABELS, SLOT_ROLES } from './piquete';
import { RosterChanges } from './roster-changes';
import { formatLisbon, formatLisbonClock } from '../unavailability/lisbon-time';
import {
  ConflictsData,
  ConflictsDialog,
  DeleteShiftData,
  DeleteShiftDialog,
  PublishData,
  PublishDialog,
  conflictsDialogConfig,
  scheduleDialogConfig,
} from './schedule-dialogs';
import { ScheduleDirectory } from './schedule-directory';
import { SavedDraft, ScheduleDraftApi } from './schedule-draft-api';
import { ScheduleDraftService } from './schedule-draft.service';
import {
  PublicationConflict,
  SchedulePublisher,
  conflictLines,
  publicationRequest,
} from './schedule-publication';
import { DraftShift, onTasOf } from './schedule-model';
import {
  Range,
  ShiftState,
  assignedCount,
  daySegments,
  freeGaps,
  fromPiquete,
  missingCount,
  missingLabel,
  newShiftRange,
  rangeLabel,
  rangeWords,
  shiftState,
  timeLabel,
  totalOf,
} from './schedule-rules';
import { NewShift, NewShiftData, NewShiftDialog } from './new-shift-dialog';
import { ShiftPanel } from './shift-panel';
import { PlacedSegment, placeSegments } from './shift-time';
import { weekRange } from './week-label';
import { WeekSelector } from './week-selector';

type WeekKind = 'past' | 'current' | 'future';

type StatusTone = 'green' | 'amber' | 'grey';

type EditAction = 'edit' | 'stop' | 'discard' | null; // The button left of Publish

// A shift as a card in the grid, or as a row in the phone's list
interface ShiftCard {
  key: string;
  shift: DraftShift;
  state: ShiftState;
  selected: boolean;
  top: number;
  height: number;
  left: number;
  width: number;
  from: string; // "00:00"
  to: string; // "08:00"
  people: string; // "4 of 5 firefighters"
  tag: string; // "Full" or "Needs 1 driver, 2 crew members"
  change: string | null; // "New" or "Edited" while unpublished
  mine: string | null; // For the label ""You · Role" on the member's own shift"
  label: string;
}

// "+ Add shift" in a free time of a day
interface AddSlot {
  key: string;
  date: string;
  from: number;
  to: number;
  top: number;
  height: number;
  range: string;
  label: string;
}

// A row of a day in the phone's list: a shift or a free time
interface DayEntry {
  key: string;
  card?: ShiftCard;
  slot?: AddSlot;
}

// A day of the week: its column in the grid, or its card in the phone's list
interface DayColumn {
  date: string;
  header: string; // "Thu 26"
  title: string; // "Thursday 26 November", in the phone's list
  today: boolean;
  past: boolean;
  cards: ShiftCard[];
  slots: AddSlot[];
  entries: DayEntry[]; // The day's shifts (a night shift only on the day it starts) and free times, in order
  add: (Range & { label: string }) | null; // The day's own Add shift button, with the times its dialog opens on
}

/** The last week loaded, kept so the roster stays readable offline (RNF06); sign-out removes it. */
interface CachedWeek {
  week: string;
  piquetes: Piquete[];
  savedAt?: string; // Last time it was loaded
}

/**
 * Schedule page: the week's grid, all 24 hours of the seven days, with the selected shift in a side panel.
 *
 * The supervisor edits a draft of the week and publishes it; members see nothing before that.
 *
 * A past week is read-only, this week is read-only until "Edit schedule" and later weeks are always editable. A shift
 * on a day that has passed never changes.
 */
@Component({
  selector: 'app-week-schedule',
  imports: [WeekSelector, ShiftPanel, MatButton, NgTemplateOutlet, CdkTrapFocus],
  templateUrl: './week-schedule.html',
  styleUrl: './week-schedule.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'schedule-theme flex flex-col lg:flex-1 lg:min-h-0' }, // Takes the height left under the menu
})
export class WeekSchedule implements OnInit, OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  private readonly injector = inject(Injector);
  protected readonly auth = inject(AuthService);
  protected readonly drafts = inject(ScheduleDraftService);
  private readonly savedDrafts = inject(ScheduleDraftApi);
  private readonly directory = inject(ScheduleDirectory);
  private readonly publisher = inject(SchedulePublisher);
  private request?: Subscription;

  // A cover or a swap accepted outside this page (SCRUM-176)
  private readonly rosterChanged = inject(RosterChanges).changed.subscribe(() => this.reloadFromServer());

  private readonly grid = viewChild<ElementRef<HTMLElement>>('grid');

  readonly mine = input(false); // Shows the shifts of the signed in member only
  readonly showWeek = output<void>(); // Shows the weekly schedule

  protected readonly today = todayInLisbon();
  protected readonly currentMonday = mondayOf(this.today);

  protected readonly monday = signal(this.currentMonday); // The Monday of the week shown
  protected readonly error = signal<string | null>(null);
  protected readonly offline = signal(false);
  protected readonly offlineSince = signal<string | null>(null); // Last time the rooster was loaded
  private readonly loadedWeek = signal<string | null>(null); // Last time the Monday of the week was loaded

  /**
   * Desktop (64rem and wider): the week's grid with the side panel beside it.
   *
   * Phone: the days as a list and the side panel as a drawer over the page. Without matchMedia (tests) it's a desktop.
   */
  protected readonly wide = signal(true);
  private readonly media =
    typeof matchMedia === 'function' ? matchMedia('(min-width: 64rem)') : null;
  private readonly onMediaChange = (event: MediaQueryListEvent) => this.wide.set(event.matches);

  protected readonly editing = signal(false); // This week is read-only until "Edit schedule" is pressed
  protected readonly selectedId = signal<string | null>(null);
  protected readonly publishing = signal(false); // While the members on the week are checked (SCRUM-66)
  protected readonly publishNote = signal<string | null>(null);

  // The members, loaded for the supervisor when a shift is opened; who can take a role is the worker's (SCRUM-171)
  private readonly loadDirectory = effect(() => {
    if (this.selectedId() !== null && this.auth.isSupervisor()) {
      untracked(() => this.directory.load());
    }
  });

  // Hour labels down the left side, every 2 hours ("00:00", "02:00" ... "22:00")
  protected readonly hours = Array.from({ length: 12 }, (_, index) => ({
    label: `${String(index * 2).padStart(2, '0')}:00`,
    top: (index / 12) * 100,
  }));

  // Past, current or future week
  protected readonly weekKind = computed<WeekKind>(() => {
    if (addDays(this.monday(), 6) < this.today) {
      return 'past';
    }

    return this.monday() === this.currentMonday ? 'current' : 'future';
  });

  // The supervisor can change the week now (days before today still can't)
  protected readonly editable = computed(
    () =>
      this.auth.isSupervisor() &&
      this.drafts.week(this.monday()) !== undefined &&
      (this.weekKind() === 'future' || (this.weekKind() === 'current' && this.editing())),
  );

  // Members see only the published week; the supervisor sees their draft
  protected readonly weekShifts = computed(() =>
    this.auth.isSupervisor()
      ? this.drafts.shifts(this.monday())
      : (this.drafts.week(this.monday())?.published ?? []),
  );

  // My Shifts: a member's view of only their own shifts
  protected readonly mineOnly = computed(() => this.mine() && !this.auth.isSupervisor());

  // The shifts on the page. The whole week or the shifts the member is in 
  protected readonly shifts = computed(() => {
    const me = this.auth.session()?.memberId;
    return this.mineOnly()
      ? this.weekShifts().filter((shift) => me !== undefined && isOn(shift, me))
      : this.weekShifts();
  });

  // My Shifts on a week with none of the member's shifts
  protected readonly noneMine = computed(
    () =>
      this.mineOnly() &&
      this.loadedWeek() === this.monday() &&
      this.shifts().length === 0 &&
      this.error() === null,
  );

  // The days listed on a phone: in My Shifts only those with the member's shifts
  protected readonly listedDays = computed(() =>
    this.mineOnly() ? this.days().filter((day) => day.entries.length > 0) : this.days(),
  );

  // "Showing the last loaded roster, last updated at 14:05" (on another day, "on Monday 30 November at 14:05")
  protected readonly offlineNote = computed(() => {
    const since = this.offlineSince();
    if (!since) {
      return 'You are offline. Showing the last loaded roster.';
    }
    const day = formatLisbon(since).slice(0, 10);
    const when = day === this.today ? '' : ` on ${longDay(day)}`;
    return `You are offline. Showing the last loaded roster, last updated${when} at ${formatLisbonClock(since)}.`;
  });
  protected readonly changes = computed(() => this.drafts.changes(this.monday()));

  // Status label above the Edit and Publish buttons
  protected readonly status = computed<{ text: string; tone: StatusTone }>(() => {
    const changes = this.changes();

    if (this.weekKind() === 'past') {
      return { text: "Past week · can't be changed", tone: 'grey' };
    }

    if (this.publishing()) {
      return { text: 'Publishing · checking members', tone: 'amber' };
    }

    if (changes > 0) {
      return {
        text: `${changes} unpublished ${changes === 1 ? 'change' : 'changes'}`,
        tone: 'amber',
      };
    }

    if (this.weekKind() === 'current' && this.editing()) {
      return { text: 'Editing · no changes yet', tone: 'grey' };
    }

    if (this.weekShifts().length === 0) {
      return { text: 'No shifts yet', tone: 'grey' };
    }

    return { text: 'Published', tone: 'green' };
  });

  // Today's day, shown first on a phone in this week only
  protected readonly todayColumn = computed(() =>
    this.weekKind() === 'current' ? (this.days().find((day) => day.today) ?? null) : null,
  );

  // Today on a phone, but not in My Shifts on a week without the member's shifts
  protected readonly todayShown = computed(() => (this.noneMine() ? null : this.todayColumn()));

  // Edit schedule, Stop editing or Discard changes
  protected readonly editAction = computed<EditAction>(() => {
    if (!this.auth.isSupervisor() || this.weekKind() === 'past') {
      return null;
    }

    if (this.changes() > 0) {
      return 'discard';
    }

    if (this.weekKind() === 'current') {
      return this.editing() ? 'stop' : 'edit';
    }

    return null;
  });

  protected readonly canPublish = computed(
    () => this.weekKind() !== 'past' && this.changes() > 0 && !this.publishing(),
  );

  // The seven days of the week, with their shift cards and Add shift slots and buttons
  protected readonly days = computed<DayColumn[]>(() => {
    const shifts = this.shifts();

    // A night shift is split into its day and the next morning
    const segments = shifts.flatMap((shift) =>
      daySegments(shift).map((segment) => ({ ...segment, label: '', item: shift })),
    );

    return weekDays(this.monday()).map((date) => {
      const ofDay = segments.filter((segment) => segment.date === date);
      const cards = placeSegments(ofDay).map((placed) => this.card(placed.item, placed));

      // Add shift slots in the free times, only on days that can still change
      const canAdd = this.editable() && date >= this.today;
      const gaps = canAdd ? freeGaps(ofDay) : [];
      const slots = gaps.map((gap) => this.slot(date, gap.from, gap.to));

      // The day's own Add shift button opens on the first free time, or 08:00 to 20:00 when the day is all covered
      const suggested = gaps.length > 0 ? newShiftRange(gaps[0]) : { from: 8 * 60, to: 20 * 60 };

      // The phone's list: shifts (a night shift only on the day it starts) and free times, in order
      const entries: (DayEntry & { at: number })[] = [
        ...cards
          .filter((card) => card.shift.dutyDate === date)
          .map((card) => ({ key: card.key, card, at: card.shift.start })),
        ...slots.map((slot) => ({ key: slot.key, slot, at: slot.from })),
      ];
      entries.sort((a, b) => a.at - b.at);

      return {
        date,
        header: shortDay(date),
        title: longDay(date),
        today: date === this.today,
        past: date < this.today,
        cards,
        slots,
        entries,
        add: canAdd ? { ...suggested, label: `Add shift on ${longDay(date)}` } : null,
      };
    });
  });

  // The shift open in the side panel
  protected readonly selected = computed(
    () => this.shifts().find((shift) => shift.id === this.selectedId()) ?? null,
  );

  protected readonly selectedEditable = computed(() => {
    const shift = this.selected();

    return shift !== null && this.editable() && shift.dutyDate >= this.today;
  });

  // Why the selected shift can't be changed, shown on top of the side panel
  protected readonly selectedNote = computed(() => {
    const shift = this.selected();

    if (!shift || this.selectedEditable()) {
      return null;
    }

    if (shift.dutyDate < this.today) {
      return "This shift has already happened, so it can't be changed.";
    }

    if (this.weekKind() === 'current' && this.auth.isSupervisor()) {
      return 'This week is published. Press "Edit schedule" to make changes.';
    }

    return null;
  });

  ngOnInit(): void {
    // Desktop or phone, and again whenever the screen width crosses 64rem
    if (this.media) {
      this.wide.set(this.media.matches);
      this.media.addEventListener('change', this.onMediaChange);
    }

    this.load();
  }

  ngOnDestroy(): void {
    this.media?.removeEventListener('change', this.onMediaChange);
    this.request?.unsubscribe();
    this.rosterChanged.unsubscribe();
  }

  // Shows another week, chosen in the week selector
  protected goTo(monday: string): void {
    if (monday !== this.monday()) {
      this.selectedId.set(null);
      this.monday.set(monday);
      this.load();
    }
  }

  // Refresh the week from the server after changes occur (Ex: a presence was confirmed)
  protected reloadFromServer(): void {
    this.load();
  }

  // Edit schedule and Stop editing, for this week
  protected startEditing(): void {
    this.editing.set(true);
  }

  protected stopEditing(): void {
    this.editing.set(false);
  }

  // Back to the week as published, with no dialog; editing ends
  protected discard(): void {
    this.drafts.discard(this.monday());
    this.editing.set(false);
  }

  // Opens a shift in the side panel
  protected select(shift: DraftShift): void {
    this.selectedId.set(shift.id);
  }

  // "+ Add shift" in a free time: the dialog opens on that time, at most 12 hours of it
  protected addShift(slot: AddSlot): void {
    this.askNewShift(slot.date, newShiftRange({ from: slot.from, to: slot.to }));
  }

  // The day's own Add shift button
  protected addOnDay(day: DayColumn): void {
    if (day.add) {
      this.askNewShift(day.date, day.add);
    }
  }

  /**
   * Add shift dialog: asks for the new shift's times and roles
   *
   * "Create shift" adds it to the draft, selected so the side panel opens on it.
   */
  private askNewShift(date: string, range: Range): void {
    const data: NewShiftData = { day: longDay(date), start: range.from, end: range.to };

    this.dialog
      .open<NewShiftDialog, NewShiftData, NewShift>(NewShiftDialog, {
        ...scheduleDialogConfig(data, 'dialog'),
        // The title, not the Start box: its list of hours would open over the dialog.
        autoFocus: 'first-heading',
      })
      .afterClosed()
      .subscribe((created) => {
        if (created) {
          const shift = this.drafts.add(
            this.monday(),
            date,
            created.start,
            created.end,
            created.crew,
            created.tas,
            created.licence ?? null,
          );
          this.selectedId.set(shift.id);
        }
      });
  }

  // Closes the side panel and gives the focus back to the shift's card
  protected closePanel(): void {
    const id = this.selectedId();
    this.selectedId.set(null);
    this.focusLater(id ? `[data-shift-id="${id}"]` : null);
  }

  // Delete shift dialog, then removes the shift from the draft
  protected confirmDelete(): void {
    const shift = this.selected();

    if (!shift) {
      return;
    }

    const data: DeleteShiftData = {
      day: longDay(shift.dutyDate),
      time: rangeLabel(shift.start, shift.end),
      people: assignedCount(shift),
    };

    this.dialog
      .open(DeleteShiftDialog, scheduleDialogConfig(data, 'alertdialog'))
      .afterClosed()
      .subscribe((confirmed) => {
        if (confirmed) {
          this.drafts.remove(this.monday(), shift.id);
          this.selectedId.set(null);
          this.focusLater(null);
        }
      });
  }

  // Publish schedule dialog, then publishes the week's draft
  protected confirmPublish(): void {
    const monday = this.monday();
    const data: PublishData = { range: weekRange(monday), changes: this.changes() };

    this.dialog
      .open(PublishDialog, scheduleDialogConfig(data, 'dialog'))
      .afterClosed()
      .subscribe((confirmed) => {
        if (confirmed) {
          this.publish(monday);
        }
      });
  }

  /**
   * Sends the week to the API and waits while each member on it is checked.
   *
   * Published: the week is loaded again, as members now see it.
   * Blocked: the conflicts dialog, and the draft stays as it is to be fixed. The week is read again, as someone may have
   * accepted a cover or a swap meanwhile.
   */
  private publish(monday: string): void {
    const draft = this.drafts.week(monday);
    if (!draft) {
      return;
    }
    this.publishing.set(true);
    this.publishNote.set(null);
    this.directory.load(); // The members' names, for the conflicts

    this.publisher.publish(publicationRequest(monday, draft.shifts, this.today, draft.seen)).subscribe({
      next: (outcome) => {
        if (outcome.kind === 'published') {
          // The draft on the server goes first. A new save cannot overwrite it
          this.drafts.published(monday).subscribe(() => {
            this.publishing.set(false);
            if (this.monday() === monday) {
              this.editing.set(false);
              this.selectedId.set(null);
              this.load('published');
            } else {
              this.drafts.forget(monday); // Loaded again, as published, when the supervisor comes back to it
            }
          });
          return;
        }
        this.publishing.set(false);
        if (outcome.kind === 'blocked') {
          this.drafts.sawChanges(monday, outcome.conflicts);
          this.showConflicts(monday, outcome.conflicts);
          if (this.monday() === monday) {
            this.load();
          }
        } else {
          this.publishNote.set(
            'Still checking the members on this week. It is published when the checks finish, unless one finds a ' +
              'conflict; nobody has been told yet. Reload the page in a moment to see it.',
          );
        }
      },
      error: () => {
        this.publishing.set(false);
        this.publishNote.set('Could not publish the week. Nothing was published; try again.');
      },
    });
  }

  // The conflicts that keep the week from being published; "Show shift" opens that shift
  private showConflicts(monday: string, conflicts: PublicationConflict[]): void {
    if (conflicts.length === 0) {
      // A shift changed while the week was checked, and changed back before the answer was read
      this.publishNote.set('The week changed while it was being checked. Nothing was published; publish again.');
      return;
    }
    const draft = this.drafts.week(monday);
    const data: ConflictsData = {
      lines: conflictLines(conflicts, draft?.shifts ?? [], this.directory.members(), draft?.published),
    };
    this.dialog
      .open<ConflictsDialog, ConflictsData, string | null>(ConflictsDialog, conflictsDialogConfig(data))
      .afterClosed()
      .subscribe((shiftKey) => {
        if (shiftKey && this.monday() === monday) {
          this.selectedId.set(shiftKey);
        }
      });
  }

  // A shift's card, placed at its hours in the day's column
  private card(shift: DraftShift, placed: PlacedSegment<DraftShift>): ShiftCard {
    const required = totalOf(shift.crew);
    const assigned = assignedCount(shift);
    const missing = missingCount(shift);

    // A shift from before roles has no roles yet
    const firefighters = required === 1 ? 'firefighter' : 'firefighters';
    const people = required === 0 ? 'No roles yet' : `${assigned} of ${required} ${firefighters}`;
    const mine = this.myRole(shift);

    return {
      key: `${shift.id}-${placed.from}`,
      shift,
      state: shiftState(shift, this.today),
      selected: shift.id === this.selectedId(),
      top: placed.topPercent,
      height: placed.heightPercent,
      left: placed.leftPercent,
      width: placed.widthPercent,
      from: timeLabel(shift.start),
      to: timeLabel(shift.end),
      people,
      tag: cardTag(shift, required, missing),
      change: CHANGE_LABELS[shift.change],
      mine: mine ? `You · ${mine}` : null,
      label:
        `${longDay(shift.dutyDate).split(' ')[0]} ${rangeWords(shift.start, shift.end)}, ${people}` +
        (mine ? `, you are ${mine}` : ''),
    };
  }

  // The member's own role on a shift, "Driver" or "Driver with TAS"; none for the supervisor, who edits the week
  private myRole(shift: DraftShift): string | null {
    const me = this.auth.session()?.memberId;
    if (this.auth.isSupervisor() || !me) {
      return null;
    }
    const role = SLOT_ROLES.find((each) => shift.assigned[each].includes(me));
    if (!role) {
      return null;
    }
    return onTasOf(shift, role).includes(me) ? `${ROLE_LABELS[role]} with TAS` : ROLE_LABELS[role];
  }

  // An Add shift slot, placed at its hours in the day's column
  private slot(date: string, from: number, to: number): AddSlot {
    return {
      key: `${date}-${from}`,
      date,
      from,
      to,
      top: (from / 1440) * 100,
      height: ((to - from) / 1440) * 100,
      range: rangeLabel(from, to),
      label: `Add shift ${rangeLabel(from, to)} on ${longDay(date).split(' ')[0]}`,
    };
  }

  // After the next render, focuses the element, or the grid when it is gone
  private focusLater(selector: string | null): void {
    afterNextRender(
      () => {
        const grid = this.grid()?.nativeElement;
        const target = selector ? grid?.querySelector<HTMLElement>(selector) : null;
        (target ?? grid)?.focus();
      },
      { injector: this.injector },
    );
  }

  /**
   * Loads the API from the server
   *
   * Open: with the supervisor's draft saved on the server over it, the first time the week is shown; after that, the
   * published week again, keeping the supervisor's edits
   * Published: the week as members now see it, with no draft left
   */
  private load(mode: 'open' | 'published' = 'open'): void {
    const monday = this.monday();
    const week = isoWeek(monday);
    const piquetes = this.http.get<Piquete[]>('/api/v1/piquetes', {
      params: new HttpParams().set('week', week),
    });
    // Only the supervisor has a draft
    const withDraft =
      mode === 'open' && this.auth.isSupervisor() && this.drafts.week(monday) === undefined;
    const saved: Observable<SavedDraft | null | undefined> = withDraft
      ? this.savedDrafts.get(week)
      : of(undefined);

    // A newer week replaces a request still on its way, so a slow answer never fills the wrong week.
    this.request?.unsubscribe();
    this.request = forkJoin([piquetes, saved])
      .pipe(map(([list, draft]) => ({ list, draft })))
      .subscribe({
        next: ({ list, draft }) => {
          this.error.set(null);
          this.offline.set(false);
          this.offlineSince.set(null);
          this.loadedWeek.set(monday);
          if (mode === 'published') {
            this.drafts.replace(monday, toDraft(list));
          } else if (this.drafts.week(monday)) {
            this.drafts.refresh(monday, toDraft(list));
          } else {
            this.drafts.load(monday, toDraft(list), draft);
          }
          writeCache({ week, piquetes: list, savedAt: new Date().toISOString() });
        },
        error: () => {
          if (!this.auth.session()) {
            // 401: the interceptor signed out; the shell shows the sign-in screen, with no roster.
            return;
          }
          const cached = readCache();
          if (cached?.week === week) {
            this.error.set(null);
            this.offline.set(true);
            this.offlineSince.set(cached.savedAt ?? null);
            this.loadedWeek.set(monday);
            this.drafts.load(monday, toDraft(cached.piquetes)); // Without the saved draft: edits stay on this device
            return;
          }
          this.offline.set(false);
          this.error.set("Could not load the week's schedule.");
        },
      });
  }
}

// The week's piquetes from the API as draft shifts, without those that have no times yet
// The change tag on a shift card while the week is not published
const CHANGE_LABELS: Record<DraftShift['change'], string | null> = {
  new: 'New',
  edited: 'Edited',
  published: null,
};

// The state tag on a shift card: no roles yet, full, or who it still needs
function cardTag(shift: DraftShift, required: number, missing: number): string {
  if (required === 0) {
    return 'Choose roles';
  }
  return missing === 0 ? 'Full' : missingLabel(shift);
}

// Whether the member holds a place on the shift
function isOn(shift: DraftShift, memberId: string): boolean {
  return SLOT_ROLES.some((role) => shift.assigned[role].includes(memberId));
}

function toDraft(list: Piquete[]): DraftShift[] {
  return list.map(fromPiquete).filter((shift): shift is DraftShift => shift !== null);
}

function writeCache(cached: CachedWeek): void {
  try {
    localStorage.setItem(LAST_PIQUETES_KEY, JSON.stringify(cached));
  } catch {
    // Storage full or blocked: the roster still shows, it just is not kept for offline use.
  }
}

function readCache(): CachedWeek | null {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(LAST_PIQUETES_KEY) ?? 'null',
    ) as Partial<CachedWeek> | null;
    return parsed && typeof parsed.week === 'string' && Array.isArray(parsed.piquetes)
      ? {
          week: parsed.week,
          piquetes: parsed.piquetes,
          savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : undefined,
        }
      : null;
  } catch {
    return null;
  }
}
