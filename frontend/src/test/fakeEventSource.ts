/**
 * A stand-in for the browser's EventSource, which jsdom does not have
 * (Equoria-i949y). It follows the standard's two endings: a dropped connection
 * leaves `readyState` at 0 while the browser retries by itself; an answer other
 * than 200 leaves it at 2 for good.
 */
export class FakeEventSource {
  static all: FakeEventSource[] = [];
  static reset() {
    FakeEventSource.all = [];
  }
  static get last(): FakeEventSource {
    return FakeEventSource.all[FakeEventSource.all.length - 1];
  }
  /** The ones the page has not closed and the server has not refused. */
  static get live(): FakeEventSource[] {
    return FakeEventSource.all.filter((source) => source.readyState !== 2);
  }

  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private listeners = new Map<string, Set<(event: MessageEvent) => void>>();

  constructor(
    readonly url: string,
    readonly init?: { withCredentials?: boolean }
  ) {
    FakeEventSource.all.push(this);
  }

  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    const known = this.listeners.get(type) ?? new Set();
    this.listeners.set(type, known.add(listener));
  }
  removeEventListener(type: string, listener: (event: MessageEvent) => void) {
    this.listeners.get(type)?.delete(listener);
  }
  close() {
    this.readyState = 2;
  }

  /** The server accepts it; `data` is its streamReady frame. */
  open(data: string) {
    if (this.readyState === 2) throw new Error('A closed EventSource never opens again');
    this.readyState = 1;
    this.onopen?.();
    this.emit('streamReady', data);
  }
  openFor(playerId: string) {
    this.open(JSON.stringify({ playerId }));
  }
  /** The connection breaks; the browser retries by itself. */
  drop() {
    this.readyState = 0;
    this.onerror?.();
  }
  /** The server answers something other than 200; the browser gives up. */
  refuse() {
    this.readyState = 2;
    this.onerror?.();
  }
  emit(type: string, data = '{}') {
    const event = new MessageEvent(type, { data });
    this.listeners.get(type)?.forEach((listener) => listener(event));
  }
}
