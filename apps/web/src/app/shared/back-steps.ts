/**
 * Steps in the browser's history for what opens over a page on a phone (SCRUM-184), so that the phone's Back closes the
 * one on top and stays on the page. Closed another way, a step is taken out, and Back does what it did before.
 *
 * Each step is added in the tap that opens something: a browser may skip one that no tap added.
 */
export class BackSteps {
  private wanted = 0;
  private added = 0;
  // The browser takes steps out later, and tells it as it tells Back
  private leaving = false;
  private readonly onPop = () => this.popped();

  /** `closeTop`: closes what is on top, after Back. */
  constructor(
    private readonly window: Window,
    private readonly closeTop: () => void,
  ) {
    window.addEventListener('popstate', this.onPop);
  }

  /** How many things are open now, one over the other. */
  set(open: number): void {
    this.wanted = open;
    this.update();
  }

  /**
   * Another page is about to open from what is on top. Whether there is a step for that page to take the place of
   * (`replaceUrl`): the browser takes steps out later, and would leave the new page with them.
   */
  handOver(): boolean {
    const open = this.added > 0;
    this.added = 0;
    this.wanted = 0;
    return open;
  }

  destroy(): void {
    this.window.removeEventListener('popstate', this.onPop);
  }

  private update(): void {
    if (this.leaving) {
      return; // Done once the browser has left the others
    }
    for (; this.added < this.wanted; this.added++) {
      this.window.history.pushState(this.window.history.state, '');
    }
    if (this.added > this.wanted) {
      this.leaving = true;
      this.window.history.go(this.wanted - this.added);
      this.added = this.wanted;
    }
  }

  private popped(): void {
    if (this.leaving) {
      this.leaving = false;
      this.update();
    } else if (this.added > 0) {
      this.added--;
      this.wanted = this.added;
      this.closeTop();
    }
  }
}
