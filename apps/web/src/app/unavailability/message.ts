import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  afterNextRender,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { catchError, finalize, of, switchMap } from 'rxjs';
import { todayInLisbon } from '../schedule/iso-week';
import { FieldError, focusFirstInvalid } from '../shared/field-error';
import { WEEKDAY_LABELS } from '../shared/labels';
import { PeriodDates, PeriodWords, proposalWords } from './period-words';

/** A period in the ExtracaoConcluida v2 format: dates inclusive, optional weekdays and Lisbon times (06). */
interface ProposedPeriod {
  startDate: string;
  endDate: string;
  weekdays?: string[];
  startTime?: string;
  endTime?: string;
}

interface MessageView {
  id: string;
  status: 'PENDING' | 'PROPOSED' | 'CONFIRMED' | 'DISCARDED' | 'EXPIRED';
  referenceDate: string;
  method: string | null;
  periods: ProposedPeriod[];
}

interface InvalidField {
  field: string;
  code: string;
}

type State = 'idle' | 'reading' | 'proposed' | 'nothing' | 'unread' | 'late';

/** The methods that did read the text: only then can Escala say that it has no dates. FALLBACK is no reading (ADR 0011). */
const READ = new Set(['MODEL', 'BASELINE']);

const WEEKDAYS = Object.keys(WEEKDAY_LABELS);

/** The fields of a period, in the order of the form. */
const PARTS = [
  { key: 'startDate', label: 'First day', type: 'date' },
  { key: 'startTime', label: 'Start time', type: 'time' },
  { key: 'endDate', label: 'Last day', type: 'date' },
  { key: 'endTime', label: 'End time', type: 'time' },
] as const;

const MESSAGES = '/api/v1/unavailability-messages';
const POLL_MS = 1000;
/**
 * How long the member waits for the reading, counted here from the moment they send (SCRUM-89 AC3): 10 s, as on page
 * 06 (Responsible AI, the latency target and fallback). After it the form is the way and the message is discarded.
 */
const READ_DEADLINE_MS = 10_000;

const ERRORS: Record<string, string> = {
  required: 'Fill in this field.',
  too_long: 'At most 500 characters.',
  ends_before_start: 'The end is before the start.',
  in_the_past: 'This period has already ended.',
  too_far_ahead: 'More than 6 months ahead.',
  no_days: 'No day in these dates matches the weekdays.',
  too_many: 'At most 10 periods.',
  not_deleted: 'That did not work. Try again.',
  not_saved: 'The dates were not saved. Try again.',
};

/**
 * "When I can't", in my own words (SCRUM-75): the member writes, sees what was read, in words and labelled "Read
 * automatically", can change it, and nothing counts until they confirm. The pattern is shown and sent as it is;
 * escala-api expands it only when it is saved. The page shows this part only with AI on (SCRUM-89).
 *
 * The text stays in the box beside the proposal, so that "Write again" corrects it, and when nothing usable comes back,
 * so that the member can copy it into the form. It is in this component's memory only, never in the browser's storage:
 * confirming clears it, and leaving the page or signing out ends the component and the text with it (SCRUM-185).
 */
@Component({
  selector: 'app-unavailability-message',
  imports: [FieldError, FormsModule],
  templateUrl: './message.html',
  styleUrl: './message.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class UnavailabilityMessage implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly injector = inject(Injector);
  private readonly page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** Emitted after the member confirms, so the list of periods is loaded again. */
  readonly confirmed = output<void>();

  /** Emitted when the dates have to be picked by hand: nothing read, too late, or not sent. */
  readonly byHand = output<void>();
  /** Emitted when escala-api says that AI is off now (SCRUM-89 AC2). */
  readonly aiOff = output<void>();

  protected readonly weekdays = WEEKDAYS.map((code) => ({ code, label: WEEKDAY_LABELS[code] }));
  protected readonly parts = PARTS;
  protected readonly state = signal<State>('idle');
  protected readonly periods = signal<PeriodDates[]>([]);
  /** "Change dates": the fields of the proposal are open. */
  protected readonly editing = signal(false);
  protected readonly errors = signal<InvalidField[]>([]);
  /** The problems of the proposal that are of no field. */
  protected readonly proposalError = computed(() => {
    const other = this.errors().find(({ field }) => !/^periods\[\d+\]\.\w+$/.test(field));
    return other ? (ERRORS[other.code] ?? ERRORS['not_saved']) : null;
  });
  protected readonly sendError = signal<string | null>(null);
  /** True while the text, or the confirmation, is in flight: its button is off, but keeps the focus (SCRUM-158). */
  protected readonly sending = signal(false);
  protected readonly confirming = signal(false);

  protected text = '';

  private messageId: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private deadline: ReturnType<typeof setTimeout> | null = null;

  ngOnDestroy(): void {
    this.reset();
  }

  /** Read at every change, as the member edits the dates. */
  protected words(period: PeriodDates): PeriodWords {
    return proposalWords(period, todayInLisbon());
  }

  protected path(index: number, part: string): string {
    return `periods[${index}].${part}`;
  }

  /** What is wrong with a field of the proposal, in words. */
  protected problem(index: number, part: string): string | null {
    const error = this.errors().find(({ field }) => field === this.path(index, part));
    return error ? (ERRORS[error.code] ?? 'Not valid.') : null;
  }

  protected toggleEditor(): void {
    this.editing.update((open) => !open);
    if (this.editing()) {
      this.focus('.period input');
    }
  }

  protected send(): void {
    if (this.sending()) {
      return;
    }
    if (this.text.trim() === '') {
      this.sendError.set(ERRORS['required']);
      return;
    }
    this.sendError.set(null);
    this.errors.set([]);
    this.sending.set(true);
    const sentAt = Date.now();
    const text = this.text;
    // A text sent while another is being read replaces it: the older one stops here, and its copy on the server is
    // deleted before the new one is sent, so it does not wait 24 h as PENDING (page 09). If that DELETE fails, the new
    // text is sent anyway and the 24 h cleanup removes the old one.
    const previous = this.messageId;
    if (previous !== null) {
      this.stopTimers();
      this.messageId = null;
    }
    const before = previous === null
      ? of(null)
      : this.http.delete(`${MESSAGES}/${previous}`).pipe(catchError(() => of(null)));
    before
      .pipe(
        switchMap(() => this.http.post<MessageView>(MESSAGES, { text })),
        finalize(() => this.sending.set(false)),
      )
      .subscribe({
        next: (message) => {
          this.stopTimers();
          this.messageId = message.id;
          this.state.set('reading');
          this.deadline = setTimeout(() => this.tooLate(), Math.max(0, sentAt + READ_DEADLINE_MS - Date.now()));
          this.poll(message.id);
        },
        error: (error: unknown) => {
          if (previous !== null) {
            // The older message is gone already: nothing is being read any more.
            this.state.set('idle');
            this.periods.set([]);
          }
          if (this.isAiOff(error)) {
            this.aiOff.emit();
            return;
          }
          this.sendError.set(this.sendProblem(error));
        },
      });
  }

  protected hasDay(period: PeriodDates, day: string): boolean {
    return period.weekdays.includes(day);
  }

  protected toggleDay(period: PeriodDates, day: string): void {
    period.weekdays = this.hasDay(period, day)
      ? period.weekdays.filter((other) => other !== day)
      : WEEKDAYS.filter((other) => other === day || period.weekdays.includes(other));
  }

  protected confirm(): void {
    if (this.confirming()) {
      return;
    }
    const local = this.localErrors();
    this.showErrors(local);
    if (local.length > 0 || this.messageId === null) {
      return;
    }
    const periods = this.periods().map(toProposed);
    this.confirming.set(true);
    this.http
      .post(`${MESSAGES}/${this.messageId}/confirm`, { periods })
      .pipe(finalize(() => this.confirming.set(false)))
      .subscribe({
        next: () => {
          this.reset();
          this.confirmed.emit();
        },
        error: (error: unknown) => this.showErrors(this.apiErrors(error, 'not_saved')),
      });
  }

  /** "Write again": the message is deleted on the server and the proposal goes; the text stays in the box. */
  protected discard(): void {
    if (this.messageId === null) {
      return;
    }
    this.http.delete(`${MESSAGES}/${this.messageId}`).subscribe({
      next: () => {
        const text = this.text;
        this.reset();
        this.text = text;
        this.focus('textarea');
      },
      error: () => this.errors.set([{ field: 'message', code: 'not_deleted' }]),
    });
  }

  /** Asks once a second until there is an answer or the deadline passes; an answer for an older message is ignored. */
  private poll(id: string): void {
    this.http.get<MessageView>(`${MESSAGES}/${id}`).subscribe({
      next: (message) => {
        if (id !== this.messageId) {
          return;
        }
        if (message.status === 'PENDING') {
          this.timer = setTimeout(() => this.poll(id), POLL_MS);
          return;
        }
        this.stopTimers();
        if (message.status === 'PROPOSED' && message.periods.length > 0) {
          this.periods.set(message.periods.map(toEditable));
          this.state.set('proposed');
          if (this.page.contains(document.activeElement) || document.activeElement === document.body) {
            this.focus('.proposal'); // read out; not when the member is already in the form
          }
          return;
        }
        // No dates in the text (SCRUM-89 AC1), or nobody read it (SCRUM-182): its copy on the server is deleted now; the
        // box keeps it for the form.
        this.state.set(READ.has(message.method ?? '') ? 'nothing' : 'unread');
        this.forget(id);
        this.byHand.emit();
      },
      error: () => {
        if (id === this.messageId) {
          this.timer = setTimeout(() => this.poll(id), POLL_MS);
        }
      },
    });
  }

  /** No answer within READ_DEADLINE_MS of sending (SCRUM-89 AC3): stop asking, then discard, so a late result is unused. */
  private tooLate(): void {
    this.deadline = null;
    const id = this.messageId;
    if (id === null) {
      return;
    }
    this.stopTimers();
    this.state.set('late');
    this.forget(id);
    this.byHand.emit();
  }

  /** Deletes the message and its free text on the server; from now on its answers are ignored here. */
  private forget(id: string): void {
    this.messageId = null;
    this.http.delete(`${MESSAGES}/${id}`).subscribe({ error: () => undefined });
  }

  private localErrors(): InvalidField[] {
    const errors: InvalidField[] = [];
    this.periods().forEach((period, i) => {
      if (period.startDate === '' || period.endDate === '') {
        errors.push({ field: this.path(i, period.startDate === '' ? 'startDate' : 'endDate'), code: 'required' });
      } else if (period.endDate < period.startDate) {
        errors.push({ field: this.path(i, 'endDate'), code: 'ends_before_start' });
      }
      if ((period.startTime === '') !== (period.endTime === '')) {
        errors.push({ field: this.path(i, period.startTime === '' ? 'startTime' : 'endTime'), code: 'required' });
      }
    });
    return errors;
  }

  /** Shows the problems; one of a field opens "Change dates", where the field is. */
  private showErrors(errors: InvalidField[]): void {
    this.errors.set(errors);
    if (errors.length > 0 && this.proposalError() === null) {
      this.editing.set(true);
      focusFirstInvalid(this.page, this.injector);
    }
  }

  private focus(selector: string): void {
    afterNextRender(() => this.page.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }

  private reset(): void {
    this.stopTimers();
    this.messageId = null;
    this.text = '';
    this.periods.set([]);
    this.errors.set([]);
    this.editing.set(false);
    this.state.set('idle');
  }

  private stopTimers(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.deadline !== null) {
      clearTimeout(this.deadline);
      this.deadline = null;
    }
  }

  /** 409 ai_off: AI was turned off after the page was opened (SCRUM-89 AC2). */
  private isAiOff(error: unknown): boolean {
    return error instanceof HttpErrorResponse && error.status === 409
      && this.apiErrors(error, 'not_sent').some((field) => field.code === 'ai_off');
  }

  private sendProblem(error: unknown): string {
    if (error instanceof HttpErrorResponse && error.status === 429) {
      this.byHand.emit();
      return 'You sent 10 messages in the last hour. Try again later, or pick the dates below.';
    }
    const [first] = this.apiErrors(error, 'not_sent');
    return ERRORS[first.code] ?? 'Not sent. Try again.';
  }

  /** The errors of the API's answer, or one with the given code when it has none. */
  private apiErrors(error: unknown, code: string): InvalidField[] {
    const body = error instanceof HttpErrorResponse ? (error.error as { errors?: InvalidField[] } | null) : null;
    return body?.errors && body.errors.length > 0 ? body.errors : [{ field: 'message', code }];
  }
}

function toEditable(period: ProposedPeriod): PeriodDates {
  return {
    startDate: period.startDate,
    endDate: period.endDate,
    weekdays: period.weekdays ?? [],
    startTime: period.startTime ?? '',
    endTime: period.endTime ?? '',
  };
}

function toProposed(period: PeriodDates): ProposedPeriod {
  const proposed: ProposedPeriod = { startDate: period.startDate, endDate: period.endDate };
  if (period.weekdays.length > 0) {
    proposed.weekdays = period.weekdays;
  }
  if (period.startTime !== '' && period.endTime !== '') {
    proposed.startTime = period.startTime;
    proposed.endTime = period.endTime;
  }
  return proposed;
}
