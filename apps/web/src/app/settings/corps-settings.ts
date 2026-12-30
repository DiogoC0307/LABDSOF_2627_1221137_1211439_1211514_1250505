import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { firstValueFrom } from 'rxjs';
import { focusFirstInvalid } from '../shared/field-error';
import { Text } from '../shared/language';
import { LoadError, whyNot } from '../shared/load-error';
import { COMMON, PAGES } from '../shared/texts';
import { ApprovingRole, ApprovingRoles, ROLES } from './approving-roles';
import { HourLimits } from './hour-limits';
import { NumberField } from './number-field';
import { SettingsHistory } from './settings-history';
import { SETTINGS } from './texts';

/** The corps' settings as GET and PUT /api/v1/corps-settings carry them (SCRUM-74). */
export interface CorpsSettingsView {
  approvalRequired: boolean;
  /** SCRUM-203: who may approve besides the supervisors. */
  adminsApprove?: boolean;
  approvingRanks?: Exclude<ApprovingRole, 'ADMIN'>[];
  /** SCRUM-83: a member is warned about when their covers in a month are more than this times the average. */
  overloadMultiple?: number;
  /** SCRUM-83: and at least this many covers in the month. */
  overloadMinimum?: number;
  /** SCRUM-81: the admin sees the certifications that expire within this many days. */
  certificationWarningDays?: number;
  /** SCRUM-86: how many minutes nobody has to be left to ask for a cover before the supervisor is alerted. */
  coverAlertWaitMinutes?: number;
}

/**
 * The admin's settings of the corps: whether swaps and covers need the supervisor's approval, off by default (the
 * supervisor is then only informed, D-01), and, as RN11 allows, who else may approve (SCRUM-74, SCRUM-203);
 * when the supervisor is warned that a member covers often (SCRUM-83); how
 * early the admin sees a certification to renew (SCRUM-81); how long the alert that nobody can cover waits (SCRUM-86); and the hour limits and minimum rest (SCRUM-177, SCRUM-203).
 * One button saves what changed.
 */
@Component({
  selector: 'app-corps-settings',
  imports: [ApprovingRoles, HourLimits, LoadError, MatButton, MatSlideToggle, NumberField, SettingsHistory],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './corps-settings.html',
  styleUrl: './corps-settings.css',
})
export class CorpsSettings implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly injector = inject(Injector);
  private readonly page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly hourLimits = viewChild.required(HourLimits);
  private readonly history = viewChild.required(SettingsHistory);

  protected readonly t = SETTINGS;
  protected readonly common = COMMON;
  protected readonly pages = PAGES;
  /** With "reduce motion", Material's switch still changes the size of its handle for 75 ms (SCRUM-189). */
  protected readonly noMotion =
    'motion-reduce:**:transition-none! motion-reduce:**:before:transition-none! motion-reduce:**:after:transition-none!';
  protected readonly settingsError = signal<Text | null>(null);
  protected readonly settings = signal<CorpsSettingsView | null>(null);
  /** The settings as the API has them, to send them only when they changed. */
  private readonly stored = signal<CorpsSettingsView | null>(null);
  protected readonly roles = signal<ApprovingRole[]>([]);
  protected readonly error = signal<Text | null>(null);
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  /**
   * SCRUM-83: the multiple, and the covers allowed without a warning, as typed, and what is wrong with each. The API
   * keeps the first number that warns: one more than those allowed.
   */
  protected readonly overload = signal({ multiple: '2', allowed: '2' });
  protected readonly overloadErrors = signal<{ multiple?: Text; allowed?: Text }>({});
  /** SCRUM-81: the days as typed, and what is wrong with them. */
  protected readonly warningDays = signal('30');
  protected readonly warningDaysError = signal<Text | null>(null);
  /** SCRUM-86: the minutes as typed, and what is wrong with them. */
  protected readonly alertWait = signal('0');
  protected readonly alertWaitError = signal<Text | null>(null);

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
        this.roles.set(rolesOf(settings));
        this.overload.set({
          multiple: String(settings.overloadMultiple ?? 2),
          allowed: String((settings.overloadMinimum ?? 3) - 1),
        });
        this.warningDays.set(String(settings.certificationWarningDays ?? 30));
        this.alertWait.set(String(settings.coverAlertWaitMinutes ?? 0));
      },
      error: (error: unknown) => this.settingsError.set(() => `${SETTINGS().notLoaded} ${whyNot(error)}`),
    });
  }

  protected setApproval(on: boolean): void {
    this.saved.set(false);
    this.settings.update((current) => current && { ...current, approvalRequired: on });
  }

  protected setRoles(roles: ApprovingRole[]): void {
    this.saved.set(false);
    this.roles.set(roles);
  }

  protected setOverload(field: 'multiple' | 'allowed', value: string): void {
    this.saved.set(false);
    this.overload.update((current) => ({ ...current, [field]: value }));
    this.overloadErrors.update((current) => ({ ...current, [field]: undefined }));
  }

  protected setWarningDays(value: string): void {
    this.saved.set(false);
    this.warningDays.set(value);
    this.warningDaysError.set(null);
  }

  protected setAlertWait(value: string): void {
    this.saved.set(false);
    this.alertWait.set(value);
    this.alertWaitError.set(null);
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
    const alertWaitValid = this.checkAlertWait();
    if (!limits.isValid() || !overloadValid || !warningDaysValid || !alertWaitValid) {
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
          limitsSaved ? () => SETTINGS().onlyLimitsSaved : () => SETTINGS().notSaved,
        );
      }
    } finally {
      this.saving.set(false);
      if (limitsSaved || this.saved()) {
        this.history().load();
      }
    }
  }

  // SCRUM-83: from 1 to 10 with one decimal at most, and a whole number from 0 to 30; says what is wrong under each
  private checkOverload(): boolean {
    if (!this.settings()) {
      return true;
    }
    const { multiple, allowed } = this.overload();
    const errors: { multiple?: Text; allowed?: Text } = {};
    const times = Number(multiple.trim().replace(',', '.'));
    if (!/^\d+([.,]\d)?$/.test(multiple.trim()) || times < 1 || times > 10) {
      errors.multiple = () => SETTINGS().multipleError;
    }
    if (!/^\d+$/.test(allowed.trim()) || Number(allowed) > 30) {
      errors.allowed = () => SETTINGS().allowedError;
    }
    this.overloadErrors.set(errors);
    return !errors.multiple && !errors.allowed;
  }

  // SCRUM-81: a whole number of days from 1 to 365
  private checkWarningDays(): boolean {
    const days = this.warningDays().trim();
    const valid =
      !this.settings() || (/^\d+$/.test(days) && Number(days) >= 1 && Number(days) <= 365);
    this.warningDaysError.set(valid ? null : () => SETTINGS().warningDaysError);
    return valid;
  }

  // SCRUM-86: a whole number of minutes from 0 to 120
  private checkAlertWait(): boolean {
    const minutes = this.alertWait().trim();
    const valid = !this.settings() || (/^\d+$/.test(minutes) && Number(minutes) <= 120);
    this.alertWaitError.set(valid ? null : () => SETTINGS().alertWaitError);
    return valid;
  }

  private async saveApproval(): Promise<void> {
    const [current, stored] = [this.settings(), this.stored()];
    const overloadMultiple = Number(this.overload().multiple.trim().replace(',', '.'));
    const overloadMinimum = Number(this.overload().allowed.trim()) + 1;
    const certificationWarningDays = Number(this.warningDays().trim());
    const coverAlertWaitMinutes = Number(this.alertWait().trim());
    const roles = this.roles();
    if (
      !current ||
      (current.approvalRequired === stored?.approvalRequired &&
        String(roles) === String(rolesOf(stored)) &&
        overloadMultiple === (stored.overloadMultiple ?? 2) &&
        overloadMinimum === (stored.overloadMinimum ?? 3) &&
        certificationWarningDays === (stored.certificationWarningDays ?? 30) &&
        coverAlertWaitMinutes === (stored.coverAlertWaitMinutes ?? 0))
    ) {
      return;
    }
    const body = {
      approvalRequired: current.approvalRequired,
      adminsApprove: roles.includes('ADMIN'),
      approvingRanks: roles.filter((role) => role !== 'ADMIN'),
      overloadMultiple,
      overloadMinimum,
      certificationWarningDays,
      coverAlertWaitMinutes,
    };
    this.stored.set(
      await firstValueFrom(this.http.put<CorpsSettingsView>('/api/v1/corps-settings', body)),
    );
  }
}

// The admins first, then the highest rank first, as "Add role" lists them
function rolesOf({ adminsApprove, approvingRanks = [] }: CorpsSettingsView): ApprovingRole[] {
  return ROLES.filter((role) => (role === 'ADMIN' ? adminsApprove : approvingRanks.includes(role)));
}
