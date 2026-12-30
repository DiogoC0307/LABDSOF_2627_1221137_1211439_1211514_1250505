import { Type } from '@angular/core';
import { Routes } from '@angular/router';
import { roleGuard } from './auth/role.guard';
import { Schedule } from './schedule/schedule';
import { PageKey } from './shared/texts';
import { PageNotOpened } from './update/page-not-opened';

/**
 * A page that is downloaded when it opens, so that the first visit brings only the Schedule (SCRUM-190). When its
 * files do not come, the page says so and what to do.
 */
export function onDemand(load: () => Promise<Type<unknown>>): () => Promise<Type<unknown>> {
  return () => load().catch(() => PageNotOpened);
}

const memberForm = onDemand(() => import('./members/member-form').then((file) => file.MemberForm));

// Each page has its own title for the tab, the words of its menu entry or its heading, by its key in PAGES (page-title.ts)
export const routes: Routes = [
  { path: '', title: 'schedule' satisfies PageKey, component: Schedule },
  {
    path: 'members',
    title: 'members' satisfies PageKey,
    loadComponent: onDemand(() => import('./members/members-list').then((file) => file.MembersList)),
    canActivate: [roleGuard('SUPERVISOR', 'ADMIN')],
  },
  { path: 'members/new', title: 'registerMember' satisfies PageKey, loadComponent: memberForm, canActivate: [roleGuard('ADMIN')] },
  { path: 'members/:id/edit', title: 'editMember' satisfies PageKey, loadComponent: memberForm, canActivate: [roleGuard('ADMIN')] },
  {
    path: 'unavailability',
    title: 'unavailability' satisfies PageKey,
    loadComponent: onDemand(() => import('./unavailability/unavailability').then((file) => file.Unavailability)),
  },
  {
    path: 'extra-hours',
    title: 'extraHours' satisfies PageKey,
    loadComponent: onDemand(() => import('./extra-hours/extra-hours').then((file) => file.ExtraHoursPage)),
  },
  {
    path: 'settings',
    title: 'settings' satisfies PageKey,
    data: { wide: true }, // As wide while its files come, so that nothing jumps (styles.scss)
    loadComponent: onDemand(() => import('./settings/corps-settings').then((file) => file.CorpsSettings)),
    canActivate: [roleGuard('ADMIN')],
  },
  { path: '**', redirectTo: '' },
];
