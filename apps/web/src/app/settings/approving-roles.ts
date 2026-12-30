import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  model,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { RANKS } from '../members/member.service';
import { ACCESS_ROLE_LABELS } from '../shared/labels';
import { SETTINGS, roleLabel } from './texts';

/** Who may approve besides the supervisors: the admins, or everyone of a rank. */
export type ApprovingRole = 'ADMIN' | (typeof RANKS)[number];

// The highest rank first: the most likely to be added
export const ROLES: readonly ApprovingRole[] = ['ADMIN', ...[...RANKS].reverse()];

/** The roles that may approve swaps and covers (RN11, SCRUM-203): the supervisors always, and those the admin adds. */
@Component({
  selector: 'app-approving-roles',
  imports: [MatButton, MatMenu, MatMenuItem, MatMenuTrigger],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h3 id="approving-roles-title" class="m-0 text-[15px] font-semibold text-ink">{{ t().whoCanApprove }}</h3>
    <ul class="m-0 mt-2 flex list-none flex-wrap gap-2 p-0" aria-labelledby="approving-roles-title">
      <li class="role px-3">{{ accessRoles().SUPERVISOR }}</li>
      @for (role of roles(); track role) {
        <li class="role pl-3">
          {{ label(role) }}
          <button type="button" class="remove" [attr.aria-label]="t().removeRole(label(role))" (click)="remove(role)">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </li>
      }
    </ul>
    <button
      mat-stroked-button
      type="button"
      class="add-role mt-3"
      disabledInteractive
      [disabled]="others().length === 0"
      [matMenuTriggerFor]="menu"
    >
      {{ t().addRole }}
    </button>
    <mat-menu #menu>
      @for (role of others(); track role) {
        <button mat-menu-item type="button" (click)="choose(role)">{{ label(role) }}</button>
      }
    </mat-menu>
  `,
  styles: `
    .role {
      display: flex;
      align-items: center;
      min-height: 44px;
      font-weight: 600;
      color: var(--mat-sys-on-surface);
      background: var(--app-tint);
      border-radius: 999px;
    }

    .remove {
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      min-height: 0;
      padding: 0;
      color: inherit;
      background: none;
      border: 0;
      border-radius: 999px;
      cursor: pointer;
    }

    .remove .icon {
      width: 18px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-linecap: round;
      stroke-width: 2;
    }
  `,
})
export class ApprovingRoles {
  protected readonly t = SETTINGS;
  protected readonly accessRoles = ACCESS_ROLE_LABELS;
  protected readonly label = roleLabel;
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly roles = model.required<ApprovingRole[]>();
  protected readonly others = computed(() => ROLES.filter((role) => !this.roles().includes(role)));

  protected choose(role: ApprovingRole): void {
    this.roles.update((roles) => ROLES.filter((each) => each === role || roles.includes(each)));
  }

  /** The focus goes to the next one, or to "Add role": the button pressed is gone. */
  protected remove(role: ApprovingRole): void {
    const at = this.roles().indexOf(role);
    this.roles.update((roles) => roles.filter((each) => each !== role));
    afterNextRender(
      () => {
        const next = this.host.querySelectorAll<HTMLElement>('.remove')[at];
        (next ?? this.host.querySelector<HTMLElement>('.add-role')!).focus();
      },
      { injector: this.injector },
    );
  }
}
