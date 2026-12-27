import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { type ApiClient, createApiClient } from '../src/lib/create-api-client.ts';

type TestWiki = AsyncDisposable & {
  api: ApiClient;
  url: string;
  /** Commits to the shared repository, as if someone edited there. */
  commitOutside: (path: string, text: string) => void;
  /** Takes the shared repository away, as if GitHub could not be reached. */
  removeRemote: () => void;
};

/** Runs the real server on a temporary repository that holds these files. */
export async function startWiki(
  files: Record<string, string | Uint8Array>,
  identity: 'local' | 'tailscale' = 'local',
): Promise<TestWiki> {
  const folder = mkdtempSync(join(tmpdir(), 'wiki-'));
  const remote = join(folder, 'remote.git');
  const outside = join(folder, 'outside');
  const gitConfig = join(folder, 'gitconfig');
  writeFileSync(
    gitConfig,
    '[user]\n\tname = Robin Example\n\temail = robin@example.com\n[core]\n\tautocrlf = false\n',
  );
  const env = { ...process.env, GIT_CONFIG_GLOBAL: gitConfig, GIT_CONFIG_NOSYSTEM: '1' };
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, { cwd, env, stdio: 'pipe' });
  const commit = (changes: Record<string, string | Uint8Array>) => {
    for (const [path, text] of Object.entries(changes)) {
      mkdirSync(dirname(join(outside, path)), { recursive: true });
      writeFileSync(join(outside, path), text);
    }
    git(outside, 'add', '-A');
    git(outside, 'commit', '-qm', 'Edit outside the wiki');
    git(outside, 'push', '-q', 'origin', 'HEAD:main');
  };
  git(folder, 'init', '-q', '--bare', '-b', 'main', remote);
  git(folder, 'init', '-q', '-b', 'main', outside);
  git(outside, 'remote', 'add', 'origin', remote);
  commit(files);

  const suffix = process.platform === 'win32' ? '.exe' : '';
  const server = spawn(resolve(import.meta.dirname, `../../target/debug/server${suffix}`), {
    cwd: folder,
    env: {
      ...env,
      WIKI_DOCS_DIR: join(folder, 'clone'),
      WIKI_DOCS_REMOTE: remote,
      WIKI_BIND: '127.0.0.1:0',
      WIKI_IDENTITY: identity,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const url = await readAddress(server.stdout);
  return {
    api: createApiClient(`${url}/api`),
    url,
    commitOutside: (path, text) => {
      git(outside, 'pull', '-q', '--ff-only', 'origin', 'main');
      commit({ [path]: text });
    },
    removeRemote: () => rmSync(remote, { recursive: true, force: true, maxRetries: 5 }),
    [Symbol.asyncDispose]: async () => {
      const exited = once(server, 'exit');
      server.kill();
      await exited;
      rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}

async function readAddress(output: NodeJS.ReadableStream): Promise<string> {
  const lines = createInterface({ input: output });
  for await (const line of lines) {
    const url = /listening on (http:\/\/\S+)/.exec(line)?.[1];
    if (url !== undefined) {
      output.resume();
      return url;
    }
  }
  throw new Error(
    'The server stopped before it was listening. Build it with cargo build -p server.',
  );
}
