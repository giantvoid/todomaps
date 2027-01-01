import { describe, expect, it } from "vitest";
import { addChild, createEmptyMap } from "./tree";
import { setDue } from "./due";
import { localDate } from "./due";
import { buildFocus } from "./focus";
import type { MapNode } from "./types";

function sample() {
  const map = createEmptyMap("Focus");
  const branch = addChild(map.root, "Branch");
  const overdue = addChild(branch, "Late");
  const today = addChild(branch, "Today");
  const edge = addChild(branch, "Day six");
  const later = addChild(branch, "Day seven");
  const done = addChild(branch, "Done");
  const next = addChild(map.root, "Next task");
  setDue(overdue, "2026-12-30");
  setDue(today, "2027-01-01");
  setDue(edge, "2027-01-07");
  setDue(later, "2027-01-08");
  setDue(done, "2027-01-01");
  done.done = true;
  next.next = true;
  branch.collapsed = true;
  return { map, branch, overdue, today, edge, later, done, next };
}

function wideMap(branches: number, tasksPerBranch: number) {
  const map = createEmptyMap("Root");
  for (let branch = 0; branch < branches; branch += 1) {
    const group = addChild(map.root, `Branch ${branch}`);
    for (let i = 0; i < tasksPerBranch; i += 1) {
      const task = addChild(group, `Task ${branch}-${i}`);
      if (i % 4 === 0) setDue(task, "2027-01-01");
      if (i % 11 === 0) task.next = true;
    }
  }
  return map;
}

function medianFocusMs(root: MapNode): number {
  const map = createEmptyMap("Root");
  map.root = root;
  for (let i = 0; i < 2; i += 1) buildFocus(map, "week", "2027-01-01");
  const samples: number[] = [];
  for (let i = 0; i < 5; i += 1) {
    const started = performance.now();
    buildFocus(map, "week", "2027-01-01");
    samples.push(performance.now() - started);
  }
  samples.sort((left, right) => left - right);
  return samples[2] ?? 0;
}

describe("map focus", () => {
  it("uses the given timezone for the calendar day", () => {
    const instant = new Date("2026-12-31T23:30:00.000Z");
    expect(localDate(instant, "UTC")).toBe("2026-12-31");
    expect(localDate(instant, "Europe/Berlin")).toBe("2027-01-01");
  });

  it("matches open overdue and today tasks, and includes day+6 in the week", () => {
    const { map, overdue, today, edge, later, done, next, branch } = sample();
    const clock = new Date("2026-12-31T23:30:00.000Z");
    const berlinToday = localDate(clock, "Europe/Berlin");
    expect(berlinToday).toBe("2027-01-01");

    const todayView = buildFocus(map, "today", berlinToday);
    expect([...todayView.matches].sort()).toEqual([overdue.id, today.id].sort());
    expect(todayView.matches.has(done.id)).toBe(false);
    expect(todayView.todayCount).toBe(2);
    expect(todayView.expand.has(branch.id)).toBe(true);
    expect(branch.collapsed).toBe(true);

    const weekView = buildFocus(map, "week", berlinToday);
    expect(weekView.matches.has(edge.id)).toBe(true);
    expect(weekView.matches.has(later.id)).toBe(false);
    expect(weekView.weekCount).toBe(3);

    const nextView = buildFocus(map, "next", berlinToday);
    expect([...nextView.matches]).toEqual([next.id]);
    expect(nextView.nextCount).toBe(1);

    const held = buildFocus(map, "today", berlinToday, new Set([branch.id]));
    expect(held.expand.has(branch.id)).toBe(false);
    expect(branch.collapsed).toBe(true);
  });

  it("drops a completed task from the match set", () => {
    const { map, today } = sample();
    today.done = true;
    const view = buildFocus(map, "today", "2027-01-01");
    expect(view.matches.has(today.id)).toBe(false);
    expect(view.todayCount).toBe(1);
  });

  it("builds the match set for 2000 nodes quickly", () => {
    const small = wideMap(5, 99);
    const large = wideMap(20, 99);
    expect(buildFocus(large, "today", "2027-01-01").todayCount).toBeGreaterThan(0);
    const smallMs = medianFocusMs(small.root);
    const largeMs = medianFocusMs(large.root);
    const budget = process.env.CI ? 80 : 25;
    expect(largeMs).toBeLessThan(budget);
    expect(largeMs).toBeLessThan(Math.max(smallMs * 8, smallMs + 15));
  });
});
