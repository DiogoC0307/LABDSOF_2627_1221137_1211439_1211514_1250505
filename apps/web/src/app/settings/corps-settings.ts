import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { firstValueFrom } from 'rxjs';
import { RANKS } from '../members/member.service';
import { focusFirstInvalid } from '../shared/field-error';
import { RANK_LABELS, inWords } from '../shared/labels';
import { LoadError, whyNot } from '../shared/load-error';
import { HourLimits, changedText } from './hour-limits';

/** The corps' settings as GET and PUT /api/v1/corps-settings carry them (SCRUM-74). */
export interface CorpsSettingsView {
  approvalRequired: boolean;
  approvingRank: (typeof RANKS)[number] | null;
  /** SCRUM-83: a member is warned about when their covers in a month are more than this times the average. */
  overloadMultiple?: number;
  /** SCRUM-83: and at least this many covers in the month. */
  overloadMinimum?: number;
  /** SCRUM-81: the admin sees the certifications that expire within this many days. */
  certificationWarningDays?: number;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

/**
 * The admin's settings of the corps: whether swaps and covers need the supervisor's approval, off by default (the
 * supervisor is then only informed, D-01), and, as RN11 allows, the lowest rank of a supervisor who may approve
 * (SCRUM-74); when the supervisor is warned that a member covers often (SCRUM-83); how
 * early the admin sees a certification to renew (SCRUM-81); and the hour limits and minimum rest (SCRUM-177, SCRUM-203).
 * One button saves what changed.
 */
@Component({
  selector: 'app-corps-settings',
  imports: [HourLimits, LoadError, MatButton, MatSlideToggle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './corps-settings.html',
})
export class CorpsSettings implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly injector = inject(Injector);
  private readonly page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly hourLimits = viewChild.required(HourLimits);

  protected readonly ranks = RANKS;
  protected readonly rankLabels = RANK_LABELS;
  protected readonly words = inWords;
  /** With "reduce motion", Material's switch still changes the size of its handle for 75 ms (SCRUM-189). */
  protected readonly noMotion =
    'motion-reduce:**:transition-none! motion-reduce:**:before:transition-none! motion-reduce:**:after:transition-none!';
  protected readonly settingsError = signal<string | null>(null);
  protected readonly settings = signal<CorpsSettingsView | null>(null);
  /** The settings as the API has them, to send them only when they changed. */
  private readonly stored = signal<CorpsSettingsView | null>(null);
  protected readonly changed = computed(() => changedText(this.stored()?.updatedAt));
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  /** SCRUM-83: the multiple and the minimum as typed, and what is wrong with each. */
  protected readonly overload = signal({ multiple: '2', minimum: '3' });
  protected readonly overloadErrors = signal<{ multiple?: string; minimum?: string }>({});
  /** SCRUM-81: the days as typed, and what is wrong with them. */
  protected readonly warningDays = signal('30');
  protected readonly warningDaysError = signal<string | null>(null);

  ngOnInit(): void {
    this.load();
  }

  /** Asks again only for what did not come: what the admin is writing in the rest stays. */
  protected tryAgain(limits: HourLimits): void {
    if (this.settingsError()) {
      this.load();
    }
    if (limits.loadError()) {
      limits.load();
    }
  }

  private load(): void {
    this.settingsError.set(null);
    this.http.get<CorpsSettingsView>('/api/v1/corps-settings').subscribe({
      next: (settings) => {
        this.settings.set(settings);
        this.stored.set(settings);
        this.overload.set({
          multiple: String(settings.overloadMultiple ?? 2),
          minimum: String(settings.overloadMinimum ?? 3),
        });
        this.warningDays.set(String(settings.certificationWarningDays ?? 30));
      },
      error: (error: unknown) => this.settingsError.set(`Could not load the settings. ${whyNot(error)}`),
    });
  }

  protected setApproval(on: boolean): void {
    this.saved.set(false);
    this.settings.update((current) => current && { ...current, approvalRequired: on });
  }

  protected setRank(rank: string): void {
    this.saved.set(false);
    this.settings.update(
      (current) =>
        current && {
          ...current,
          approvingRank: rank === '' ? null : (rank as CorpsSettingsView['approvingRank']),
        },
    );
  }

  protected setOverload(field: 'multiple' | 'minimum', value: string): void {
    this.saved.set(false);
    this.overload.update((current) => ({ ...current, [field]: value }));
    this.overloadErrors.update((current) => ({ ...current, [field]: undefined }));
  }

  protected setWarningDays(value: string): void {
    this.saved.set(false);
    this.warningDays.set(value);
    this.warningDaysError.set(null);
  }

  /** The hour limits first: when one is refused, nothing is saved. */
  protected async save(): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.saved.set(false);
    this.error.set(null);
    const limits = this.hourLimits();
    const overloadValid = this.checkOverload();
    const warningDaysValid = this.checkWarningDays();
    if (!limits.isValid() || !overloadValid || !warningDaysValid) {
      focusFirstInvalid(this.page, this.injector);
      return;
    }
    this.saving.set(true);
    const limitsChanged = limits.isChanged();
    let limitsSaved = false;
    try {
      if (limitsChanged) {
        await firstValueFrom(limits.save());
        limitsSaved = true;
      }
      await this.saveApproval();
      this.saved.set(true);
    } catch (error_) {
      // A limit the API refused is said under its own field
      const underItsField =
        limitsChanged &&
        !limitsSaved &&
        error_ instanceof HttpErrorResponse &&
        error_.status === 400;
      if (!underItsField) {
        this.error.set(
          limitsSaved
            ? 'The hour limits and the minimum rest were saved, but the approval setting was not. Try again.'
            : 'Could not save the settings. Try again.',
        );
      }
    } finally {
      this.saving.set(false);
    }
  }

  // SCRUM-83: from 1 to 10 with one decimal at most, and a whole number from 1 to 31; says what is wrong under each
  private checkOverload(): boolean {
    if (!this.settings()) {
      return true;
    }
    const { multiple, minimum } = this.overload();
    const errors: { multiple?: string; minimum?: string } = {};
    const times = Number(multiple.trim().replace(',', '.'));
    if (!/^\d+([.,]\d)?$/.test(multiple.trim()) || times < 1 || times > 10) {
      errors.multiple = 'Write a number from 1 to 10, with one decimal at most.';
    }
    if (!/^\d+$/.test(minimum.trim()) || Number(minimum) < 1 || Number(minimum) > 31) {
      errors.minimum = 'Write a whole number from 1 to 31.';
    }
    this.overloadErrors.set(errors);
    return !errors.multiple && !errors.minimum;
  }

  // SCRUM-81: a whole number of days from 1 to 365
  private checkWarningDays(): boolean {
    const days = this.warningDays().trim();
    const valid =
      !this.settings() || (/^\d+$/.test(days) && Number(days) >= 1 && Number(days) <= 365);
    this.warningDaysError.set(valid ? null : 'Write a whole number of days from 1 to 365.');
    return valid;
  }

  private async saveApproval(): Promise<void> {
    const [current, stored] = [this.settings(), this.stored()];
    const overloadMultiple = Number(this.overload().multiple.trim().replace(',', '.'));
    const overloadMinimum = Number(this.overload().minimum.trim());
    const certificationWarningDays = Number(this.warningDays().trim());
    if (
      !current ||
      (current.approvalRequired === stored?.approvalRequired &&
        current.approvingRank === stored.approvingRank &&
        overloadMultiple === (stored.overloadMultiple ?? 2) &&
        overloadMinimum === (stored.overloadMinimum ?? 3) &&
        certificationWarningDays === (stored.certificationWarningDays ?? 30))
    ) {
      return;
    }
    const body = {
      approvalRequired: current.approvalRequired,
      approvingRank: current.approvingRank,
      overloadMultiple,
      overloadMinimum,
      certificationWarningDays,
    };
    this.stored.set(
      await firstValueFrom(this.http.put<CorpsSettingsView>('/api/v1/corps-settings', body)),
    );
  }
}
