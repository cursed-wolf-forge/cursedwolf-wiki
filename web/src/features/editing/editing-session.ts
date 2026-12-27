import type { ConflictPage, SaveFailure, SessionApi } from './session-api.ts';
import { type EditTarget, toTargetKey } from './edit-target.ts';
import { readTitle, setBody, setText, splitFrontMatter } from './front-matter.ts';
import type { LocalDrafts } from './local-drafts.ts';

type SaveState =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved'; merged: boolean }
  | { kind: 'failed'; reason: SaveFailure['reason']; message: string }
  | { kind: 'conflict'; current: ConflictPage };

export type EditingState = {
  target: EditTarget;
  markdown: string;
  base: { markdown: string; blob: string | null };
  dirty: boolean;
  draft: 'none' | 'pending' | 'server' | 'device' | 'lost';
  save: SaveState;
  uploads: number;
  /** Rises when the text is replaced from outside the editor, which must then reload it. */
  revision: number;
};

type EditingSessionOptions = {
  target: EditTarget;
  markdown: string;
  base: { markdown: string; blob: string | null };
  api: SessionApi;
  drafts: LocalDrafts;
  /** The draft on the server that this text continues. */
  serverDraft: ServerDraft | null;
};

/** The text is null when all that is known is when it was sent. */
type ServerDraft = { markdown: string | null; savedAt: string };

const LOCAL_DELAY = 1000;
const SERVER_DELAY = 3000;
const RETRY_DELAY = 15_000;

/**
 * Owns one page's text while it is edited. Every change to the text, its drafts and its saves goes
 * through here, so their order is decided in one place.
 */
export class EditingSession {
  private state: EditingState;
  private readonly api: SessionApi;
  private readonly drafts: LocalDrafts;
  private readonly listeners = new Set<() => void>();
  private localTimer: ReturnType<typeof setTimeout> | undefined;
  private serverTimer: ReturnType<typeof setTimeout> | undefined;
  private draftRequest: Promise<void> | null = null;
  private draftOnServer: ServerDraft | null;
  private draftUncertain = false;
  /** A save did not get through, so a draft that does tells that the wiki is back. */
  private isUnreachable = false;
  private serverMayHaveDraft: boolean;
  private deviceFailed = false;
  private saving: Promise<boolean> | null = null;
  private discarded = false;

  constructor(options: EditingSessionOptions) {
    const { target, markdown, base, api, drafts, serverDraft } = options;
    this.draftOnServer = serverDraft;
    this.serverMayHaveDraft = serverDraft !== null;
    this.api = api;
    this.drafts = drafts;
    const dirty = markdown !== base.markdown;
    this.state = {
      target,
      markdown,
      base,
      dirty,
      draft: !dirty ? 'none' : serverDraft?.markdown === markdown ? 'server' : 'device',
      save: { kind: 'idle' },
      uploads: 0,
      revision: 0,
    };
  }

  getState = (): EditingState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  edit = (markdown: string): void => {
    if (markdown === this.state.markdown) return;
    const { save } = this.state;
    this.set({ markdown, save: save.kind === 'saved' ? { kind: 'idle' } : save });
    this.scheduleDraft();
  };

  /** Replaces the text from outside the editor, such as with another draft. */
  replace = (markdown: string): void => {
    this.edit(markdown);
    this.set({ revision: this.state.revision + 1 });
  };

  /** Resolves to true once the wiki has the text. */
  save = async (message?: string): Promise<boolean> => {
    if (this.state.save.kind === 'saving' || this.state.uploads > 0 || this.discarded) return false;
    this.saving = this.sendSave(message);
    return this.saving;
  };

  private async sendSave(message: string | undefined): Promise<boolean> {
    this.set({ save: { kind: 'saving' } });
    clearTimeout(this.serverTimer);
    await this.saveLocalDraft();
    // A draft that reached the server after the save would come back as unsaved changes.
    await this.draftRequest;

    const { target, markdown: sent, base } = this.state;
    const reply = await this.api.save(target, { markdown: sent, baseBlob: base.blob, message });
    if (!reply.ok) {
      this.set({
        save:
          reply.reason === 'conflict'
            ? { kind: 'conflict', current: reply.current }
            : { kind: 'failed', reason: reply.reason, message: reply.message },
      });
      this.isUnreachable = reply.reason === 'unreachable';
      if (this.state.markdown === sent) this.keepDraft();
      else this.scheduleDraft();
      return false;
    }

    const { page } = reply;
    const now = this.state.markdown;
    const typed = now !== sent;
    // The editor holds only the body. The server may add to the front matter without touching it.
    const bodyChanged = splitFrontMatter(page.markdown).body !== splitFrontMatter(sent).body;
    const merged = reply.merged && !isSameButFileNames(page.markdown, sent);
    const previousKey = toTargetKey(target);
    this.draftOnServer = null;
    this.serverMayHaveDraft = this.draftUncertain;
    this.isUnreachable = false;
    this.set({
      target: { kind: 'page', path: page.path },
      save: { kind: 'saved', merged },
      ...(typed && bodyChanged && base.blob !== null
        ? // The text on screen lacks the other person's lines. Keeping the old base makes the next
          // save merge them again, where the new one would delete them.
          {}
        : {
            markdown: typed ? moveText(now, sent, page.markdown) : page.markdown,
            base: { markdown: page.markdown, blob: page.blob },
            revision: this.state.revision + (bodyChanged && !typed ? 1 : 0),
          }),
    });
    this.scheduleDraft();
    await this.saveLocalDraft();
    if (toTargetKey(this.state.target) !== previousKey) await this.drafts.remove(previousKey);
    return true;
  }

  /** Leaves the conflict screen. Text that was saved over is never lost: it stays in history. */
  resolveConflict = async (markdown: string): Promise<boolean> => {
    const { save } = this.state;
    if (save.kind !== 'conflict') return false;
    this.set({
      markdown,
      base: { markdown: save.current.markdown, blob: save.current.blob },
      save: { kind: 'idle' },
      revision: this.state.revision + 1,
    });
    if (this.state.dirty) return this.save();
    await this.dropDrafts();
    return true;
  };

  returnToEditing = (): void => this.set({ save: { kind: 'idle' } });

  /** Sends a draft that so far is only on this device. Does nothing when the wiki has it. */
  sendDeviceDraft = (): Promise<void> => this.saveServerDraft();

  /** Sends pending drafts now, for when the editor closes or the tab is hidden. */
  flush = async (): Promise<void> => {
    if (!this.state.dirty || this.discarded) return;
    await this.saveLocalDraft();
    clearTimeout(this.serverTimer);
    if (this.state.save.kind !== 'saving') await this.saveServerDraft();
  };

  /** Waits for a save under way, then puts whatever is still unsaved into the draft. */
  close = async (): Promise<void> => {
    await this.saving;
    await this.flush();
    clearTimeout(this.serverTimer);
  };

  discard = async (): Promise<void> => {
    this.discarded = true;
    await this.draftRequest;
    await this.dropDrafts();
  };

  trackUpload = async <Result>(upload: Promise<Result>): Promise<Result> => {
    this.set({ uploads: this.state.uploads + 1 });
    try {
      return await upload;
    } finally {
      this.set({ uploads: this.state.uploads - 1 });
    }
  };

  private scheduleDraft(): void {
    clearTimeout(this.localTimer);
    clearTimeout(this.serverTimer);
    if (!this.state.dirty) {
      this.set({ draft: 'none' });
      if (this.state.save.kind !== 'saving') void this.dropDrafts();
      return;
    }
    this.set({ draft: 'pending' });
    this.localTimer = setTimeout(() => void this.saveLocalDraft(), LOCAL_DELAY);
    this.serverTimer = setTimeout(() => void this.saveServerDraft(), SERVER_DELAY);
  }

  /** After a failed save the draft is already kept, so the status says where. */
  private keepDraft(): void {
    const isOnServer = this.draftOnServer?.markdown === this.state.markdown;
    this.set({ draft: isOnServer ? 'server' : this.deviceFailed ? 'lost' : 'device' });
    this.serverTimer = setTimeout(() => void this.saveServerDraft(), SERVER_DELAY);
  }

  private async saveLocalDraft(): Promise<void> {
    clearTimeout(this.localTimer);
    if (!this.state.dirty || this.discarded) return;
    const { target, markdown, base } = this.state;
    try {
      await this.drafts.save(toTargetKey(target), {
        title: readTitle(markdown) ?? '',
        markdown,
        baseBlob: base.blob,
        parent: target.kind === 'new' ? target.parent : null,
        savedAt: new Date().toISOString(),
        serverSavedAt: this.draftOnServer?.savedAt ?? null,
        synced: this.draftOnServer?.markdown === markdown,
      });
      this.deviceFailed = false;
    } catch {
      this.deviceFailed = true;
      if (this.state.draft === 'device') this.set({ draft: 'lost' });
    }
  }

  private async saveServerDraft(): Promise<void> {
    if (this.draftRequest !== null) await this.draftRequest;
    if (!this.state.dirty || this.discarded || this.state.save.kind === 'saving') return;
    if (!this.isUnreachable && this.draftOnServer?.markdown === this.state.markdown) return;
    this.draftRequest ??= this.sendDraft();
    await this.draftRequest;
  }

  private async sendDraft(): Promise<void> {
    const { target, markdown, base } = this.state;
    this.serverMayHaveDraft = true;
    const reply = await this.api.saveDraft(target, { markdown, baseBlob: base.blob });
    this.draftRequest = null;
    this.draftUncertain = !reply.ok;
    if (reply.ok) {
      this.draftOnServer = { markdown, savedAt: reply.savedAt };
      const { save } = this.state;
      if (this.isUnreachable && save.kind === 'failed') this.set({ save: { kind: 'idle' } });
      this.isUnreachable = false;
    }
    if (this.discarded || this.state.markdown !== markdown) return;
    this.set({ draft: reply.ok ? 'server' : this.deviceFailed ? 'lost' : 'device' });
    if (reply.ok) await this.saveLocalDraft();
    else this.serverTimer = setTimeout(() => void this.saveServerDraft(), RETRY_DELAY);
  }

  private async dropDrafts(): Promise<void> {
    clearTimeout(this.localTimer);
    clearTimeout(this.serverTimer);
    const { target } = this.state;
    await this.draftRequest;
    if (this.state.dirty && !this.discarded) return;
    this.draftOnServer = null;
    const removal = this.drafts.remove(toTargetKey(target));
    if (this.serverMayHaveDraft) {
      this.serverMayHaveDraft = false;
      this.draftRequest = this.api.discardDraft(target).then(() => {
        this.draftRequest = null;
      });
      await this.draftRequest;
    }
    await removal;
  }

  private set(change: Partial<EditingState>): void {
    const next = { ...this.state, ...change };
    this.state = { ...next, dirty: next.markdown !== next.base.markdown };
    for (const listener of this.listeners) listener();
  }
}

/** Carries what was typed during a save over to the file the server now has. */
function moveText(now: string, sent: string, saved: string): string {
  if (readTitle(now) !== readTitle(sent)) return setText(saved, now);
  return setBody(saved, splitFrontMatter(now).body);
}

/** The server renames an uploaded file when its name is taken. That is not another person's edit. */
function isSameButFileNames(a: string, b: string): boolean {
  const names = /_files\/[^)\s"'>]+/g;
  return a.replace(names, '_files/') === b.replace(names, '_files/');
}
