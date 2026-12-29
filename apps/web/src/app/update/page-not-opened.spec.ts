import { ComponentFixture, TestBed } from '@angular/core/testing';
import { onDemand } from '../app.routes';
import { RELOAD_PAGE } from './app-update';
import { PageNotOpened } from './page-not-opened';

/** What is shown in the place of a page whose files did not come (SCRUM-190). */
describe('A page that did not open', () => {
  const reload = vi.fn();
  const fetch = vi.fn<() => Promise<{ ok: boolean }>>();

  beforeEach(() => {
    reload.mockReset();
    fetch.mockReset();
    vi.stubGlobal('fetch', fetch);
    TestBed.configureTestingModule({ providers: [{ provide: RELOAD_PAGE, useValue: reload }] });
  });

  afterEach(() => vi.unstubAllGlobals());

  const alert = (fixture: ComponentFixture<PageNotOpened>) =>
    (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent;
  const button = (fixture: ComponentFixture<PageNotOpened>) =>
    (fixture.nativeElement as HTMLElement).querySelector('button')!;

  /** The server answered, or did not. */
  async function answered(fixture: ComponentFixture<PageNotOpened>): Promise<void> {
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(alert(fixture)).not.toBe('Checking the network…');
    });
  }

  async function open(): Promise<ComponentFixture<PageNotOpened>> {
    const fixture = TestBed.createComponent(PageNotOpened);
    await answered(fixture);
    return fixture;
  }

  it('TC-SCRUM-190-10 takes the place of a page only when its files do not come', async () => {
    class Page {}
    await expect(onDemand(async () => Page)()).resolves.toBe(Page);
    await expect(onDemand(() => Promise.reject(new TypeError('Failed to fetch')))()).resolves.toBe(PageNotOpened);
  });

  it('TC-SCRUM-190-10 with no network it says so, and "Try again" loads the page again only when the server answers', async () => {
    fetch.mockRejectedValue(new TypeError('Failed to fetch'));
    const fixture = await open();
    expect(alert(fixture)).toBe('There is no network. Check it, then try again.');
    expect(button(fixture).textContent?.trim()).toBe('Try again');

    button(fixture).click();
    fixture.detectChanges();
    expect(alert(fixture)).toBe('Checking the network…');
    await answered(fixture);
    expect(alert(fixture)).toBe('There is no network. Check it, then try again.');
    expect(reload).not.toHaveBeenCalled();

    fetch.mockResolvedValue({ ok: true });
    button(fixture).click();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    // Past the service worker, which only answers a GET
    expect(fetch).toHaveBeenLastCalledWith('/index.html', { method: 'HEAD', cache: 'no-store' });
  });

  it('TC-SCRUM-190-10 when the server answers, there may be a new version, and "Reload" gets it', async () => {
    fetch.mockResolvedValue({ ok: true });
    const fixture = await open();
    expect(alert(fixture)).toBe('Reload to open it. There may be a new version of Escala.');
    expect(button(fixture).textContent?.trim()).toBe('Reload');
    expect(reload).not.toHaveBeenCalled();
    button(fixture).click();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });
});
