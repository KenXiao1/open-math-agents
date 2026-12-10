import type { Reduction } from "@/components/ReductionList";

type Handoff = {
  target: string;
  url: string;
  catalogueCommit: string;
  renderedStatement: string;
  statementSource: string | null;
  routes: Reduction[];
  resultAvailable: boolean;
  stepsAvailable: boolean;
};

const routeLimit = 8;
const stepLimit = 6;

export async function researchHandoff(input: Handoff) {
  const { target, url, catalogueCommit, renderedStatement, statementSource, routes } = input;
  const coverage = input.resultAvailable && input.stepsAvailable
    ? "Scope covers the available direct reductions and recorded results at capture."
    : "Some reduction or result sources were unavailable at capture. Open and missing work remain unresolved.";
  const lines = [
    "Left to Solve research handoff v1",
    `Exact target ${target}`,
    url,
    `Catalogue upstream revision ${catalogueCommit}`,
    ...(statementSource ? [statementSource] : []),
    coverage,
  ];
  if (renderedStatement) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(renderedStatement));
    const digest = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
    lines.push(`Lean statement text SHA-256 ${digest}`);
  } else {
    lines.push("Lean statement text is unavailable in this capture.");
  }
  if (!routes.length) lines.push("No direct reductions are shown in this capture.");
  for (const route of routes.slice(0, routeLimit)) {
    lines.push(`Reduction ${route.label} · ${route.hypotheses.length} recorded hypotheses${route.refuted ? " · refuted hypothesis" : ""}`);
    lines.push(route.proofUrl);
    for (const step of route.hypotheses.slice(0, stepLimit)) lines.push(`${step.label} · ${step.status}`);
    if (route.hypotheses.length > stepLimit) lines.push("Open the reduction to see its remaining recorded hypotheses.");
  }
  if (routes.length > routeLimit) lines.push("Open the problem page to browse more reductions.");
  lines.push("Check the current problem page and each prerequisite before relying on this handoff.");
  return lines.join("\n");
}
