/**
 * The runtime pieces the client uses that ES2023 does not declare. Browsers, Node and React
 * Native (Hermes) all provide them, but the package compiles without the DOM or Node types (D48),
 * so each is described here by the few members the client calls.
 */

/** The members of an `AbortSignal` the client uses: a browser's, Node's or React Native's fits. */
export interface AbortSignalLike {
  readonly aborted: boolean;
  /** Why it was aborted, given by whoever aborted it. */
  readonly reason?: unknown;
  addEventListener(type: 'abort', listener: () => void): void;
  removeEventListener(type: 'abort', listener: () => void): void;
}

/** An `AbortController` whose signal is the runtime's own, so that its `fetch` accepts it. */
export interface AbortControllerLike<Signal extends AbortSignalLike> {
  readonly signal: Signal;
  abort(reason?: unknown): void;
}

/** The timer functions of the runtime, read at call time (fake timers of the tests included). */
export interface RuntimeTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

type SetTimeout = (callback: () => void, ms: number) => unknown;
type ClearTimeout = (handle: unknown) => void;

// Only `typeof` can be checked at run time: the signatures are those every runtime above has.
const isSetTimeout = (value: unknown): value is SetTimeout => typeof value === 'function';
const isClearTimeout = (value: unknown): value is ClearTimeout => typeof value === 'function';

/**
 * `setTimeout` and `clearTimeout` of the global scope. Read on each call rather than once, so that
 * timers replaced after the import (fake timers) are the ones used.
 *
 * @throws Error when the runtime has neither (never the case in a browser, Node or Hermes).
 */
export function runtimeTimers(): RuntimeTimers {
  const set: unknown = Reflect.get(globalThis, 'setTimeout');
  const clear: unknown = Reflect.get(globalThis, 'clearTimeout');
  if (!isSetTimeout(set) || !isClearTimeout(clear)) {
    throw new Error('The runtime provides no setTimeout / clearTimeout.');
  }
  return {
    setTimeout: (callback, ms) => set(callback, ms),
    clearTimeout: (handle) => clear(handle),
  };
}

/** The parts of a parsed URL the package reads. */
export interface UrlParts {
  readonly origin: string;
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
}

type UrlConstructor = new (url: string, base: string) => UrlParts;

// Only `typeof` can be checked at run time: the constructor is the WHATWG one of every runtime.
const isUrlConstructor = (value: unknown): value is UrlConstructor => typeof value === 'function';

/**
 * `new URL(url, base)` of the runtime: ES2023 declares no `URL`, the package compiles without the
 * DOM or Node types (D48). React Native's own `URL` must expose these parts (checked at M0).
 *
 * @throws Error when the runtime has no `URL`, or when `url` does not parse against `base`.
 */
export function parseUrl(url: string, base: string): UrlParts {
  const Url: unknown = Reflect.get(globalThis, 'URL');
  if (!isUrlConstructor(Url)) throw new Error('The runtime provides no URL.');
  return new Url(url, base);
}
