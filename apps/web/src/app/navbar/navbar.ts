import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { IsActiveMatchOptions, RouterLink, RouterLinkActive } from '@angular/router';
import { AccessRole, AuthService } from '../auth/auth.service';
import { MyServiceType } from '../extra-hours/my-service-type';
import { NotificationBell } from '../notifications/notification-bell';
import { AccountMenu } from './account-menu';

interface NavLink {
  path: string;
  label: string;
  icon: string;
  roles?: readonly AccessRole[];
  extraHours?: true; // Supervisors and professionals only (SCRUM-84), and who Escala could not check (SCRUM-182)
}

const LINKS: readonly NavLink[] = [
  { path: '/', label: 'Schedule', icon: 'calendar_month' },
  { path: '/unavailability', label: "When I can't", icon: 'event_busy' },
  { path: '/extra-hours', label: 'Extra hours', icon: 'schedule', extraHours: true },
  { path: '/members', label: 'Members', icon: 'group', roles: ['SUPERVISOR', 'ADMIN'] },
  { path: '/settings', label: 'Settings', icon: 'settings', roles: ['ADMIN'] },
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

  // When their own record did not load, the page says so and can try again
  private readonly registersExtraHours = computed(
    () => this.serviceType.professional() ?? this.serviceType.error() !== null,
  );

  protected readonly links = computed(() => {
    const role = this.auth.session()?.role;
    return LINKS.filter(
      (link) =>
        (!link.roles || (role !== undefined && link.roles.includes(role))) &&
        (!link.extraHours || this.auth.isSupervisor() || this.registersExtraHours()),
    );
  });
}
