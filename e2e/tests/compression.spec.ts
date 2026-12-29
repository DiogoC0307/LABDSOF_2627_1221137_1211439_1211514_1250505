import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { IncomingHttpHeaders, get } from 'node:http';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

/**
 * nginx sends the app compressed, and nothing of the API (SCRUM-190). Asked with Node's own client, which adds no
 * Accept-Encoding and opens nothing by itself, so the answer is seen as it came.
 */

const COMPRESSED = /\.(?:js|css|html|json|webmanifest|svg)$/;
const SUPERVISOR = '00000000-0000-4000-8000-000000000002';

/** The nginx configuration of each environment. The image has none of its own. */
const CONFIGURATIONS = [
  'infra/compose/nginx.conf',
  'infra/k8s/dev/web/configmap.yaml',
  'infra/k8s/qa/web/configmap.yaml',
  'infra/k8s/prod/web/configmap.yaml',
];

interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

function ask(url: string, headers: Record<string, string> = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    get(url, { headers }, (response) => {
      const parts: Buffer[] = [];
      response.on('data', (part: Buffer) => parts.push(part));
      response.on('end', () => resolve({ status: response.statusCode!, headers: response.headers, body: Buffer.concat(parts) }));
      response.on('error', reject);
    }).on('error', reject);
  });
}

/** From "location / {" to the "}" that closes it, whatever is inside, without the indentation of the file. */
function locationOfTheApp(configuration: string): string[] {
  const start = configuration.indexOf('location / {');
  let open = 0;
  for (let at = start; start >= 0 && at < configuration.length; at++) {
    open += configuration[at] === '{' ? 1 : configuration[at] === '}' ? -1 : 0;
    if (open === 0 && configuration[at] === '}') {
      return configuration
        .slice(start, at + 1)
        .split(/\r?\n/)
        .map((line) => line.trim());
    }
  }
  return [];
}

test.describe('The app goes compressed (SCRUM-190)', () => {
  test('TC-SCRUM-190-11 the scripts, styles, pages and SVG come compressed to who accepts it, the images and fonts as they are', async ({
    baseURL,
  }) => {
    const { hashTable } = JSON.parse((await ask(`${baseURL}/ngsw.json`)).body.toString()) as { hashTable: Record<string, string> };
    // The files that the service worker keeps, its own two, and a page of the app, which is index.html too
    const files = [...Object.keys(hashTable), '/ngsw.json', '/ngsw-worker.js', '/', '/members'];
    expect(files).toEqual(expect.arrayContaining(['/index.html', '/manifest.webmanifest', expect.stringMatching(/^\/main-.+\.js$/)]));
    let compressed = 0;
    for (const file of files) {
      const plain = await ask(baseURL + file);
      const asked = await ask(baseURL + file, { 'Accept-Encoding': 'gzip, deflate, br' });
      expect([plain.status, asked.status], file).toEqual([200, 200]);
      expect(plain.headers['content-encoding'], `${file}, with no Accept-Encoding`).toBeUndefined();
      expect(asked.headers['content-type'], file).toBe(plain.headers['content-type']);
      if (COMPRESSED.test(file) || !file.includes('.')) {
        compressed++;
        expect(asked.headers['content-encoding'], file).toBe('gzip');
        expect([plain.headers.vary, asked.headers.vary], file).toEqual(['Accept-Encoding', 'Accept-Encoding']);
        expect(asked.body.length, file).toBeLessThan(plain.body.length);
        expect(gunzipSync(asked.body).equals(plain.body), `${file} is the same file`).toBe(true);
      } else {
        expect(file).toMatch(/\.(?:png|woff2|ico)$/);
        expect(asked.headers['content-encoding'], file).toBeUndefined();
      }
    }
    expect(compressed).toBeGreaterThan(8);

    // Also for a request that a proxy marked: in the cluster, Traefik is in front of nginx
    const proxied = await ask(`${baseURL}/index.html`, { 'Accept-Encoding': 'gzip', Via: '1.1 proxy' });
    expect(proxied.headers['content-encoding']).toBe('gzip');
  });

  test('TC-SCRUM-190-12 an answer of the API is never compressed', async ({ baseURL, request }) => {
    const signIn = await request.post('/api/v1/auth/mock-sign-in', { data: { memberId: SUPERVISOR } });
    const { token } = (await signIn.json()) as { token: string };
    const members = await ask(`${baseURL}/api/v1/members`, { 'Accept-Encoding': 'gzip', Authorization: `Bearer ${token}` });
    expect(members.status).toBe(200);
    expect(members.headers['content-type']).toContain('application/json');
    expect(members.headers['content-encoding']).toBeUndefined();
    expect(members.body.length, 'long enough to be compressed, if it were on').toBeGreaterThan(500);
    expect(members.headers.vary ?? '').not.toContain('Accept-Encoding');
  });

  test('TC-SCRUM-190-13 Compose, dev, qa and prod serve the app in the same way, and compress nothing else', () => {
    const files = CONFIGURATIONS.map((file) => readFileSync(join(__dirname, '../..', file), 'utf8'));
    const [compose, ...others] = files.map(locationOfTheApp);
    expect(compose).toContain('gzip on;');
    CONFIGURATIONS.slice(1).forEach((file, index) => expect(others[index], file).toEqual(compose));
    // wherever they are, also after another directive on the same line
    const directives = (text: string) => text.replace(/#.*/g, '').match(/\bgzip\w*/g)?.length;
    files.forEach((text, index) => expect(directives(text), CONFIGURATIONS[index]).toBe(directives(compose.join('\n'))));
  });
});
