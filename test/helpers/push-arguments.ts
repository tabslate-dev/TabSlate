/**
 * The widest argument list the code under test may pass to one push() call.
 * V8 (Chrome) refuses a call with about 125,000 arguments and Bun one with
 * about 640,000, so code that spreads an array that grows with the user's data
 * (push(...items)) crashes on a big enough library. The spreads that are fine
 * pass at most one chunk of a push (900 entities).
 */
export const SAFE_PUSH_ARGUMENTS = 1_000;

export interface PushWatch<Result> {
  result: Result;
  /** The most arguments any single push() call received while the block ran. */
  widestPush: number;
}

interface PushRecorder {
  widest: () => number;
  restore: () => void;
}

function recordPushArguments(): PushRecorder {
  const original: unknown = Reflect.get(Array.prototype, "push");
  if (typeof original !== "function") {
    throw new Error("Array.prototype.push is missing");
  }
  let widest = 0;
  Reflect.set(Array.prototype, "push", function (this: unknown, ...items: unknown[]): unknown {
    widest = Math.max(widest, items.length);
    return Reflect.apply(original, this, items);
  });
  return {
    widest: () => widest,
    restore: () => {
      Reflect.set(Array.prototype, "push", original);
    },
  };
}

/**
 * Runs a block and reports how wide its widest push() call was. This checks the
 * cause of the overflow instead of waiting for it, so it needs a few thousand
 * entities where the overflow itself needs hundreds of thousands (and, for
 * entities with distinct ids, hundreds of MB).
 */
export function watchPush<Result>(run: () => Result): PushWatch<Result> {
  const recorder = recordPushArguments();
  try {
    const result = run();
    return { result, widestPush: recorder.widest() };
  } finally {
    recorder.restore();
  }
}

export async function watchPushAsync<Result>(run: () => Promise<Result>): Promise<PushWatch<Result>> {
  const recorder = recordPushArguments();
  try {
    const result = await run();
    return { result, widestPush: recorder.widest() };
  } finally {
    recorder.restore();
  }
}
