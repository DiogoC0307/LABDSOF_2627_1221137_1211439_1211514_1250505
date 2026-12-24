import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RANKS } from '../members/member.service';

/** The corps' settings as GET and PUT /api/v1/corps-settings carry them (SCRUM-74). */
export interface CorpsSettingsView {
  approvalRequired: boolean;
  approvingRank: (typeof RANKS)[number] | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

/**
 * The admin's settings of the corps (SCRUM-74): whether swaps and covers need the supervisor's approval, off by default
 * (the supervisor is then only informed, D-01), and, as RN11 allows, the lowest rank of a supervisor who may approve.
 */
@Component({
  selector: 'app-corps-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="top">
      <h1>Settings</h1>
    </header>

    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    }

    @if (settings(); as current) {
      <form class="settings" (submit)="$event.preventDefault(); save()">
        <label class="approval">
          <input
            type="checkbox"
            role="switch"
            name="approvalRequired"
            aria-describedby="approval-hint"
            [checked]="current.approvalRequired"
            [attr.aria-checked]="current.approvalRequired"
            (change)="setApproval($any($event.target).checked)"
          />
          Swaps and covers need the supervisor's approval
        </label>
        <p class="hint" id="approval-hint">Off: swaps and covers are applied at once and the supervisor is only informed.</p>

        @if (current.approvalRequired) {
          <label for="approvingRank">Who may approve</label>
          <select id="approvingRank" name="approvingRank" (change)="setRank($any($event.target).value)">
            <option value="" [selected]="current.approvingRank === null">Any supervisor</option>
            @for (rank of ranks; track rank) {
              <option [value]="rank" [selected]="current.approvingRank === rank">Supervisors ranked {{ rank }} or above</option>
            }
          </select>
        }

        <button type="submit" class="save" [disabled]="saving()">Save</button>
        @if (saved()) {
          <p class="saved" role="status">Saved.</p>
        }
      </form>
    }
  `,
})
export class CorpsSettings implements OnInit {
  private readonly http = inject(HttpClient);

  protected readonly ranks = RANKS;
  protected readonly settings = signal<CorpsSettingsView | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);

  ngOnInit(): void {
    this.http.get<CorpsSettingsView>('/api/v1/corps-settings').subscribe({
      next: (settings) => this.settings.set(settings),
      error: () => this.error.set('Could not load the settings.'),
    });
  }

  protected setApproval(on: boolean): void {
    this.saved.set(false);
    this.settings.update((current) => current && { ...current, approvalRequired: on });
  }

  protected setRank(rank: string): void {
    this.saved.set(false);
    this.settings.update(
      (current) => current && { ...current, approvingRank: rank === '' ? null : (rank as CorpsSettingsView['approvingRank']) },
    );
  }

  protected save(): void {
    const current = this.settings();
    if (!current || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    const body = { approvalRequired: current.approvalRequired, approvingRank: current.approvingRank };
    this.http.put<CorpsSettingsView>('/api/v1/corps-settings', body).subscribe({
      next: (settings) => {
        this.settings.set(settings);
        this.saving.set(false);
        this.saved.set(true);
      },
      error: () => {
        this.saving.set(false);
        this.error.set('Could not save the settings. Try again.');
      },
    });
  }
}
