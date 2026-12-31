import { cloneMap } from "./tree";
import type { MindMap } from "./types";

export class History {
  private past: MindMap[] = [];
  private future: MindMap[] = [];
  private readonly limit: number;

  constructor(limit = 100) {
    this.limit = limit;
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }

  push(current: MindMap): void {
    this.past.push(cloneMap(current));
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  discard(): void {
    this.past.pop();
  }

  undo(current: MindMap): MindMap | null {
    const previous = this.past.pop();
    if (!previous) return null;
    this.future.push(cloneMap(current));
    return previous;
  }

  redo(current: MindMap): MindMap | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(cloneMap(current));
    return next;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }
}
