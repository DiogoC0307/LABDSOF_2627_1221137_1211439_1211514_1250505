import { Config, Generator } from '@angular/service-worker/config';
import config from '../../ngsw-config.json';

interface NavigationUrl {
  positive: boolean;
  regex: string;
}

interface Manifest {
  navigationUrls: NavigationUrl[];
  assetGroups: { name: string; installMode: string; urls: string[]; patterns: string[] }[];
  dataGroups: unknown[];
}

/** ngsw.json as `ng build` writes it: the same Generator, with an empty dist or these files (the asset hashes do not matter here). */
async function manifest(files: string[] = []): Promise<Manifest> {
  const dist = {
    list: async () => files,
    read: async () => '',
    hash: async () => '',
    write: async () => undefined,
  };
  return (await new Generator(dist, '/').process(config as Config)) as unknown as Manifest;
}

/** The test of ngsw-worker.js (isNavigationRequest): any include pattern and no exclude pattern. */
function servesTheApp(urls: NavigationUrl[], path: string): boolean {
  const include = urls.filter((url) => url.positive).map((url) => new RegExp(url.regex));
  const exclude = urls.filter((url) => !url.positive).map((url) => new RegExp(url.regex));
  return include.some((regex) => regex.test(path)) && !exclude.some((regex) => regex.test(path));
}

/**
 * Which navigations the service worker answers with index.html (SCRUM-162). Before the fix, opening an API URL in a
 * browser with the PWA installed showed the app instead of the API's answer, e.g. /api/actuator/health/readiness.
 */
describe('Service worker navigation URLs', () => {
  it('TC-SCRUM-162-01: API URLs go to the network; app routes still get index.html, offline too', async () => {
    const { navigationUrls: urls } = await manifest();

    for (const path of [
      '/api/actuator/health',
      '/api/actuator/health/readiness',
      '/api/actuator/health/liveness',
      '/api/v1/piquetes',
      '/api/v1/risk/today',
      '/api/v1/members/00000000-0000-4000-8000-000000000001',
    ]) {
      expect(servesTheApp(urls, path), path).toBe(false);
    }

    for (const path of [
      '/',
      '/unavailability',
      '/members',
      '/members/new',
      '/members/00000000-0000-4000-8000-000000000001/edit',
      '/an-unknown-route',
      '/apiary',
    ]) {
      expect(servesTheApp(urls, path), path).toBe(true);
    }

    // Angular's defaults are kept: files and URLs with "__" are never answered with index.html.
    for (const path of ['/main-ABC123.js', '/manifest.webmanifest', '/icons/apple-touch-icon.png', '/__debug', '/a__b/c']) {
      expect(servesTheApp(urls, path), path).toBe(false);
    }
  });
});

/** The icons are part of the app: fetched with it on the first visit, and never from another site (SCRUM-183). */
describe('Service worker assets', () => {
  it('TC-SCRUM-183-03a: the icons are fetched with the app, and nothing comes from Google Fonts', async () => {
    const icons = '/icons/material-symbols.woff2';
    const { assetGroups } = await manifest(['/index.html', icons]);

    const group = assetGroups.find((each) => each.urls.includes(icons));
    expect(group?.installMode).toBe('prefetch');
    expect(assetGroups.flatMap((each) => each.patterns)).toEqual([]);
  });
});

/**
 * The service worker keeps no answer of the API (SCRUM-184): it gave the week it had kept as if the API had answered,
 * so the page could not say that it was offline, and the week stayed on the device after signing out. The app keeps the
 * last week itself, with the time it was loaded (RNF06).
 */
describe('Service worker data', () => {
  it('TC-SCRUM-184-08a: no answer of the API is kept', async () => {
    expect((await manifest()).dataGroups).toEqual([]);
  });
});
