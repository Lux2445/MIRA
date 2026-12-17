// Keep brief detector gaps: training sequences contain empty boundary frames too.
export class GestureWindow<T> {
  private frames: { frame: T; time: number }[] = [];
  private missing = 0;
  private active = false;
  reset() {
    this.frames = [];
    this.missing = 0;
    this.active = false;
  }
  push(frame: T, hasHands: boolean, time: number) {
    this.frames.push({ frame, time });
    this.frames = this.frames.filter((item) => time - item.time <= 3000).slice(-40);
    this.missing = hasHands ? 0 : this.missing + 1;
    if (hasHands) this.active = true;
    const ended = this.active && this.missing >= 5;
    if (this.missing >= 5) {
      this.active = false;
      this.frames = this.frames.slice(-4);
    }
    return {
      frames: this.frames.map((item) => item.frame),
      ready: this.active && this.frames.length >= 8,
      ended,
      noHands: this.missing >= 5,
    };
  }
}
