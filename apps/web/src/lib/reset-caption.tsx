import type { Cell } from "@headroom/view-model/present";
import { When } from "./when.tsx";

type ResetWords = Extract<Cell, { kind: "meter" }>["resetWords"];

/** The verb that leads a reset line: a billing cycle ends, a rolling window resets. */
export function resetVerb(words: ResetWords): "Resets" | "Cycle ends" {
  return words === "resets" || words === "not_started" ? "Resets" : "Cycle ends";
}

/**
 * The reset of one meter in words: "Resets in 2 h", "Cycle ends in 12 days", "Not Started" for a session that has not
 * opened, "No reset time",
 * or that the reset has passed with nothing read since.
 */
export function ResetCaption(props: {
  readonly resetWords: ResetWords;
  readonly resetsAt: number | null;
  readonly resetPassed: boolean;
}) {
  const { resetWords, resetsAt } = props;
  if (props.resetPassed) return "Reset passed, waiting for a new reading";
  if (resetWords === "not_started") return "Not Started";
  if (resetsAt === null) return "No reset time";
  return <When at={resetsAt} kind="until" prefix={resetVerb(resetWords)} />;
}
