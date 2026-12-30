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
import { NgTemplateOutlet } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { Observable, Subscription, finalize, forkJoin, map, of } from 'rxjs';
import { AuthService, LAST_PIQUETES_KEY } from '../auth/auth.service';
import { addDays, isoWeek, longDay, mondayOf, shortDay, todayInLisbon, weekDays } from './iso-week';
import { Piquete, ROLE_LABELS, SLOT_ROLES } from './piquete';
import { PresenceAnswers, PresenceDecision } from './presence';
import { RosterChanges } from './roster-changes';
import { formatLisbon, formatLisbonClock } from '../unavailability/lisbon-time';
import {
  ConflictsData,
  ConflictsDialog,
  DeleteShiftData,
  DeleteShiftDialog,
  DiscardData,
  DiscardDialog,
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
  assignedCount,
  daySegments,
  freeGaps,
  fromPiquete,
  hasEnded,
  newShiftRange,
  peopleLabel,
  placesOf,
  rangeLabel,
  shiftState,
  stateLabel,
  timeLabel,
} from './schedule-rules';
import { NewShift, NewShiftData, NewShiftDialog } from './new-shift-dialog';
import { keepFocus } from '../shared/focus';
import { LoadError, noNetwork, whyNot } from '../shared/load-error';
import { nowEveryMinute } from '../shared/now';
import { DraftNotChecked } from './draft-not-checked';
import { Sheet } from '../shared/sheet';
import { DayStrip, StripDay } from './day-strip';
import { ShiftCard, ShiftCardView } from './shift-card';
import { ShiftPanel } from './shift-panel';
import { PlacedSegment, placeSegments } from './shift-time';
import { weekRange } from './week-label';
import { WeekSelector } from './week-selector';

type WeekKind = 'past' | 'current' | 'future';

type StatusTone = 'green' | 'amber' | 'grey';

type EditAction = 'edit' | 'stop' | 'discard' | null; // The button left of Publish

// A shift's card, with where it is in the grid
interface PlacedCard extends ShiftCardView {
  top: number;
  height: number;
  left: number;
  width: number;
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

// A day of the week: its column in the grid, or its card in the phone's list
interface DayColumn {
  date: string;
  header: string; // "Thu 26"
  title: string; // "Thursday 26 November", in the phone's list
  phoneTitle: string; // "Today, Thursday 26" or "Friday 27 November"
  today: boolean;
  past: boolean;
  cards: PlacedCard[];
  slots: AddSlot[];
  starting: PlacedCard[]; // The phone's list: the shifts that start on the day, in order (a night shift is there once)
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
  imports: [WeekSelector, DayStrip, LoadError, Sheet, ShiftCard, ShiftPanel, MatButton, NgTemplateOutlet],
  providers: [PresenceAnswers],
  templateUrl: './week-schedule.html',
  styleUrl: './week-schedule.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Takes the height left under the menu, for the grid
  host: { class: 'schedule-theme flex flex-col lg:min-h-0', '[class.lg:flex-1]': '!noGrid()' },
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
  protected readonly presence = inject(PresenceAnswers);
  protected readonly keepFocus = keepFocus();
  private request?: Subscription;

  // A cover or a swap accepted outside this page (SCRUM-176)
  private readonly rosterChanged = inject(RosterChanges).changed.subscribe(() => this.reloadFromServer());

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly grid = viewChild<ElementRef<HTMLElement>>('grid');

  readonly mine = input(false); // Shows the shifts of the signed in member only
  readonly showWeek = output<void>(); // Shows the weekly schedule
  /** The Monday of the week to show; another one while the page is open shows that week (SCRUM-221). */
  readonly startOn = input<string>();
  readonly weekChange = output<string>(); // Another week, chosen here

  protected readonly today = todayInLisbon();
  private readonly now = nowEveryMinute();
  protected readonly currentMonday = mondayOf(this.today);

  protected readonly monday = signal(this.currentMonday); // The Monday of the week shown
  protected readonly error = signal<string | null>(null);
  protected readonly keptNote = signal<string | null>(null); // The week shown is one loaded before, and why
  protected readonly tryingAgain = signal(false); // For a week that is shown meanwhile
  private loadMode: 'open' | 'published' = 'open'; // Of the last load, for "Try again"
  private readonly draftNotChecked = inject(DraftNotChecked);
  private readonly loadedWeek = signal<string | null>(null); // Last time the Monday of the week was loaded
  // With nothing on the page, and it may have shifts now: until it is read, not said that there are none (SCRUM-221)
  protected readonly readingAgain = signal(false);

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

  private readonly showStartOn = effect(() => {
    const monday = this.startOn();
    if (monday) {
      untracked(() => this.goTo(monday));
    }
  });

  // The members, loaded for the supervisor when a shift is opened; who can take a role is the worker's (SCRUM-171)
  private readonly loadDirectory = effect(() => {
    if (this.selectedId() !== null && this.auth.isSupervisor()) {
      untracked(() => this.directory.load());
    }
  });

  // A saved draft has only the ids of the members put on it: their names are needed for the circles of the crew
  private readonly loadNames = effect(() => {
    const unnamed =
      this.auth.isSupervisor() &&
      this.weekShifts().some((shift) => placesOf(shift).some((place) => this.nameOf(shift, place.memberId) === ''));
    if (unnamed) {
      untracked(() => this.directory.load());
    }
  });

  // The week as it is now published has the answers sent before it was loaded
  private readonly published = computed(() => this.drafts.week(this.monday())?.published);
  private readonly forgetAnswers = effect(() => {
    this.published();
    untracked(() => {
      this.presence.forget();
      // The shift shown is not on the page any more, as one the member gave up in My Shifts
      if (this.selectedId() !== null && this.selected() === null) {
        if (this.focusIsElsewhere()) {
          this.selectedId.set(null);
        } else {
          this.closePanel();
        }
      }
    });
  });

  private readonly reloadAfterAnswer = this.presence.answered.subscribe((slotId) => {
    this.reloadFromServer();
    // The button pressed on the card is gone, and the card may be in another place: the focus goes to the card
    if (this.selectedId() === null) {
      const shift = this.weekShifts().find((each) => each.slots.some((slot) => slot.id === slotId));
      const gone = this.mineOnly() && this.presence.said().gaveUp; // No longer one of the member's shifts
      this.focusLater(shift && !gone ? `[data-shift-id="${shift.id}"]` : null);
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

  // Phone, My Shifts: the shifts of the week still to answer, first of all
  protected readonly needAnswer = computed(() =>
    this.mineOnly()
      ? this.days()
          .flatMap((day) => day.starting)
          .filter((card) => card.answer !== null)
      : [],
  );

  // The days listed on a phone: in My Shifts only those with the member's shifts, without those above
  private readonly listed = computed(() => {
    const above = new Set(this.needAnswer().map((card) => card.key));
    const days = this.days().map((day) => ({
      ...day,
      starting: day.starting.filter((card) => !above.has(card.key)),
    }));
    if (this.mineOnly()) {
      return days.filter((day) => day.starting.length > 0);
    }
    return this.nothingToAdd() || this.notLoaded() ? [] : days;
  });

  // The week did not come and none is kept: no days, as empty ones look like days with no shifts
  protected readonly notLoaded = computed(() => this.error() !== null && this.drafts.week(this.monday()) === undefined);

  // In this week the days before today are behind a button, but not last night's shift while it is still on
  private readonly hidden = computed(() =>
    this.weekKind() === 'current'
      ? this.listed().filter((day) => day.past && !day.starting.some((card) => !hasEnded(card.shift, this.now())))
      : [],
  );
  protected readonly listedDays = computed(() => this.listed().filter((day) => !this.hidden().includes(day)));
  protected readonly earlierDays = computed(() => (this.showEarlier() ? this.hidden() : []));
  protected readonly showEarlier = signal(false);

  // My Shifts: today's shifts, with last night's while it is still on, and then the others of the week
  protected readonly nowDays = computed(() =>
    this.mineOnly() && this.weekKind() === 'current'
      ? this.listedDays().filter((day) => day.today || day.past)
      : [],
  );
  protected readonly otherDays = computed(() => this.listedDays().filter((day) => !this.nowDays().includes(day)));
  protected readonly earlierLabel = computed(() => {
    const days = this.hidden();
    if (days.length === 0) {
      return null;
    }
    if (this.showEarlier()) {
      return 'Hide earlier days';
    }
    return days.length === 1 ? `Show ${days[0].title}` : `Show ${days.length} earlier days`;
  });

  // A week with no shifts, and what to do next. My Shifts has its own (noneMine), and so has the supervisor on a computer:
  // the empty grid, where they add the shifts
  protected readonly emptyNote = computed(() => {
    if (this.mineOnly() || this.loadedWeek() !== this.monday() || this.error() !== null || this.shifts().length > 0) {
      return null;
    }
    if (this.readingAgain()) {
      return 'Loading…';
    }
    if (this.weekKind() === 'past') {
      return 'There were no shifts in this week.';
    }
    if (!this.auth.isSupervisor()) {
      return 'No shifts are published for this week yet.';
    }
    return 'No shifts yet. Add the first one.';
  });

  // On a computer, what is said in the place of the grid is short, and the page goes on right under it (SCRUM-221)
  protected readonly noGrid = computed(
    () => this.wide() && (this.noneMine() || this.notLoaded() || (this.emptyNote() !== null && !this.auth.isSupervisor())),
  );

  protected readonly canAddFirst = computed(() => this.emptyNote() !== null && this.auth.isSupervisor() && this.weekKind() !== 'past');

  // Seven days with no shifts and no way to add one are not listed: the note says it
  private readonly nothingToAdd = computed(() => this.emptyNote() !== null && !this.editable());

  // The seven days under the week, for the supervisor on a phone
  protected readonly strip = computed<StripDay[]>(() =>
    this.days().map((day) => {
      const [weekday, number] = day.header.split(' ');
      const shifts = this.weekShifts().filter((shift) => shift.dutyDate === day.date);
      const full = shifts.every((shift) => stateLabel(shift) === 'Full');
      const state = full ? 'full' : 'short';
      return {
        date: day.date,
        weekday,
        day: number,
        month: day.title.split(' ')[2],
        state: shifts.length === 0 ? 'none' : state,
        today: day.today,
        past: day.past,
      };
    }),
  );

  protected readonly changes = computed(() => this.drafts.changes(this.monday()));

  // Until the week is here nobody knows whether it has shifts, nor what changed since it was last seen (SCRUM-221)
  private readonly waiting = computed(() => {
    if (this.loadedWeek() === this.monday() && !this.readingAgain()) {
      return null;
    }
    return this.error() ? 'Not loaded' : 'Loading…';
  });

  // Status label above the Edit and Publish buttons
  protected readonly status = computed<{ text: string; tone: StatusTone }>(() => {
    const changes = this.changes();
    const waiting = this.waiting();

    if (this.weekKind() === 'past') {
      return { text: waiting ?? "Past week · can't be changed", tone: 'grey' };
    }

    if (this.publishing()) {
      return { text: 'Publishing · checking members', tone: 'amber' };
    }

    const notChecked = this.draftNotChecked.has(this.monday()) ? ' · draft not checked' : '';
    if (changes > 0) {
      // Short, as on a phone it is beside "Discard" and "Publish"
      return {
        text: `${changes} ${changes === 1 ? 'change' : 'changes'}${notChecked || ' not published'}`,
        tone: 'amber',
      };
    }

    if (waiting) {
      return { text: waiting, tone: 'grey' };
    }

    if (this.weekKind() === 'current' && this.editing()) {
      return { text: 'Editing · no changes yet', tone: 'grey' };
    }

    const published = this.weekShifts().length === 0 ? 'No shifts yet' : 'Published';
    return {
      text: `${published}${notChecked}`,
      tone: published === 'Published' && !notChecked ? 'green' : 'grey',
    };
  });

  // Edit schedule, Stop editing or Discard changes
  protected readonly editAction = computed<EditAction>(() => {
    if (!this.auth.isSupervisor() || this.weekKind() === 'past' || this.notLoaded()) {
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

      return {
        date,
        header: shortDay(date),
        title: longDay(date),
        phoneTitle: date === this.today ? `Today, ${longDay(date).split(' ').slice(0, 2).join(' ')}` : longDay(date),
        today: date === this.today,
        past: date < this.today,
        cards,
        slots,
        starting: cards.filter((card) => card.shift.dutyDate === date).sort((a, b) => a.shift.start - b.shift.start),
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

    this.monday.set(this.startOn() ?? this.currentMonday);
    this.load();
  }

  ngOnDestroy(): void {
    this.media?.removeEventListener('change', this.onMediaChange);
    this.reloadAfterAnswer.unsubscribe();
    this.request?.unsubscribe();
    this.rosterChanged.unsubscribe();
  }

  // Another week chosen in the week selector
  protected choose(monday: string): void {
    this.goTo(monday);
    this.weekChange.emit(monday);
  }

  private goTo(monday: string): void {
    if (monday !== this.monday()) {
      this.selectedId.set(null);
      this.showEarlier.set(false);
      this.presence.clear();
      this.monday.set(monday);
      // What was said of the other week
      this.error.set(null);
      this.keptNote.set(null);
      this.tryingAgain.set(false);
      this.readingAgain.set(false);
      this.load();
    }
  }

  protected tryAgain(): void {
    this.tryingAgain.set(this.keptNote() !== null);
    this.error.set(null);
    this.grid()?.nativeElement.focus(); // The button goes away
    this.load(this.loadMode);
  }

  // Refresh the week from the server after changes occur (Ex: a presence was confirmed)
  protected reloadFromServer(): void {
    this.readingAgain.set(this.shifts().length === 0);
    this.load();
  }

  // Edit schedule and Stop editing, for this week
  protected startEditing(): void {
    this.editing.set(true);
    this.keepFocusOnTheWeek();
  }

  protected stopEditing(): void {
    this.editing.set(false);
    this.keepFocusOnTheWeek();
  }

  // Back to the week as published. With more than one change it asks first: a week being prepared was lost with one tap
  // (SCRUM-221)
  protected discard(): void {
    if (this.changes() < 2) {
      this.discardNow();
      return;
    }
    if (this.dialog.openDialogs.length > 0) {
      return; // A second press, before the dialog has the focus
    }
    const data: DiscardData = { range: weekRange(this.monday()), changes: this.changes() };
    this.dialog
      .open(DiscardDialog, scheduleDialogConfig(data, 'alertdialog'))
      .afterClosed()
      .subscribe((confirmed) => {
        if (confirmed) {
          this.discardNow();
        }
      });
  }

  // Editing ends
  private discardNow(): void {
    this.drafts.discard(this.monday());
    this.editing.set(false);
    this.keepFocusOnTheWeek();
    if (this.draftNotChecked.has(this.monday())) {
      this.load(); // Nothing is in the place of the draft on the server any more
    }
  }

  // The button pressed is gone: on to the one in its place, or to the week when there is none
  private keepFocusOnTheWeek(): void {
    this.keepFocus('.week-actions button:not(.btn-publish)', '.week-grid');
  }

  // Opens a shift in the side panel
  protected select(shift: DraftShift): void {
    this.selectedId.set(shift.id);
  }

  // A day chosen under the week: its shifts, also when they are behind "Show earlier days"
  protected goToDay(date: string): void {
    if (this.hidden().some((day) => day.date === date)) {
      this.showEarlier.set(true);
    }
    this.focusLater(`[data-day="${date}"]`);
  }

  // "I'm coming" or "I can't come" on a card of the phone's list
  protected answer(card: ShiftCardView, decision: PresenceDecision): void {
    if (card.answer) {
      this.presence.answer(card.answer, decision);
    }
  }

  // Why the last answer given on this card was not sent; the shift's sheet shows it itself
  protected answerError(card: ShiftCardView): string | null {
    const failed = this.presence.failed();
    return failed && !card.selected && failed.slotId === card.answer?.slotId ? failed.message : null;
  }

  // "+ Add shift" in a free time: the dialog opens on that time, at most 12 hours of it
  protected addShift(slot: AddSlot): void {
    this.askNewShift(slot.date, newShiftRange({ from: slot.from, to: slot.to }));
  }

  // "Add shift" in a week with none: on today, or on the Monday of a later week
  protected addFirst(): void {
    if (this.weekKind() === 'current') {
      this.editing.set(true);
    }
    const day = this.days().find((each) => each.add);
    if (day) {
      this.addOnDay(day);
    }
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
    // Off, it can still be pressed: it keeps the focus while the week is published (SCRUM-216). And a second press comes
    // before the dialog has the focus
    if (!this.canPublish() || this.dialog.openDialogs.length > 0) {
      return;
    }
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
            if (this.monday() === monday) {
              this.editing.set(false);
              this.selectedId.set(null);
              this.load('published'); // Still "Publishing…" until it is read: the page has the draft until then
            } else {
              this.publishing.set(false);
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
        } else {
          // "Publish" has it, unless it went away from a phone while the message was open
          this.keepFocus('.btn-publish', '.week-actions button', '.week-grid');
        }
      });
  }

  // A shift's card, placed at its hours in the day's column
  private card(shift: DraftShift, placed: PlacedSegment<DraftShift>): PlacedCard {
    const me = this.auth.session()?.memberId;
    const mine = this.myRole(shift);
    const slot = mine ? shift.slots.find((each) => each.memberId === me) : undefined;
    const presence = slot ? this.presence.statusOf(slot) : null;
    const state = shiftState(shift, this.today);
    const day = longDay(shift.dutyDate);
    const open = slot?.id && !hasEnded(shift, this.now()) && (presence === null || presence === 'UNCONFIRMED');

    return {
      key: `${shift.id}-${placed.from}`,
      shift,
      state,
      selected: shift.id === this.selectedId(),
      top: placed.topPercent,
      height: placed.heightPercent,
      left: placed.leftPercent,
      width: placed.widthPercent,
      day,
      from: timeLabel(shift.start),
      to: timeLabel(shift.end),
      people: peopleLabel(shift),
      tag: stateLabel(shift),
      change: CHANGE_LABELS[shift.change],
      mine: mine ? `You · ${mine}` : null,
      crew: placesOf(shift).map(({ key, memberId }) => ({
        key,
        name: this.nameOf(shift, memberId),
        you: memberId !== null && memberId === me,
      })),
      coming: presence === 'COMING',
      answer: open ? { slotId: slot.id, shift: `${day}, ${rangeLabel(shift.start, shift.end)}`, member: null } : null,
    };
  }

  // The name of who holds a place: null when nobody does, and "" until the members are loaded
  private nameOf(shift: DraftShift, memberId: string | null): string | null {
    if (memberId === null) {
      return null;
    }
    return (
      shift.slots.find((slot) => slot.memberId === memberId)?.memberName ??
      this.directory.members().find((member) => member.id === memberId)?.name ??
      ''
    );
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

  // Beside the page, on a computer: in the notifications, where a swap was just accepted, the focus stays
  private focusIsElsewhere(): boolean {
    const focused = document.activeElement;
    return this.wide() && focused !== null && focused !== document.body && !this.host.contains(focused);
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

  // The week came from the device, and the supervisor changed nothing in it: their draft can still take its place
  private canCheckDraft(monday: string): boolean {
    return this.draftNotChecked.has(monday) && this.drafts.changes(monday) === 0;
  }

  /**
   * Loads the API from the server
   *
   * Open: with the supervisor's draft saved on the server over it, the first time the week is shown, and while the draft
   * is not checked; after that, or once they changed something, the published week again, keeping the supervisor's edits
   * Published: the week as members now see it, with no draft left
   */
  private load(mode: 'open' | 'published' = 'open'): void {
    this.loadMode = mode;
    const monday = this.monday();
    const week = isoWeek(monday);
    const piquetes = this.http.get<Piquete[]>('/api/v1/piquetes', {
      params: new HttpParams().set('week', week),
    });
    // Only the supervisor has a draft
    const withDraft =
      mode === 'open' &&
      this.auth.isSupervisor() &&
      (this.drafts.week(monday) === undefined || this.canCheckDraft(monday));
    const saved: Observable<SavedDraft | null | undefined> = withDraft
      ? this.savedDrafts.get(week)
      : of(undefined);

    // A newer week replaces a request still on its way, so a slow answer never fills the wrong week.
    this.request?.unsubscribe();
    this.request = forkJoin([piquetes, saved])
      .pipe(
        map(([list, draft]) => ({ list, draft })),
        finalize(() => {
          if (mode === 'published') {
            this.publishing.set(false);
          }
        }),
      )
      .subscribe({
        next: ({ list, draft }) => {
          const toPublish = this.changes() > 0;
          this.error.set(null);
          this.keptNote.set(null);
          this.tryingAgain.set(false);
          this.readingAgain.set(false);
          this.loadedWeek.set(monday);
          if (draft !== undefined && this.canCheckDraft(monday)) {
            this.drafts.forget(monday); // Still nothing changed: the draft is loaded below
          }
          if (mode === 'published') {
            this.drafts.replace(monday, toDraft(list));
            this.draftNotChecked.set(monday, false);
          } else if (this.drafts.week(monday)) {
            this.drafts.refresh(monday, toDraft(list));
          } else {
            this.drafts.load(monday, toDraft(list), draft);
            this.draftNotChecked.set(monday, false);
          }
          if (toPublish && this.changes() === 0) {
            this.keepFocusOnTheWeek(); // "Publish" is gone from a phone
          }
          writeCache({ week, piquetes: list, savedAt: new Date().toISOString() });
        },
        error: (error: unknown) => {
          if (!this.auth.session()) {
            // 401: the interceptor signed out; the shell shows the sign-in screen, with no roster.
            return;
          }
          this.tryingAgain.set(false);
          const cached = readCache();
          if (cached?.week === week) {
            this.readingAgain.set(false);
            this.error.set(null);
            this.keptNote.set(keptNote(error, cached.savedAt, this.today));
            this.loadedWeek.set(monday);
            if (this.auth.isSupervisor() && !this.drafts.week(monday)) {
              this.draftNotChecked.set(monday, true);
            }
            this.drafts.load(monday, toDraft(cached.piquetes)); // Without the saved draft: edits stay on this device
            return;
          }
          this.keptNote.set(null);
          this.error.set(`Could not load the week's schedule. ${whyNot(error)}`);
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

// "You are offline. Showing the last loaded roster, last updated at 14:05." (on another day, "on Monday 30 November at 14:05")
function keptNote(error: unknown, since: string | undefined, today: string): string {
  const why = noNetwork(error) ? 'You are offline.' : 'Escala is not answering.';
  if (!since) {
    return `${why} Showing the last loaded roster.`;
  }
  const day = formatLisbon(since).slice(0, 10);
  const when = day === today ? '' : ` on ${longDay(day)}`;
  return `${why} Showing the last loaded roster, last updated${when} at ${formatLisbonClock(since)}.`;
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
