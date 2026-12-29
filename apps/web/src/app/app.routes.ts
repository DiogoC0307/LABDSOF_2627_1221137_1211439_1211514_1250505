import { Type } from '@angular/core';
import { Routes } from '@angular/router';
import { roleGuard } from './auth/role.guard';
import { Schedule } from './schedule/schedule';
import { PageNotOpened } from './update/page-not-opened';

/**
 * A page that is downloaded when it opens, so that the first visit brings only the Schedule (SCRUM-190). When its
 * files do not come, the page says so and what to do.
 */
export function onDemand(load: () => Promise<Type<unknown>>): () => Promise<Type<unknown>> {
  return () => load().catch(() => PageNotOpened);
}

const memberForm = onDemand(() => import('./members/member-form').then((file) => file.MemberForm));

export const routes: Routes = [
  { path: '', component: Schedule },
  {
    path: 'members',
    loadComponent: onDemand(() => import('./members/members-list').then((file) => file.MembersList)),
    canActivate: [roleGuard('SUPERVISOR', 'ADMIN')],
  },
  { path: 'members/new', loadComponent: memberForm, canActivate: [roleGuard('ADMIN')] },
  { path: 'members/:id/edit', loadComponent: memberForm, canActivate: [roleGuard('ADMIN')] },
  {
    path: 'unavailability',
    loadComponent: onDemand(() => import('./unavailability/unavailability').then((file) => file.Unavailability)),
  },
  {
    path: 'extra-hours',
    loadComponent: onDemand(() => import('./extra-hours/extra-hours').then((file) => file.ExtraHoursPage)),
  },
  {
    path: 'settings',
    loadComponent: onDemand(() => import('./settings/corps-settings').then((file) => file.CorpsSettings)),
    canActivate: [roleGuard('ADMIN')],
  },
  { path: '**', redirectTo: '' },
];
