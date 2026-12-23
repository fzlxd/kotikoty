// Only gameplay delays freeze. Network, splash and audio recovery use wall time.
interface PendingAction {
  run: () => void;
  remaining: number;
  dueAt: number;
  handle?: ReturnType<typeof setTimeout>;
}

export class GameTimers {
  private readonly pending = new Set<PendingAction>();
  private readonly holds = new Set<'background' | 'modal'>();
  private pausedAt = 0;
  private totalPause = 0;

  now(): number {
    return (this.holds.size ? this.pausedAt : performance.now()) - this.totalPause;
  }

  schedule(run: () => void, delay: number): void {
    const action = { run, remaining: delay, dueAt: 0 };
    this.pending.add(action);
    if (!this.holds.size) this.arm(action);
  }

  private arm(action: PendingAction): void {
    action.dueAt = performance.now() + action.remaining;
    action.handle = setTimeout(() => {
      this.pending.delete(action);
      action.run();
    }, action.remaining);
  }

  pause(reason: 'background' | 'modal' = 'background'): void {
    const held = this.holds.size > 0;
    this.holds.add(reason);
    if (held) return;
    this.pausedAt = performance.now();
    for (const action of this.pending) {
      clearTimeout(action.handle);
      action.remaining = Math.max(0, action.dueAt - this.pausedAt);
    }
  }

  resume(reason: 'background' | 'modal' = 'background'): void {
    if (!this.holds.delete(reason) || this.holds.size) return;
    this.totalPause += performance.now() - this.pausedAt;
    for (const action of this.pending) this.arm(action);
  }

  clear(): void {
    for (const action of this.pending) clearTimeout(action.handle);
    this.pending.clear();
  }
}
