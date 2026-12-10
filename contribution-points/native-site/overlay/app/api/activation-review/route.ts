import { contributionPointsPreviewEnabled } from "@/lib/contribution-points-preview";
import { env } from "cloudflare:workers";
import { boundedJSON } from "@/lib/native-recognition/bounded-json";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex" };
const fixtureId = /^fixture:[a-z0-9][a-z0-9./_-]{0,95}$/;
const stateNames = ["pending", "held", "recognized", "corrected", "withdrawn"];
const unavailable = () => Response.json({ status: "unavailable" }, { status: 503, headers });
export type Reconciliation = { item: string; receipt: string; disposition: string; kind: "overlap" | "residual";
  recognizedContributor: string | null; formerContributor: string | null; originalAmount: string; amount: string | null };
type Projection = { status: string; generation: number; epoch: string; manifest: string; posting: boolean; expires: string;
  summary: Record<string, number> | null; records: { item: string; person: string | null; problem: string; disposition: string }[] | null;
  reconciliation?: Reconciliation[] };
const exactAmount = /^(?:0|[1-9][0-9]{0,39})\/[1-9][0-9]{0,39}$/;
const matches = (value: unknown, pattern: RegExp) => typeof value === "string" && pattern.test(value);
const fixtureParticipant = (value: string | null) => value === null || matches(value, /^fixture:[a-z0-9][a-z0-9-]{0,30}$/);
function reconciliationRows(rows: Reconciliation[]) {
  if (!Array.isArray(rows) || rows.length > 12 || new Set(rows.map(row => row.item)).size !== rows.length) {
    throw new Error("Unverified reconciliation scope");
  }
  return rows.map(({ item, receipt, disposition, kind, recognizedContributor, formerContributor, originalAmount, amount }) => {
    if (!matches(item, fixtureId) || !matches(receipt, /^fictional-[a-z0-9-]{1,54}$/) || !["overlap", "residual"].includes(kind) ||
      !["recognized", "corrected", "withdrawn"].includes(disposition) ||
      !fixtureParticipant(recognizedContributor) || !fixtureParticipant(formerContributor) ||
      (formerContributor !== null && formerContributor === recognizedContributor) || !matches(originalAmount, exactAmount) ||
      (disposition === "withdrawn" ? amount !== null : typeof amount !== "string" || !exactAmount.test(amount)) ||
      (kind === "residual" && (disposition !== "recognized" || formerContributor !== null || amount !== originalAmount))) {
      throw new Error("Unverified reconciliation row");
    }
    return { item, receipt, disposition, kind, recognizedContributor, formerContributor, originalAmount, amount };
  });
}

export async function GET(request: Request) {
  if (!contributionPointsPreviewEnabled()) return new Response(null, { status: 404, headers });
  const query = new URL(request.url).searchParams;
  const scope = query.get("scope") ?? "aggregate";
  const key = query.get("key") ?? "";
  const generation = query.get("generation");
  const after = query.get("after");
  if ([...query].some(([name]) => !["scope", "key", "generation", "after"].includes(name) || query.getAll(name).length !== 1) ||
    !["aggregate", "profile", "problem"].includes(scope) || (scope === "aggregate" ? key !== "" : !fixtureId.test(key)) ||
    (generation !== null && !/^(?:0|[1-9][0-9]{0,14})$/.test(generation)) ||
    (after !== null && (scope === "aggregate" || generation === null || !fixtureId.test(after)))) {
    return Response.json({ status: "unavailable" }, { status: 400, headers });
  }
  try {
    const binding = (env as unknown as { NATIVE_FICTIONAL_RECOGNITION_READ?: { fetch: typeof fetch } }).NATIVE_FICTIONAL_RECOGNITION_READ;
    if (!binding) return unavailable();
    const response = await binding.fetch(`https://recognition.internal/v1/activation-review?${query}`, {
      method: "GET", cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return unavailable();
    const body = await boundedJSON(response, 16_000) as Projection;
    if (!Number.isSafeInteger(body.generation) || body.generation < 0) return unavailable();
    if (["legacy", "changed", "stale"].includes(body.status)) {
      return Response.json({ status: body.status, generation: body.generation }, { headers });
    }
    const summary = scope === "aggregate" ? body.summary : (body.summary === null ? {} : null);
    const records = scope === "aggregate" ? (body.records === null ? [] : null) : body.records;
    const now = Date.now(), expiry = Date.parse(body.expires);
    if (body.status !== "current" || body.posting !== false || !matches(body.epoch, fixtureId) ||
      !matches(body.manifest, /^[a-f0-9]{64}$/) || (generation !== null && body.generation !== Number(generation)) ||
      !Number.isFinite(expiry) || new Date(expiry).toISOString() !== body.expires || (scope !== "aggregate" && body.reconciliation !== undefined) ||
      !summary || typeof summary !== "object" || Array.isArray(summary) ||
      Object.entries(summary).some(([state, count]) => !stateNames.includes(state) || !Number.isSafeInteger(count) || count < 0) ||
      !Array.isArray(records) || records.length > 13 || records.some(row => !matches(row.item, fixtureId) ||
        (row.person !== null && !matches(row.person, fixtureId)) || !matches(row.problem, fixtureId) || !stateNames.includes(row.disposition) ||
        (scope === "profile" && row.person !== key) || (scope === "problem" && row.problem !== key))) return unavailable();
    if (expiry <= now) return Response.json({ status: "stale", generation: body.generation }, { headers });
    const visible = records.slice(0, 12);
    const next = records.length > visible.length ? visible[visible.length - 1].item : null;
    return Response.json({ status: body.status, generation: body.generation, epoch: body.epoch, manifest: body.manifest, posting: false,
      expires: new Date(Math.min(expiry, now + 30_000)).toISOString(), summary, next,
      records: visible.map(({ item, person, problem, disposition }) => ({ item, person, problem, disposition })),
      ...(scope === "aggregate" && { reconciliation: reconciliationRows(body.reconciliation === undefined ? [] : body.reconciliation) }) }, { headers });
  } catch {
    return unavailable();
  }
}
