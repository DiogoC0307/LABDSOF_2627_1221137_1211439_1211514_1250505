import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { IsActiveMatchOptions, RouterLink, RouterLinkActive } from '@angular/router';
import { AccessRole, AuthService } from '../auth/auth.service';
import { MyServiceType } from '../extra-hours/my-service-type';
import { NotificationBell } from '../notifications/notification-bell';
import { PAGES, PageKey, SHELL } from '../shared/texts';
import { AccountMenu } from './account-menu';

interface NavLink {
  path: string;
  page: PageKey;
  icon: string;
  roles?: readonly AccessRole[];
  extraHours?: true; // Supervisors and professionals only (SCRUM-84), and who Escala could not check (SCRUM-182)
}

const LINKS: readonly NavLink[] = [
  { path: '/', page: 'schedule', icon: 'calendar_month' },
  { path: '/unavailability', page: 'unavailability', icon: 'event_busy' },
  { path: '/extra-hours', page: 'extraHours', icon: 'schedule', extraHours: true },
  { path: '/members', page: 'members', icon: 'group', roles: ['SUPERVISOR', 'ADMIN'] },
  { path: '/settings', page: 'settings', icon: 'settings', roles: ['ADMIN'] },
];

@Component({
  selector: 'app-navbar',
  imports: [RouterLink, RouterLinkActive, MatIcon, NotificationBell, AccountMenu],
  templateUrl: './navbar.html',
  styleUrl: './navbar.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: 'sticky top-0 z-10 block text-ink' },
})
export class Navbar {
  protected readonly t = SHELL;
  protected readonly pages = PAGES;
  protected readonly auth = inject(AuthService);
  private readonly serviceType = inject(MyServiceType);

  /** 
   * Schedule is active on its own path only 
   * */
  protected readonly homeActive: IsActiveMatchOptions = {
    paths: 'exact',
    queryParams: 'ignored',
    matrixParams: 'ignored',
    fragment: 'ignored',
  };

  readonly canInstall = input(false); /** True once the browser offers to install the PWA. */
  readonly install = output<void>();
  readonly signOut = output<void>();

  // What their own record says, or said the last time on this device. When it did not load, the page says so and can try
  // again. Null while nobody knows
  private readonly extraHours = computed(
    () =>
      this.auth.isSupervisor() ||
      (this.serviceType.professional() ??
        this.auth.session()?.professional ??
        (this.serviceType.error() === null ? null : true)),
  );

  /** The place of "Extra hours" is kept with nothing in it, so that no entry goes to where another one was (SCRUM-221). */
  protected readonly notKnown = computed(() => this.extraHours() === null);

  protected readonly links = computed(() => {
    const role = this.auth.session()?.role;
    return LINKS.filter(
      (link) =>
        (!link.roles || (role !== undefined && link.roles.includes(role))) &&
        (!link.extraHours || this.extraHours() !== false),
    );
  });
}
