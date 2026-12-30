import { expect, type Page } from '@playwright/test';
import { type Answers, openWeek } from './made-up-week';

/**
 * Made-up notifications for the bell (SCRUM-184), over the made-up week of 24 December 2026, 10:00. What the page asks
 * escala-api about them is answered here, so nothing is saved. The people do not exist.
 */
const DAY = (date: string) => ({ startsAt: `${date}T08:00:00Z`, endsAt: `${date}T20:00:00Z` });
const BEFORE = (date: string) => ({ previousStartsAt: `${date}T08:00:00Z`, previousEndsAt: `${date}T20:00:00Z` });
const WEEK = '2026-W52';

/** Three to answer, newest last, among others that are only told. */
const MEMBER_LIST = [
  {
    id: 'published',
    type: 'WEEKLY_SCHEDULE_PUBLISHED',
    shiftCount: 3,
    createdAt: '2026-12-24T09:55:00Z',
    read: false,
  },
  {
    id: 'swap',
    type: 'SWAP_REQUESTED',
    swapRequestId: 'swap-1',
    role: 'CREW_MEMBER',
    counterpartRole: 'CREW_MEMBER',
    ...DAY('2026-12-27'),
    ...BEFORE('2026-12-26'),
    createdAt: '2026-12-24T07:30:00Z',
    read: true,
  },
  {
    id: 'cover',
    type: 'COVER_REQUESTED',
    coverRequestId: 'cover-1',
    role: 'CREW_MEMBER',
    ...DAY('2026-12-27'),
    createdAt: '2026-12-24T09:00:00Z',
    read: false,
  },
  {
    id: 'presence',
    type: 'SHIFT_CONFIRMATION_REQUESTED',
    slotId: 'sat-3',
    ...DAY('2026-12-26'),
    createdAt: '2026-12-24T08:55:00Z',
    read: false,
  },
  {
    id: 'swap-done',
    type: 'SWAP_APPLIED',
    swapRequestId: 'swap-0',
    role: 'CREW_MEMBER',
    counterpartRole: 'CREW_MEMBER',
    ...DAY('2026-12-24'),
    ...BEFORE('2026-12-23'),
    createdAt: '2026-12-16T09:00:00Z',
    read: true,
  },
];

const SUPERVISOR_LIST = [
  {
    id: 'opened',
    type: 'SLOT_OPENED',
    reason: 'CANNOT_COME',
    role: 'DRIVER',
    ...DAY('2026-12-26'),
    createdAt: '2026-12-24T09:55:00Z',
    read: false,
  },
  {
    id: 'approve-swap',
    type: 'SWAP_APPROVAL_REQUESTED',
    swapRequestId: 'swap-2',
    role: 'DRIVER',
    counterpartRole: 'DRIVER',
    ...DAY('2026-12-27'),
    ...BEFORE('2026-12-26'),
    createdAt: '2026-12-24T09:00:00Z',
    read: false,
  },
  {
    id: 'approve-cover',
    type: 'COVER_APPROVAL_REQUESTED',
    coverRequestId: 'cover-2',
    role: 'DRIVER',
    ...DAY('2026-12-26'),
    createdAt: '2026-12-24T08:00:00Z',
    read: true,
  },
];

const EXTRA = { extraHoursId: 'extra-1', startsAt: '2026-12-23T20:00:00Z', endsAt: '2026-12-23T22:30:00Z' };

/** What the supervisor is told about extra hours (SCRUM-84) and about a member who covers often (SCRUM-83), newest first. */
export const SUPERVISOR_TOLD: MadeUpNotification[] = [
  { id: 'extra', type: 'EXTRA_HOURS_REQUESTED', ...EXTRA, createdAt: '2026-12-24T09:55:00Z', read: false },
  {
    id: 'overload',
    type: 'COVER_OVERLOAD',
    shiftCount: 5,
    // The API writes the sentence
    note: "Inês Moreira has covered 5 shifts in December, more than twice the corps' average (2). Consider asking other members.",
    createdAt: '2026-12-24T09:40:00Z',
    read: false,
  },
  { ...SUPERVISOR_LIST[1], id: 'approve-swap' },
  {
    id: 'contested',
    type: 'EXTRA_HOURS_CONTESTED',
    ...EXTRA,
    extraHoursId: 'extra-2',
    createdAt: '2026-12-23T18:00:00Z',
    read: true,
  },
];

const SWAP = {
  id: 'swap-1',
  status: 'PENDING',
  requesterId: 'm-filipe-simões',
  requesterName: 'Filipe Simões',
  requesterRole: 'CREW_MEMBER',
  requesterStartsAt: '2026-12-27T08:00:00Z',
  requesterEndsAt: '2026-12-27T20:00:00Z',
  requesterSlotId: 'sun-2',
  colleagueName: 'Synthetic Member',
  colleagueRole: 'CREW_MEMBER',
  colleagueStartsAt: '2026-12-26T08:00:00Z',
  colleagueEndsAt: '2026-12-26T20:00:00Z',
  colleagueSlotId: 'sat-3',
  week: WEEK,
};

/** Colleagues with a shift to exchange for the member's Saturday, as GET /api/v1/swaps/options answers. */
const OPTIONS = [
  { slotId: 'sun-2', memberId: 'm-filipe', memberName: 'Filipe Simões', role: 'CREW_MEMBER', ...DAY('2026-12-27') },
  {
    slotId: 'thu-night-2',
    memberId: 'm-ines',
    memberName: 'Inês Moreira',
    role: 'CREW_MEMBER',
    startsAt: '2026-12-24T20:00:00Z',
    endsAt: '2026-12-25T08:00:00Z',
  },
  { slotId: 'sun-3', memberId: 'm-sofia', memberName: 'Sofia Lemos', role: 'CREW_MEMBER', ...DAY('2026-12-27') },
];

export interface MadeUpNotification {
  id: string;
  type: string;
  createdAt: string;
  read: boolean;
  [field: string]: unknown;
}

export const bell = (page: Page) => page.getByRole('button', { name: /^Notifications/ });
export const list = (page: Page) => page.getByRole('dialog', { name: 'Notifications' });
/** One notification of the open list, by a text of it. */
export const item = (page: Page, text: string | RegExp) => list(page).getByRole('listitem').filter({ hasText: text });

/**
 * Opens the Schedule with made-up notifications, signed in, the list still closed. Returns the writes the page asks
 * for ("POST swaps/swap-1/decline", "sat-3 COMING"), as they happen; what is read, answered or cleared is kept until the
 * page is closed.
 */
export async function openWithNotifications(
  page: Page,
  who: 'Synthetic Member' | 'Synthetic Supervisor',
  notifications: MadeUpNotification[] = who === 'Synthetic Member' ? MEMBER_LIST : SUPERVISOR_LIST,
  swapWith = SWAP.requesterName, // Who asks for the swap, in the dialog
  answers: Answers = {},
): Promise<string[]> {
  const all: MadeUpNotification[] = structuredClone(notifications);
  const swap: Record<string, unknown> = { ...SWAP, requesterName: swapWith };
  let sent: string[] = []; // openWeek's own list once it opens, so the answers to a shift are in it too
  const note = (method: string, path: string, body: unknown) =>
    sent.push(`${method} ${path}${body ? ` ${JSON.stringify(body)}` : ''}`);

  // As in the API (SCRUM-228): what waits for the member, which can't be cleared
  const needsAnswer = ({ type, read }: MadeUpNotification) =>
    type === 'COVER_REQUESTED' ? !read : type === 'SWAP_REQUESTED' ? swap['status'] === 'PENDING' : /CONFIRMATION_R|APPROVAL_R/.test(type);
  await page.route('**/api/v1/notifications', (route) =>
    route.fulfill({
      json: all
        .filter((each) => !each['clearedAt'])
        .map((each) => ({ week: WEEK, needsAnswer: needsAnswer(each), ...each })),
    }),
  );
  let clears = 0;
  await page.route(/\/api\/v1\/notifications\/(?:[^/]+\/)?clear(?:\/undo)?$/, (route) => {
    const path = new URL(route.request().url()).pathname.split('/api/v1/notifications/')[1];
    const body = route.request().postDataJSON();
    note('POST', `notifications/${path}`, body);
    if (path === 'clear/undo') {
      all.filter((each) => each['clearedAt'] === body.clearedAt).forEach((each) => delete each['clearedAt']);
      return route.fulfill({ status: 204 });
    }
    const clearedAt = `2026-12-24T10:00:00.${String(++clears).padStart(6, '0')}Z`;
    const chosen = path === 'clear' ? all.filter((each) => each.createdAt <= body.upTo) : all.filter(({ id }) => `${id}/clear` === path);
    chosen.filter((each) => !each['clearedAt'] && !needsAnswer(each)).forEach((each) => (each['clearedAt'] = clearedAt));
    return route.fulfill({ json: { clearedAt } });
  });
  await page.route(/\/api\/v1\/notifications\/(?:[^/]+\/)?read$/, (route) => {
    const path = new URL(route.request().url()).pathname.split('/api/v1/')[1];
    note('POST', path, null);
    const id = path.split('/').at(-2);
    all.filter((each) => id === 'notifications' || each.id === id).forEach((each) => (each.read = true));
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/v1/cover-requests/**', (route) => {
    if (route.request().method() === 'POST') {
      note('POST', new URL(route.request().url()).pathname.split('/api/v1/')[1], route.request().postDataJSON());
      return route.fulfill({ json: {} });
    }
    return route.fulfill({
      json: {
        id: 'cover-2',
        status: 'AWAITING',
        vacatedMemberName: 'Bruno Lopes',
        awaitingMemberId: 'm-tiago-vaz',
        awaitingMemberName: 'Tiago Vaz',
      },
    });
  });
  await page.route('**/api/v1/swaps/**', (route) => {
    const url = new URL(route.request().url());
    const [, id, action] = url.pathname.split('/api/v1/')[1].split('/');
    if (route.request().method() === 'POST') {
      note('POST', `swaps/${id}/${action}`, route.request().postDataJSON());
      swap['status'] = { accept: 'ACCEPTED', decline: 'DECLINED', approve: 'ACCEPTED', reject: 'REJECTED' }[action];
    } else if (id === 'options') {
      return route.fulfill({ json: OPTIONS });
    }
    return route.fulfill({
      json:
        id === 'swap-2'
          ? { ...swap, id, status: 'AWAITING_APPROVAL', requesterName: 'Bruno Lopes', colleagueName: 'Duarte Matos' }
          : swap,
    });
  });
  await page.route('**/api/v1/swaps', (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({ json: [] }); // No swap asked for before
    }
    note('POST', 'swaps', route.request().postDataJSON());
    return route.fulfill({ status: 201, json: swap });
  });
  sent = await openWeek(page, who, answers);
  // The member of the made-up swap is whoever signed in
  swap['colleagueId'] = await page.evaluate(() => JSON.parse(localStorage.getItem('escala.session')!).memberId);
  await expect(bell(page)).toHaveAccessibleName(/unread/);
  return sent;
}
