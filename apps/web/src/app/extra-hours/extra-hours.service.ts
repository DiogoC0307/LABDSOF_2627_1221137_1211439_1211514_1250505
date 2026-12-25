import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export type ExtraHoursKind = 'EXTENSION' | 'CALL_OUT';
export type ExtraHoursStatus = 'IN_PROGRESS' | 'WAITING' | 'APPROVED' | 'REJECTED' | 'CONTESTED' | 'REJECTED_AGAIN';

/** A shift extension or an off-hours call-out, as its member reads it (SCRUM-84). */
export interface ExtraHours {
  id: string;
  kind: ExtraHoursKind;
  status: ExtraHoursStatus;
  /** The start of the shift an extension follows; the shift ended at startsAt. */
  shiftStartsAt: string | null;
  startsAt: string;
  endsAt: string | null;
  reason: string;
  rejectionReason: string | null;
  contestComment: string | null;
  finalRejectionReason: string | null;
  decidedAt: string | null;
}

/** The member's extra hours in one week of a request; approvedMinutes leaves this request out. */
export interface WeekExtraHours {
  week: string;
  approvedMinutes: number;
  requestMinutes: number;
  limitHours: number;
  overLimit: boolean;
}

/** A request as a supervisor reads it. The version goes back with the decision. */
export interface ExtraHoursReview {
  memberName: string;
  version: number;
  request: ExtraHours;
  weeks: WeekExtraHours[];
}

export interface ExtraHoursReviews {
  toDecide: ExtraHoursReview[];
  decided: ExtraHoursReview[];
}

export type ExtraHoursRegistration =
  | { kind: 'EXTENSION'; slotId: string; endsAt: string | null; reason: string }
  | { kind: 'CALL_OUT'; startsAt: string; endsAt: string | null; reason: string };

const BASE = '/api/v1/extra-hours';

/** The extra hours API (SCRUM-84). */
@Injectable({ providedIn: 'root' })
export class ExtraHoursService {
  private readonly http = inject(HttpClient);

  mine(): Observable<ExtraHours[]> {
    return this.http.get<ExtraHours[]>(BASE);
  }

  register(registration: ExtraHoursRegistration): Observable<ExtraHours> {
    return this.http.post<ExtraHours>(BASE, registration);
  }

  addEnd(id: string, endsAt: string): Observable<ExtraHours> {
    return this.http.post<ExtraHours>(`${BASE}/${id}/end`, { endsAt });
  }

  contest(id: string, comment: string): Observable<ExtraHours> {
    return this.http.post<ExtraHours>(`${BASE}/${id}/contest`, { comment });
  }

  reviews(): Observable<ExtraHoursReviews> {
    return this.http.get<ExtraHoursReviews>(`${BASE}/reviews`);
  }

  approve(review: ExtraHoursReview): Observable<ExtraHoursReview> {
    return this.http.post<ExtraHoursReview>(`${BASE}/${review.request.id}/approve`, { version: review.version });
  }

  reject(review: ExtraHoursReview, reason: string): Observable<ExtraHoursReview> {
    return this.http.post<ExtraHoursReview>(`${BASE}/${review.request.id}/reject`, { version: review.version, reason });
  }
}
