import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { routes } from '../app.routes';
import { authInterceptor } from '../auth/auth.interceptor';
import { MyServiceType } from '../extra-hours/my-service-type';

/** Test helpers shared by the specs (synthetic data only). */

export const SESSION_KEY = 'escala.session';

export const users = [
  { id: '00000000-0000-4000-8000-000000000001', fullName: 'Synthetic Member', role: 'MEMBER' },
  { id: '00000000-0000-4000-8000-000000000002', fullName: 'Synthetic Supervisor', role: 'SUPERVISOR' },
  { id: '00000000-0000-4000-8000-000000000003', fullName: 'Synthetic Admin', role: 'ADMIN' },
];

export function signInAs(role: string): void {
  const user = users.find((candidate) => candidate.role === role)!;
  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ token: `mock.${role}`, memberId: user.id, role, fullName: user.fullName }),
  );
}

/** The signed-in user as a professional or not, without the request that reads it (SCRUM-84). */
export function serviceType(professional: boolean) {
  return { provide: MyServiceType, useFactory: () => ({ professional: signal(professional).asReadonly() }) };
}

/** The signed-in user is a volunteer, unless a spec provides serviceType(true) after these. */
export const testProviders = [
  provideHttpClient(withInterceptors([authInterceptor])),
  provideHttpClientTesting(),
  provideRouter(routes),
  serviceType(false),
];

export function http(): HttpTestingController {
  return TestBed.inject(HttpTestingController);
}

/** No cached RCM yet. Flushed when a supervisor opens the schedule (SCRUM-76). */
export const emptyRisk = {
  dico: '1312',
  rcm: null,
  fetchedAt: null,
  dataAgeHours: null,
  source: 'IPMA',
  assumedHigher: false,
};

/** The schedule asks for today's risk only for a supervisor. */
export function flushRosterRisk(): void {
  const raw = localStorage.getItem(SESSION_KEY);
  if (raw?.includes('"role":"SUPERVISOR"')) {
    http().expectOne('/api/v1/risk/today').flush(emptyRisk);
  }
}

/** Whether a request is the Schedule page's: GET /api/v1/piquetes?week= (SCRUM-65). */
export function isWeekRequest(req: { url: string; params: { has(name: string): boolean } }): boolean {
  return req.url === '/api/v1/piquetes' && req.params.has('week');
}

/** The one request the Schedule page makes for its week. */
export function weekRequest() {
  return http().expectOne(isWeekRequest);
}

/**
 * Answers, with an empty week, any request the Schedule page made for its week, and the supervisor's draft of it
 * (none). Specs that open the Schedule page for something else call it before http().verify();
 * week-schedule.spec.ts tests the week view itself.
 */
export function flushWeekRequests(): void {
  http()
    .match(isWeekRequest)
    .forEach((request) => request.flush([]));
  flushDraftRequests();
}

/** Whether a request is for the supervisor's draft of a week: /api/v1/schedule-drafts/{week} (SCRUM-170). */
export function isDraftRequest(req: { url: string }): boolean {
  return req.url.startsWith('/api/v1/schedule-drafts/');
}

/** Whether a request is for a member's own cover balance: /api/v1/members/{id}/cover-balance (SCRUM-82). */
export function isCoverBalanceRequest(req: { url: string }): boolean {
  return /^\/api\/v1\/members\/[^/]+\/cover-balance$/.test(req.url);
}

/** Whether a request is for the admin's certifications to renew (SCRUM-81). */
export function isExpiringCertificationsRequest(req: { url: string }): boolean {
  return req.url === '/api/v1/expiring-certifications';
}

/** Nothing to renew: the Members page shows no box (SCRUM-81). */
export const noExpiringCertifications = { today: '2026-12-26', withinDays: 30, certifications: [] };

/** A member with no covers, and the card shown (SCRUM-82). */
export const emptyCoverBalance = { given: 0, received: 0, hidden: false, since: '2025-11-25T10:00:00Z' };

/**
 * Answers every request for the supervisor's drafts until none is left: a read finds no draft (404), a save or a
 * discard succeeds. A save answered can send the next one, so it goes round again. The cover balance that My Shifts
 * reads (SCRUM-82) is answered too, as a member with no covers, and the admin's certifications to renew on the Members
 * page (SCRUM-81) as none, so the pages that show them need nothing more.
 */
export function flushDraftRequests(): void {
  for (let round = 0; round < 20; round++) {
    const open = http()
      .match((req) => isDraftRequest(req) || isCoverBalanceRequest(req) || isExpiringCertificationsRequest(req))
      .filter((request) => !request.cancelled);
    if (open.length === 0) {
      return;
    }
    for (const request of open) {
      if (isCoverBalanceRequest(request.request)) {
        request.flush(emptyCoverBalance);
      } else if (isExpiringCertificationsRequest(request.request)) {
        request.flush(noExpiringCertifications);
      } else if (request.request.method === 'GET') {
        request.flush(null, { status: 404, statusText: 'Not Found' });
      } else if (request.request.method === 'PUT') {
        request.flush({ ...request.request.body, updatedAt: '2026-11-25T10:00:00Z' });
      } else {
        request.flush(null, { status: 204, statusText: 'No Content' });
      }
    }
  }
}

/**
 * Answers, with no notifications, any request the Schedule page made for its notifications
 */
export function flushNotificationRequests(): void {
  http()
    .match('/api/v1/notifications')
    .forEach((request) => request.flush([]));
}

export const pending = {
  id: 'p1',
  dutyDate: '2026-11-05',
  slots: [{ id: 's1', role: 'CREW_MEMBER', status: 'PENDING' }],
};

/** Types an input or select value the way a user does, so ngModel sees it. */
export function setValue(element: HTMLInputElement | HTMLSelectElement, value: string): void {
  element.value = value;
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input'));
}
