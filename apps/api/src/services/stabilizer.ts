export class Stabilizer {
  private candidate: string | null = null;
  private count = 0;
  private emitted: string | null = null;
  reset() {
    this.candidate = null;
    this.count = 0;
    this.emitted = null;
  }
  predict(label: string | null, confidence: number, threshold = 0.75): string | null {
    if (!label || confidence < threshold) {
      this.candidate = null;
      this.count = 0;
      return null;
    }
    if (label !== this.candidate) {
      this.candidate = label;
      this.count = 1;
    } else this.count++;
    if (this.count >= 3 && this.emitted !== label) {
      this.emitted = label;
      return label;
    }
    return null;
  }
}
