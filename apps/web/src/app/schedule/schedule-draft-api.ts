import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, of, throwError } from 'rxjs';
import { PublicationRequest, PublishedShift } from './schedule-publication';

/** The supervisor's draft of a week as /api/v1/schedule-drafts/{week} has it (SCRUM-170). */
export interface SavedDraft {
  week: string;
  shifts: PublishedShift[];
  updatedAt: string;
}

/** The signed-in supervisor's drafts on the server, one per week. */
@Injectable({ providedIn: 'root' })
export class ScheduleDraftApi {
  private readonly http = inject(HttpClient);

  /** The saved draft of the week, or null when there is none (404). */
  get(week: string): Observable<SavedDraft | null> {
    return this.http.get<SavedDraft>(url(week)).pipe(
      catchError((error: unknown) =>
        error instanceof HttpErrorResponse && error.status === 404 ? of(null) : throwError(() => error),
      ),
    );
  }

  save(request: PublicationRequest): Observable<SavedDraft> {
    return this.http.put<SavedDraft>(url(request.week), request);
  }

  discard(week: string): Observable<unknown> {
    return this.http.delete(url(week));
  }
}

function url(week: string): string {
  return `/api/v1/schedule-drafts/${encodeURIComponent(week)}`;
}
