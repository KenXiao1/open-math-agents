import "server-only";
import { env } from "cloudflare:workers";
import { REPO_URL } from "@/lib/site";
import { boundedJSON } from "./bounded-json";
import { scopeKey, cursorShape, type Scope, type Read, type RecordSummary, type Support, type Evidence, type Role, type Amount, type Change, type Share, type FictionalAccrual } from "./contract";

const MAX_BYTES = 192_000;
const MAX_RECORDS = 12;
const ZERO = BigInt(0), ONE = BigInt(1);
const UNAVAILABLE: Read = { status: "unavailable" };
const dateShape = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

function object(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Record expected");
  return raw as Record<string, unknown>;
}
function text(raw: unknown, limit: number) {
  if (typeof raw !== "string" || !raw.trim() || raw.length > limit || /[\u0000-\u001f\u007f]/.test(raw)) throw new Error("Label expected");
  return raw;
}
function code(raw: unknown, pattern: RegExp) {
  const value = text(raw, 300);
  if (!pattern.test(value)) throw new Error("Invalid identifier");
  return value;
}
function date(raw: unknown) {
  const value = code(raw, dateShape);
  const [whole, fraction = ""] = value.slice(0, -1).split(".");
  const canonical = `${whole}.${fraction.padEnd(3, "0")}Z`;
  if (!Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== canonical) throw new Error("Invalid source time");
  return value;
}
function oneOf<const T extends readonly string[]>(raw: unknown, allowed: T): T[number] {
  if (typeof raw !== "string" || !allowed.includes(raw)) throw new Error("Unexpected state");
  return raw;
}
type Fraction = { n: bigint; d: bigint };
function fraction(value: Amount): Fraction {
  const [numerator, denominator] = value.split("/");
  return { n: BigInt(numerator), d: BigInt(denominator) };
}
function add(left: Fraction, right: Fraction): Fraction {
  return { n: left.n * right.d + right.n * left.d, d: left.d * right.d };
}
function compare(left: Fraction, right: Fraction) {
  return left.n * right.d - right.n * left.d;
}
function amount(raw: unknown): Amount | null {
  if (raw === null) return null;
  const value = code(raw, /^(?:0|-?[1-9][0-9]{0,79})\/[1-9][0-9]{0,79}$/);
  const { n, d } = fraction(value);
  let a = n < ZERO ? -n : n, b = d;
  while (b > ZERO) [a, b] = [b, a % b];
  if (a !== ONE) throw new Error("Unreduced value");
  return value;
}
function list<T>(raw: unknown, limit: number, read: (value: unknown) => T): T[] {
  if (!Array.isArray(raw) || raw.length > limit) throw new Error("Unsupported list size");
  return raw.map(read);
}
function shares(raw: unknown) {
  const parsed = list(raw, 20, (entry) => {
    const share = object(entry);
    const value = amount(share.amount);
    if (value === null || value.startsWith("-")) throw new Error("Unavailable share");
    return { beneficiary: code(share.beneficiary, /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/), amount: value };
  });
  if (new Set(parsed.map(({ beneficiary }) => beneficiary.toLowerCase())).size !== parsed.length) throw new Error("Repeated beneficiary");
  return parsed;
}
function checkShares(allocation: Share[], total: Amount, complete: boolean) {
  const subtotal = allocation.reduce((sum, share) => add(sum, fraction(share.amount)), fraction("0/1"));
  const order = compare(subtotal, fraction(total));
  if (order > ZERO || (complete && order !== ZERO)) throw new Error("Allocation does not conserve the award");
}
function evidence(raw: unknown): Evidence {
  const row = object(raw);
  const url = new URL(text(row.url, 1024));
  const fromRepo = url.href.startsWith(`${REPO_URL}/`) && /^\/(?:[^/]+\/){2}(?:pull\/\d+|blob\/[0-9a-f]{40}\/.+)$/i.test(url.pathname);
  const fromWiki = url.origin === "https://wiki.lefttosolve.com" && /^\/(?:d|p)\/[A-Za-z0-9_.%-]+$/.test(url.pathname);
  if ((!fromRepo && !fromWiki) || url.username || url.password || url.search) throw new Error("Unapproved evidence link");
  return { url: url.href, label: text(row.label, 150), version: text(row.version, 180) };
}
function role(raw: unknown): Role {
  const row = object(raw);
  return { handle: code(row.handle, /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/), label: text(row.label, 100) };
}
function change(raw: unknown, occurrence: number, cutoff: number): Change {
  const row = object(raw);
  const type = oneOf(row.type, ["allocation", "valuation", "attribution", "support"]);
  const when = date(row.date), revisionTime = Date.parse(when);
  if (revisionTime < occurrence || revisionTime > cutoff) throw new Error("Revision outside the public timeline");
  const previous = amount(row.previous), current = amount(row.current), delta = amount(row.delta);
  const hasAmounts = [previous, current, delta].some((value) => value !== null);
  if (hasAmounts) {
    if ((type !== "allocation" && type !== "valuation") || previous === null || current === null || delta === null ||
      previous.startsWith("-") || current.startsWith("-") || compare(add(fraction(previous), fraction(delta)), fraction(current)) !== ZERO) {
      throw new Error("Inconsistent correction amounts");
    }
  }
  const beneficiary = row.beneficiary === null ? null : code(row.beneficiary, /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/);
  const affectedRole = row.role === null ? null : role(row.role);
  if ((type === "allocation") !== (beneficiary !== null) || (type === "attribution") !== (affectedRole !== null)) throw new Error("Invalid correction identity scope");
  return { type, date: when, reason: text(row.reason, 280), previous, current, delta, beneficiary, role: affectedRole,
    evidence: row.evidence === null ? null : evidence(row.evidence) };
}
function record(raw: unknown, cutoff: number, scope: Scope, key: string): RecordSummary {
  const row = object(raw);
  const valuation = object(row.valuation);
  const state = oneOf(valuation.state, ["proposed", "unpriced", "posted"]);
  const value = amount(valuation.amount);
  const occurrence = date(row.occurrence);
  if (Date.parse(occurrence) > cutoff) throw new Error("Occurrence exceeds source cutoff");
  const policy = valuation.policy === null ? null : text(valuation.policy, 136);
  const accounting = oneOf(row.accounting, ["posted", "unposted", "unknown"]);
  const recognition = oneOf(row.recognition, ["recognized", "pending", "ineligible", "unknown"]);
  if (state === "unpriced" ? value !== null : value === null || value.startsWith("-") || policy === null) throw new Error("Inconsistent valuation");
  if ((state === "posted") !== (accounting === "posted") || (accounting === "posted" && recognition !== "recognized")) throw new Error("Inconsistent posting");
  const allocation = shares(row.allocation);
  const allocationComplete = row.allocationComplete;
  if (typeof allocationComplete !== "boolean" || (accounting !== "posted" && (allocation.length || allocationComplete))) throw new Error("Unposted allocation");
  if (accounting === "posted" && value !== null) checkShares(allocation, value, allocationComplete);
  let fictionalAccrual: FictionalAccrual | undefined;
  if (row.fictionalAccrual !== undefined && row.fictionalAccrual !== null) {
    const accrual = object(row.fictionalAccrual);
    const total = amount(accrual.amount);
    if (recognition !== "recognized" || accounting !== "unposted" || state !== "proposed" ||
      total === null || value !== total || typeof accrual.allocationComplete !== "boolean") {
      throw new Error("Fictional journal must remain separate from posted awards");
    }
    const parsed = shares(accrual.allocation);
    checkShares(parsed, total, accrual.allocationComplete);
    fictionalAccrual = { amount: total, allocationComplete: accrual.allocationComplete, allocation: parsed };
  }
  const changes = list(row.changes, 12, (entry) => change(entry, Date.parse(occurrence), cutoff));
  if (changes.some((entry, index) => index > 0 && Date.parse(entry.date) < Date.parse(changes[index - 1].date))) throw new Error("Out-of-order revisions");
  // Scoped portfolio reads disclose only revisions involving that contributor. The receipt has its own public admission.
  const scopedChanges = scope === "contributor" ? changes.filter((entry) =>
    (entry.beneficiary ?? entry.role?.handle)?.toLowerCase() === key) : changes;
  return {
    id: code(row.id, scopeKey.receipt), title: text(row.title, 150), target: code(row.target, scopeKey.problem), occurrence,
    mathematicalSupport: text(row.mathematicalSupport, 280), recognition,
    additionalBenefit: row.additionalBenefit === null ? null : text(row.additionalBenefit, 280),
    valuation: { state, amount: value, policy }, attribution: list(row.attribution, 20, role), allocationComplete, allocation, accounting,
    evidence: row.evidence === null ? null : evidence(row.evidence), changes: scopedChanges,
    ...(fictionalAccrual && { fictionalAccrual }),
  };
}

function support(raw: unknown): Support {
  const row = object(raw);
  return {
    title: text(row.title, 150),
    relation: oneOf(row.relation, ["independent", "alternative", "prerequisite", "reuse", "unresolved"]),
    status: oneOf(row.status, ["checked", "candidate", "open", "refuted"]),
    detail: text(row.detail, 280), evidence: evidence(row.evidence),
    ...(row.receipt === undefined ? {} : { receipt: code(row.receipt, scopeKey.receipt) }),
  };
}
/** The binding owns publication authority, snapshot cursors, and invalidation. Only the public projection enters this route. */
export async function readPublicRecognition(scope: Scope, key: string, cursor: string | null): Promise<Read> {
  try {
    type Binding = { fetch: typeof fetch };
    const sources = env as unknown as { NATIVE_RECOGNITION_READ?: Binding; NATIVE_FICTIONAL_RECOGNITION_READ?: Binding };
    const binding = sources.NATIVE_RECOGNITION_READ ?? sources.NATIVE_FICTIONAL_RECOGNITION_READ;
    const fictional = !sources.NATIVE_RECOGNITION_READ;
    if (!binding || (scope === "receipt" && cursor && !fictional)) return UNAVAILABLE;
    const query = new URLSearchParams({ scope, key, audience: "public", limit: String(MAX_RECORDS) });
    if (cursor) query.set("cursor", cursor);
    const response = await binding.fetch(`https://recognition.internal/v1/public-view?${query}`, {
      method: "GET", cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(4000), headers: { Accept: "application/json" },
    });
    if (!response.ok || !(response.headers.get("content-type") ?? "").startsWith("application/json")) return UNAVAILABLE;
    const body = object(await boundedJSON(response, MAX_BYTES));
    if (body.schema !== "native-recognition/v1" || body.audience !== "public" || body.scope !== scope || body.key !== key) return UNAVAILABLE;
    const status = oneOf(body.status, ["unavailable", "stale", "withdrawn", "changed", "current"]);
    if (status !== "current") return { status };
    const cutoff = date(body.cutoff), expires = date(body.expires);
    const now = Date.now();
    if (Date.parse(expires) <= now || Date.parse(cutoff) > now) return { status: "stale" };
    const next = body.next === null ? null : code(body.next, cursorShape);
    if (typeof body.complete !== "boolean" || (body.complete && next) || next === cursor && next !== null) return UNAVAILABLE;
    const records = list(body.records, MAX_RECORDS, (entry) => record(entry, Date.parse(cutoff), scope, key));
    if (fictional && records.some((item) => item.accounting === "posted")) return UNAVAILABLE;
    const relations = list(body.support, 60, support);
    if (scope === "receipt" && (records.length !== 1 || records[0].id !== key ||
      (next && !fictional) || ((cursor || next) && records[0].changes.length === 0))) return UNAVAILABLE;
    if (scope === "problem" && records.some((item) => item.target !== key)) return UNAVAILABLE;
    if (scope === "contributor" && records.some((item) =>
      item.changes.length === 0 &&
      !item.attribution.some(({ handle }) => handle.toLowerCase() === key) &&
      !item.allocation.some(({ beneficiary }) => beneficiary.toLowerCase() === key) &&
      !item.fictionalAccrual?.allocation.some(({ beneficiary }) => beneficiary.toLowerCase() === key))) return UNAVAILABLE;
    if (scope !== "problem" && relations.length) return UNAVAILABLE;
    const receipts = new Set(records.map(({ id }) => id));
    if (receipts.size !== records.length || relations.some(({ receipt }) => receipt !== undefined && !receipts.has(receipt))) return UNAVAILABLE;
    return { status, cutoff, expires: new Date(Math.min(Date.parse(expires), now + 30_000)).toISOString(), complete: body.complete, records, support: relations, next,
      ...(fictional && { fictional: true }) };
  } catch {
    return UNAVAILABLE;
  }
}
