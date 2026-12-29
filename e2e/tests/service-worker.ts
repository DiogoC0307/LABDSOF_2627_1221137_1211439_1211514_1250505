import { expect, type Page } from '@playwright/test';

/** Waits until the service worker answers for the page and has kept the app and its icons, so it opens offline. */
export async function appKeptOffline(page: Page): Promise<void> {
  // the service worker starts once the app is stable, within 30 s, and then fetches the app and its icons
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const app = Array.from(document.querySelectorAll('script[src], link[rel="stylesheet"]'), (each) =>
            each instanceof HTMLScriptElement ? each.src : (each as HTMLLinkElement).href,
          );
          // and the pages that open later, which are not on this one (SCRUM-190)
          const { assetGroups } = (await (await fetch('/ngsw.json')).json()) as {
            assetGroups: { installMode: string; urls: string[] }[];
          };
          const listed = assetGroups.filter((group) => group.installMode === 'prefetch').flatMap((group) => group.urls);
          const files = ['/index.html', '/icons/material-symbols.woff2', ...app, ...listed];
          const cached = await Promise.all(files.map((file) => caches.match(file)));
          return navigator.serviceWorker.controller !== null && cached.every((file) => file !== undefined);
        }),
      { message: 'the app and its icons, kept by the service worker', timeout: 45_000 },
    )
    .toBe(true);
}

/** The API's answers that the service worker has kept on the device. */
export function apiAnswersKept(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const names = await caches.keys();
    const kept = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
    return kept.flat().map((request) => new URL(request.url).pathname).filter((path) => path.startsWith('/api/'));
  });
}
