// Only gameplay delays freeze. Network, splash and audio recovery use wall time.
interface PendingAction {
  run: () => void;
  remaining: number;
  dueAt: number;
  handle?: ReturnType<typeof setTimeout>;
}

export class GameTimers {
  private readonly pending = new Set<PendingAction>();
  private paused = false;

  schedule(run: () => void, delay: number): void {
    const action = { run, remaining: delay, dueAt: 0 };
    this.pending.add(action);
    if (!this.paused) this.arm(action);
  }

  private arm(action: PendingAction): void {
    action.dueAt = performance.now() + action.remaining;
    action.handle = setTimeout(() => {
      this.pending.delete(action);
      action.run();
    }, action.remaining);
  }

  pause(): void {
    if (this.paused) return;
    this.paused = true;
    const now = performance.now();
    for (const action of this.pending) {
      clearTimeout(action.handle);
      action.remaining = Math.max(0, action.dueAt - now);
    }
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    for (const action of this.pending) this.arm(action);
  }

  clear(): void {
    for (const action of this.pending) clearTimeout(action.handle);
    this.pending.clear();
  }
}
