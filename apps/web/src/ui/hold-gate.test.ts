import { beforeEach, describe, expect, test } from "bun:test";

import {
  createHoldGate,
  type HoldGate,
  type HoldOutcome,
  type HoldPhase,
  type HoldTimers,
} from "./hold-gate.ts";

interface Task {
  readonly run: () => void;
  readonly at: number;
}

let now = 0;
let tasks: Task[] = [];
let phase: HoldPhase = "idle";
let requests = 0;
let answer: () => Promise<HoldOutcome>;
let gate: HoldGate;

const timers: HoldTimers = {
  after: (run, ms) => {
    const task = { run, at: now + ms };
    tasks.push(task);
    return task;
  },
  cancel: (handle) => {
    tasks = tasks.filter((task) => task !== handle);
  },
};

/** Let time pass, then let the request's answer arrive. */
async function advance(ms: number): Promise<void> {
  now += ms;
  const due = tasks.filter((task) => task.at <= now);
  tasks = tasks.filter((task) => task.at > now);
  for (const task of due) task.run();
  await Bun.sleep(0);
}

const confirm = (): Promise<HoldOutcome> => {
  requests += 1;
  return answer();
};

beforeEach(() => {
  now = 0;
  tasks = [];
  phase = "idle";
  requests = 0;
  answer = () => Promise.resolve("ok");
  gate = createHoldGate({
    onPhase: (next) => (phase = next),
    timers,
  });
});

describe("the hold", () => {
  test("a click asks for nothing", async () => {
    gate.press(confirm);
    await advance(90);
    gate.release();
    await advance(5000);
    expect([requests, phase]).toEqual([0, "idle"]);
  });

  test("the request goes out once 1.2 seconds have passed", async () => {
    gate.press(confirm);
    await advance(1199);
    expect(requests).toBe(0);
    await advance(1);
    expect([requests, phase]).toEqual([1, "ok"]);
  });

  test("a hold stops when the button goes away", async () => {
    gate.press(confirm);
    gate.stop();
    await advance(5000);
    expect(requests).toBe(0);
  });
});
