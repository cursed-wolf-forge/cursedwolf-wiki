import type { ReactNode } from 'react';

type Portal = { id: number; container: HTMLElement; content: ReactNode };

/** Lets React draw inside the elements that the editor creates and destroys. */
export class Portals {
  #portals: readonly Portal[] = [];
  #listeners = new Set<() => void>();
  #lastId = 0;

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  getSnapshot = () => this.#portals;

  mount(container: HTMLElement, content: ReactNode) {
    const id = ++this.#lastId;
    this.#set([...this.#portals, { id, container, content }]);
    return {
      update: (next: ReactNode) => {
        this.#set(this.#portals.map((p) => (p.id === id ? { ...p, content: next } : p)));
      },
      unmount: () => this.#set(this.#portals.filter((p) => p.id !== id)),
    };
  }

  #set(portals: readonly Portal[]) {
    this.#portals = portals;
    // The editor can create a view while React renders, and React refuses an update then.
    queueMicrotask(() => this.#listeners.forEach((listener) => listener()));
  }
}
