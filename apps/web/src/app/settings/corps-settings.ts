import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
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
import { HourLimits, changedText } from './hour-limits';

/** The corps' settings as GET and PUT /api/v1/corps-settings carry them (SCRUM-74). */
export interface CorpsSettingsView {
  approvalRequired: boolean;
  approvingRank: (typeof RANKS)[number] | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

/**
 * The admin's settings of the corps: whether swaps and covers need the supervisor's approval, off by default (the
 * supervisor is then only informed, D-01), and, as RN11 allows, the lowest rank of a supervisor who may approve
 * (SCRUM-74); and the hour limits (SCRUM-177). One button saves what changed.
 */
@Component({
  selector: 'app-corps-settings',
  imports: [HourLimits, MatButton, MatSlideToggle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './corps-settings.html',
})
export class CorpsSettings implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly hourLimits = viewChild.required(HourLimits);

  protected readonly ranks = RANKS;
  protected readonly loadError = 'Could not load the settings.';
  protected readonly settings = signal<CorpsSettingsView | null>(null);
  /** The settings as the API has them, to send them only when they changed. */
  private readonly stored = signal<CorpsSettingsView | null>(null);
  protected readonly changed = computed(() => changedText(this.stored()?.updatedAt));
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);

  ngOnInit(): void {
    this.http.get<CorpsSettingsView>('/api/v1/corps-settings').subscribe({
      next: (settings) => {
        this.settings.set(settings);
        this.stored.set(settings);
      },
      error: () => this.error.set(this.loadError),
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

  /** The hour limits first: when one is refused, nothing is saved. */
  protected async save(): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.saved.set(false);
    this.error.set(null);
    const limits = this.hourLimits();
    if (!limits.isValid()) {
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
    } catch (refused) {
      // A limit the API refused is said under its own field
      const underItsField =
        limitsChanged &&
        !limitsSaved &&
        refused instanceof HttpErrorResponse &&
        refused.status === 400;
      if (!underItsField) {
        this.error.set(
          limitsSaved
            ? 'The hour limits were saved, but the approval setting was not. Try again.'
            : 'Could not save the settings. Try again.',
        );
      }
    } finally {
      this.saving.set(false);
    }
  }

  private async saveApproval(): Promise<void> {
    const [current, stored] = [this.settings(), this.stored()];
    if (
      !current ||
      (current.approvalRequired === stored?.approvalRequired &&
        current.approvingRank === stored.approvingRank)
    ) {
      return;
    }
    const body = {
      approvalRequired: current.approvalRequired,
      approvingRank: current.approvingRank,
    };
    this.stored.set(
      await firstValueFrom(this.http.put<CorpsSettingsView>('/api/v1/corps-settings', body)),
    );
  }
}
