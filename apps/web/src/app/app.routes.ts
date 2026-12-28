import { Routes } from '@angular/router';
import { roleGuard } from './auth/role.guard';
import { ExtraHoursPage } from './extra-hours/extra-hours';
import { MemberForm } from './members/member-form';
import { MembersList } from './members/members-list';
import { Schedule } from './schedule/schedule';
import { CorpsSettings } from './settings/corps-settings';
import { Unavailability } from './unavailability/unavailability';

export const routes: Routes = [
  { path: '', component: Schedule },
  { path: 'members', component: MembersList, canActivate: [roleGuard('SUPERVISOR', 'ADMIN')] },
  { path: 'members/new', component: MemberForm, canActivate: [roleGuard('ADMIN')] },
  { path: 'members/:id/edit', component: MemberForm, canActivate: [roleGuard('ADMIN')] },
  { path: 'unavailability', component: Unavailability },
  { path: 'extra-hours', component: ExtraHoursPage },
  { path: 'settings', component: CorpsSettings, canActivate: [roleGuard('ADMIN')] },
  { path: '**', redirectTo: '' },
];
