import * as Cause from "effect/Cause";
import * as Predicate from "effect/Predicate";

export const failureLabel = (cause: unknown): string => {
  if (Predicate.hasProperty(cause, "_tag") && Predicate.isString(cause._tag)) {
    return Predicate.hasProperty(cause, "reason") &&
      Predicate.hasProperty(cause.reason, "_tag") &&
      Predicate.isString(cause.reason._tag)
      ? `${cause._tag}:${cause.reason._tag}`
      : cause._tag;
  }
  return cause instanceof Error ? cause.name : "Unknown";
};

const frames = (cause: unknown) =>
  cause instanceof Error && cause.stack !== undefined
    ? cause.stack
        .split("\n")
        .filter((line) => line.trimStart().startsWith("at "))
        .slice(0, 8)
        .join("\n")
    : "";

export const causeDiagnostics = (cause: Cause.Cause<unknown>) => ({
  reasons: cause.reasons
    .map((reason) =>
      Cause.isFailReason(reason)
        ? `Fail(${failureLabel(reason.error)})`
        : Cause.isDieReason(reason)
          ? `Die(${failureLabel(reason.defect)})`
          : "Interrupt",
    )
    .join(", "),
  stack: cause.reasons
    .map((reason) =>
      Cause.isFailReason(reason)
        ? frames(reason.error)
        : Cause.isDieReason(reason)
          ? frames(reason.defect)
          : "",
    )
    .find((stack) => stack.length > 0),
});
