import type { Actor, Role } from "./roles";
import { hasRole } from "./roles";

export type ApprovalStep = { role: Role; scope: "institute" | "own_department" };

/** Can `actor` decide step `stepIndex` of a request raised by a student of `requesterDepartmentId`? */
export function canDecideStep(
  actor: Pick<Actor, "roles">,
  chain: ApprovalStep[],
  stepIndex: number,
  requesterDepartmentId: string | null,
): boolean {
  const step = chain[stepIndex];
  if (!step) return false;
  if (step.scope === "institute") return hasRole(actor, step.role);
  return hasRole(actor, step.role, { type: "department", id: requesterDepartmentId });
}

export type RequestState = "submitted" | "in_review" | "approved" | "rejected" | "issued" | "cancelled";

/** State after a decision on the current step. */
export function afterDecision(
  chain: ApprovalStep[],
  currentStep: number,
  decision: "approved" | "rejected",
  hasTemplate: boolean,
): { status: RequestState; currentStep: number; issueDocument: boolean } {
  if (decision === "rejected") return { status: "rejected", currentStep, issueDocument: false };
  const next = currentStep + 1;
  if (next < chain.length) return { status: "in_review", currentStep: next, issueDocument: false };
  return { status: "approved", currentStep, issueDocument: hasTemplate };
}
