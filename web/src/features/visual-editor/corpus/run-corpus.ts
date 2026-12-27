/**
 * Checks that editing any block of any page leaves the rest of the page alone.
 *
 *   node src/features/visual-editor/corpus/run-corpus.ts <docs folder> [--verbose]
 *
 * It only reads the folder, and prints page paths and line numbers, not text.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { glob, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';

import type { PageResult } from './check-page.ts';
import { required } from '../required.ts';

const WEB = path.resolve(import.meta.dirname, '../../../..');
const BROWSERS = [
  process.env.WIKI_BROWSER ?? '',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
];

type Page = { name: string; body: string };

const [folder] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
if (!folder) throw new Error('Usage: node run-corpus.ts <docs folder> [--verbose]');
const verbose = process.argv.includes('--verbose');

const pages = await loadPages(folder);
const server = await createServer({
  root: WEB,
  configFile: false,
  appType: 'mpa',
  logLevel: 'error',
  cacheDir: 'node_modules/.cache/visual-editor-corpus',
  optimizeDeps: { force: true, entries: ['src/features/visual-editor/corpus/index.html'] },
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
});
await server.listen();
const origin = required(required(server.resolvedUrls).local[0]);
const cache = path.join(WEB, 'node_modules/.cache');
await mkdir(cache, { recursive: true });
const profile = await mkdtemp(path.join(cache, 'corpus-browser-'));
const { browser, endpoint } = await startBrowser(profile);

try {
  const url = `${origin}src/features/visual-editor/corpus/index.html`;
  const queue = pages.toSorted((a, b) => b.body.length - a.body.length);
  const results = new Map<string, PageResult>();
  const work = async () => {
    const tab = await openTab(endpoint, url);
    for (let page = queue.shift(); page; page = queue.shift())
      results.set(page.name, await tab.check(page.body));
    tab.close();
  };
  const started = performance.now();
  // The first tab makes Vite prepare the dependencies, which reloads the page.
  const warm = await openTab(endpoint, url);
  await warm.check('Ready');
  warm.close();
  await Promise.all(Array.from({ length: Math.min(8, availableParallelism()) }, work));
  report(results, performance.now() - started);
} finally {
  browser.kill();
  await server.close();
  await new Promise((resolve) => browser.once('exit', resolve));
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

async function loadPages(root: string): Promise<Page[]> {
  const found: Page[] = [];
  for await (const name of glob('**/README.md', { cwd: root })) {
    const text = await readFile(path.join(root, name), 'utf8');
    found.push({ name, body: text.replace(/^---\n[\s\S]*?\n---\n+/, '') });
  }
  return found;
}

async function startBrowser(profileDir: string) {
  const executable = BROWSERS.find((file) => file && existsSync(file));
  if (!executable) throw new Error('No Chromium browser found. Set WIKI_BROWSER to one.');
  const child = spawn(executable, [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    'about:blank',
  ]);
  const ready = await new Promise<string>((resolve, reject) => {
    child.once('error', reject);
    child.stderr.on('data', (chunk: Buffer) => {
      const match = /DevTools listening on ws:\/\/([^/]+)/.exec(chunk.toString());
      if (match) resolve(`http://${match[1]}`);
    });
  });
  return { browser: child, endpoint: ready };
}

async function openTab(devtools: string, url: string) {
  const reply = await fetch(`${devtools}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
  const { webSocketDebuggerUrl } = (await reply.json()) as { webSocketDebuggerUrl: string };
  const socket = new WebSocket(webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
  let id = 0;
  const evaluate = (expression: string) =>
    new Promise<unknown>((resolve, reject) => {
      const own = ++id;
      const onMessage = (event: MessageEvent) => {
        const message = JSON.parse(String(event.data));
        if (message.id !== own) return;
        socket.removeEventListener('message', onMessage);
        const { result, exceptionDetails } = message.result ?? {};
        if (exceptionDetails || !message.result) reject(new Error(JSON.stringify(message)));
        else resolve(result.value);
      };
      socket.addEventListener('message', onMessage);
      const params = { expression, awaitPromise: true, returnByValue: true };
      socket.send(JSON.stringify({ id: own, method: 'Runtime.evaluate', params }));
    });
  while (!(await evaluate('typeof window.checkPage === "function"').catch(() => false)))
    await new Promise((resolve) => setTimeout(resolve, 100));
  return {
    check: (body: string) =>
      evaluate(`window.checkPage(${JSON.stringify(body)})`) as Promise<PageResult>,
    close: () => socket.close(),
  };
}

function report(results: Map<string, PageResult>, took: number): void {
  const all = [...results.values()];
  const sum = (pick: (result: PageResult) => number) => all.reduce((n, r) => n + pick(r), 0);
  const badBlocks = sum((r) => new Set(r.failures.map(({ block }) => block)).size);
  const reformatted = sum((r) => new Set(r.reformatted.map(({ block }) => block)).size);
  console.log(`${all.length} pages, ${sum((r) => r.blocks)} blocks, ${sum((r) => r.edits)} edits`);
  console.log(`${all.filter((r) => r.failures.length > 0).length} pages failed`);
  console.log(`${badBlocks} blocks failed, ${sum((r) => r.failures.length)} edits failed`);
  console.log(`${reformatted} blocks also reformat other lines of their own when edited`);
  console.log(`${sum((r) => r.joinedLists)} deletions joined two lists, so one got a new marker`);
  console.log(`${(took / 1000).toFixed(1)}s`);

  const causes = new Map<string, number>();
  for (const { type, edit, reason } of all.flatMap((r) => r.failures)) {
    const key = `${type}: ${edit}: ${reason}`;
    causes.set(key, (causes.get(key) ?? 0) + 1);
  }
  for (const [cause, times] of [...causes].toSorted((a, b) => b[1] - a[1])) {
    console.log(`  ${times}× ${cause}`);
  }
  if (verbose) {
    for (const [name, { failures, reformatted: own }] of results) {
      for (const { line, type, edit, reason } of failures)
        console.log(`FAIL ${name}:${line} ${type}, ${edit}: ${reason}`);
      const worst = new Map(own.map(({ block, type, lines }) => [block, { type, lines }]));
      for (const [block, { type, lines }] of worst)
        console.log(`note ${name} block ${block} ${type}: ${lines} lines`);
    }
  }
  if (badBlocks > 0) process.exitCode = 1;
}
