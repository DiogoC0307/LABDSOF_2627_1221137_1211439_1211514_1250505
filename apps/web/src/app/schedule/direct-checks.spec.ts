import { TestBed } from '@angular/core/testing';
import { http, testProviders } from '../testing/test-support';
import { DirectCandidate, DirectChecks } from './direct-checks';

const CHECKS = '/api/v1/cover-requests/c-1/direct-checks';

/** Who can be assigned directly is asked of the eligibility worker, also on a slow network (SCRUM-230). */
describe('DirectChecks', () => {
  const checking = { status: 'CHECKING', candidates: [] };
  const candidates: DirectCandidate[] = [
    { memberId: 'm-ana', memberName: 'Synthetic Ana', checkId: 'check-ana', result: 'ELIGIBLE', rules: [] },
  ];
  const done = { status: 'DONE', candidates };
  const read = { method: 'GET', url: CHECKS };
  let answer: DirectCandidate[] | 'failed' | undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: testProviders });
    answer = undefined;
    TestBed.inject(DirectChecks)
      .check('c-1')
      .subscribe({ next: (checked) => (answer = checked), error: () => (answer = 'failed') });
    http().expectOne({ method: 'POST', url: CHECKS }).flush(checking);
  });

  afterEach(() => {
    http().verify();
    vi.useRealTimers();
  });

  it('TC-SCRUM-230-06 waits for an answer that takes 3 seconds', () => {
    vi.advanceTimersByTime(500);
    const slow = http().expectOne(read);
    vi.advanceTimersByTime(3000);
    http().expectNone(read); // One question at a time
    expect(slow.cancelled).toBe(false);

    slow.flush(done);
    expect(answer).toEqual(candidates);
  });

  it('TC-SCRUM-230-07 asks again after an answer that failed', () => {
    vi.advanceTimersByTime(500);
    http().expectOne(read).error(new ProgressEvent('error'));
    expect(answer).toBeUndefined();

    vi.advanceTimersByTime(500);
    http().expectOne(read).flush(done);
    expect(answer).toEqual(candidates);
  });

  it('TC-SCRUM-230-08 asks every half second when the answers are fast, and still gives up after 20 seconds', () => {
    for (let tick = 0; tick < 38; tick++) {
      vi.advanceTimersByTime(499);
      http().expectNone(read);
      vi.advanceTimersByTime(1);
      http().expectOne(read).flush(checking);
    }
    vi.advanceTimersByTime(500);
    const never = http().expectOne(read);
    vi.advanceTimersByTime(499);
    expect(answer).toBeUndefined();

    vi.advanceTimersByTime(1);
    expect(answer).toBe('failed');
    expect(never.cancelled).toBe(true);
  });
});
