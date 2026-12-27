import { vi } from "bun:test";

/** Stands in for the browser's audio, which the test DOM lacks. Each played sound opens one context. */
export function installAudio({ pressed = true } = {}) {
  const startedTones: number[] = [];
  const openContext = vi.fn();
  const node = () => ({ connect: <T>(next: T) => next });
  const level = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });

  class FakeAudioContext {
    readonly currentTime = 0;
    readonly destination = node();
    readonly close = () => Promise.resolve();

    constructor() {
      openContext();
    }

    createGain() {
      return { ...node(), gain: level() };
    }

    createOscillator() {
      const frequency = level();
      return {
        ...node(),
        frequency,
        start: () => startedTones.push(frequency.value),
        stop: vi.fn(),
      };
    }
  }

  vi.stubGlobal("AudioContext", FakeAudioContext);
  Object.defineProperty(navigator, "userActivation", {
    configurable: true,
    value: { hasBeenActive: pressed, isActive: false },
  });

  return {
    startedTones,
    plays: () => openContext.mock.calls.length,
    remove: () => {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(navigator, "userActivation");
    },
  };
}
