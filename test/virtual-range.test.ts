// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import type { Range } from "@tanstack/react-virtual";
import { activeStickyIndex, createRangeExtractor } from "@/lib/virtual-range";

const range = (startIndex: number, endIndex: number): Range => ({ startIndex, endIndex, overscan: 2, count: 40 });

describe("activeStickyIndex", () => {
  test("is the last sticky row at or above the first visible row", () => {
    expect(activeStickyIndex([2, 9, 30], 0)).toBeNull();
    expect(activeStickyIndex([2, 9, 30], 2)).toBe(2);
    expect(activeStickyIndex([2, 9, 30], 8)).toBe(2);
    expect(activeStickyIndex([2, 9, 30], 9)).toBe(9);
    expect(activeStickyIndex([2, 9, 30], 39)).toBe(30);
    expect(activeStickyIndex([], 5)).toBeNull();
  });
});

describe("createRangeExtractor", () => {
  test("without sticky or pinned rows it is the default extractor", () => {
    const extract = createRangeExtractor(() => [], () => []);
    expect(extract(range(10, 14))).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16]);
  });

  test("keeps the active sticky row rendered when it scrolled out of the range", () => {
    const extract = createRangeExtractor(() => [2, 30], () => []);
    expect(extract(range(20, 22))).toEqual([2, 18, 19, 20, 21, 22, 23, 24]);
  });

  test("adds no sticky row before the first one is reached", () => {
    const extract = createRangeExtractor(() => [5], () => []);
    expect(extract(range(0, 2))).toEqual([0, 1, 2, 3, 4]);
  });

  test("keeps pinned rows rendered and ignores indexes outside the list", () => {
    const extract = createRangeExtractor(() => [], () => [3, 38, 40, -1]);
    expect(extract(range(20, 22))).toEqual([3, 18, 19, 20, 21, 22, 23, 24, 38]);
  });

  test("reads the sticky and pinned rows on every call and returns each index once, ascending", () => {
    let sticky: readonly number[] = [0];
    let pinned: readonly number[] = [];
    const extract = createRangeExtractor(() => sticky, () => pinned);
    expect(extract(range(10, 11))).toEqual([0, 8, 9, 10, 11, 12, 13]);
    sticky = [9];
    pinned = [9, 12];
    expect(extract(range(10, 11))).toEqual([8, 9, 10, 11, 12, 13]);
  });
});
