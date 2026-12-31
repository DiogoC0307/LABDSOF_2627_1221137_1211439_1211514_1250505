import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, catchError, exhaustMap, last, map, of, switchMap, takeWhile, timeout, timer } from 'rxjs';
import { Text } from '../shared/language';
import { DIRECT } from './shift-texts';

/** A member who could be assigned directly to a place nobody took, as the rules answered now (SCRUM-86). */
export interface DirectCandidate {
  memberId: string;
  memberName: string;
  checkId: string; // Goes back with the assignment, so it is refused once the member's facts changed
  result: 'PENDING' | 'ELIGIBLE' | 'OVERRIDABLE' | 'INELIGIBLE' | 'NOT_CHECKED';
  rules: string[];
}

interface DirectChecksResponse {
  status: 'CHECKING' | 'DONE';
  candidates: DirectCandidate[];
}

export interface DirectAssignment {
  memberId: string;
  checkId: string;
  overrideConfirmed: boolean;
  reason: string;
}

const POLL_EVERY_MS = 500;
const GIVE_UP_AFTER_MS = 20_000;

@Injectable({ providedIn: 'root' })
export class DirectChecks {
  private readonly http = inject(HttpClient);

  /** Checks everyone who could take the place, and answers once all are checked. */
  check(coverRequestId: string): Observable<DirectCandidate[]> {
    const url = `/api/v1/cover-requests/${coverRequestId}/direct-checks`;
    return this.http.post<DirectChecksResponse>(url, null).pipe(
      switchMap((started) =>
        started.status === 'DONE'
          ? of(started)
          : timer(POLL_EVERY_MS, POLL_EVERY_MS).pipe(
              // A slow answer is waited for, and a read that fails is tried again at the next one (SCRUM-230)
              exhaustMap(() => this.http.get<DirectChecksResponse>(url).pipe(catchError(() => EMPTY))),
              takeWhile((checks) => checks.status !== 'DONE', true),
              last(),
              timeout({ first: GIVE_UP_AFTER_MS }),
            ),
      ),
      map((checks) => checks.candidates),
    );
  }

  assign(coverRequestId: string, assignment: DirectAssignment): Observable<unknown> {
    return this.http.post(`/api/v1/cover-requests/${coverRequestId}/assign`, assignment);
  }
}

/** Why the place can't be given to anyone any more, by the code of a 409; null when it still can. */
export function placeGone(failure: HttpErrorResponse): Text | null {
  switch (failure.status === 409 ? failure.error?.code : null) {
    case 'already_filled':
      return () => DIRECT().alreadyFilled;
    case 'awaiting_approval':
      return () => DIRECT().awaitingApproval;
    case 'closed':
      return () => DIRECT().closed;
    default:
      return null;
  }
}
