import { createHash } from "node:crypto";
import Link from "@/components/Link";
import MathTitle from "@/components/MathTitle";
import { readSolvedRecords, readSteps } from "@/lib/db";
import { getProblem, getFullMany, settledEntry } from "@/lib/catalog";
import { parseStep } from "@/lib/steps";
import { outcomeOf, communityCheckOf } from "@/lib/outcome";
import { reviewReportUrl, reviewIssuesUrl } from "@/lib/reviewlinks";
import { REPO_URL } from "@/lib/site";
import { staticChecks, summarize, type StaticCheck } from "@/lib/auditstatic";
import { getAiFlags } from "@/lib/auditors";

export const revalidate = 300;
export const metadata = {
  title: "Review queue",
  description: "Open problems whose Lean proof was accepted but whose formal statement nobody has checked yet. Check one, open a review report, get credited.",
};

const PAGE_SIZE = 30;
const anchors = { checked: "sign-off", waiting: "waiting", flags: "ai-flags" } as const;
type Section = keyof typeof anchors;
const sections: Section[] = ["checked", "waiting", "flags"];
const labels = { checked: "Maintainer sign-off", waiting: "Statement and prior-art review", flags: "AI flag follow-up" };
type Query = Partial<Record<Section | "section" | "source" | "cut", string | string[]>>;
const unknownSource = { value: "unknown", label: "Catalogue source unavailable" };
const catalogueSource = (source?: string) => source ? { value: `catalogue:${source}`, label: source } : unknownSource;

function reviewHref(section: string, source: string, pages?: Record<Section, number>, cut?: string, anchor = "queue-results") {
  const params = new URLSearchParams();
  if (section) params.set("section", section);
  if (source) params.set("source", source);
  if (pages && cut) {
    for (const key of sections) if (pages[key] > 1) params.set(key, String(pages[key]));
    params.set("cut", cut);
  }
  return `/review${params.size ? `?${params}` : ""}#${anchor}`;
}

function pageOf<T>(records: T[], page: number, label: string, href: (next: number) => string) {
  const count = Math.ceil(records.length / PAGE_SIZE);
  const start = (page - 1) * PAGE_SIZE;
  return {
    rows: records.slice(start, start + PAGE_SIZE),
    controls: records.length > 0 && <nav aria-label={`${label} pages`} className="list-pagination">
      {page > 1 && <Link className="btn" href={href(page - 1)}>Previous</Link>}
      <span>{start + 1}–{Math.min(records.length, start + PAGE_SIZE)} of {records.length} available · Page {page} of {count}</span>
      {page < count && <Link className="btn" href={href(page + 1)}>Next</Link>}
    </nav>,
  };
}

/** The automatic statement checks (lib/auditstatic.ts) of the rows shown, from one D1 read capped in time: when it is
 * slow the page labels the checks unavailable. */
async function checksOf(ids: string[]): Promise<Map<string, StaticCheck[]>> {
  if (!ids.length) return new Map();
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<[]>((resolve) => { timer = setTimeout(() => resolve([]), 1500); });
  try {
    const full = await Promise.race([getFullMany(ids).catch(() => []), timeout]);
    return new Map(full.filter((f) => f.lean).map((f) => [f.id, staticChecks(f.lean)]));
  } finally {
    clearTimeout(timer!);
  }
}

/**
 * The statement-review queue: every accepted proof of an open problem whose statement has no review yet (outcome
 * "pending"), most notable first, with pre-filled review reports. Results the community already checked come first:
 * they only wait for a maintainer's sign-off. Nothing here changes a result's status; tools/review_vote.py records votes.
 */
export default async function ReviewQueue({ searchParams }: { searchParams: Promise<Query> }) {
  const [solved, steps, query] = await Promise.all([readSolvedRecords(), readSteps(), searchParams]);
  const stepIds = new Set(steps?.map((s) => s.id));
  let missingCatalogue = 0;
  const pending = solved.value.flatMap((s) => {
    if (stepIds.has(s.problem_id)) return [];
    const p = getProblem(s.problem_id);
    if (!p) {
      if (!parseStep(s.problem_id) && !settledEntry(s.problem_id)) missingCatalogue++;
      return [];
    }
    return outcomeOf(p.kind, s.problem_id) === "pending" ? [{ s, p, check: communityCheckOf(s.problem_id) }] : [];
  });
  const compareId = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
  const checked = pending.filter(({ check }) => check !== null).sort((a, b) => compareId(a.s.problem_id, b.s.problem_id));
  const waiting = pending.filter(({ check }) => check === null)
    .sort((a, b) => (b.p.fame - a.p.fame) || (b.p.difficulty - a.p.difficulty) || compareId(a.s.problem_id, b.s.problem_id));
  const flags = getAiFlags()
    .map((f) => ({ ...f, p: getProblem(f.id) }))
    .sort((a, b) => ((b.p?.fame ?? 0) - (a.p?.fame ?? 0)) || compareId(a.id, b.id));
  const sourceOptions = [...new Map([...pending, ...flags].map(({ p }) => {
    const option = catalogueSource(p?.source);
    return [option.value, option] as const;
  })).values()].sort((a, b) => a.label.localeCompare(b.label));
  const section = typeof query.section === "string" && sections.some((key) => key === query.section) ? query.section : "";
  const source = typeof query.source === "string" ? sourceOptions.find(({ value }) => value === query.source)?.value ?? "" : "";
  const matchesSource = ({ p }: { p?: { source: string } }) => !source || catalogueSource(p?.source).value === source;
  const filtered = { checked: checked.filter(matchesSource), waiting: waiting.filter(matchesSource), flags: flags.filter(matchesSource) };
  const show = (key: Section) => !section || section === key;
  const pages = { checked: 1, waiting: 1, flags: 1 };
  let invalidPage = false;
  for (const key of sections) {
    const raw = query[key];
    if (raw === undefined) continue;
    if (typeof raw !== "string" || !/^[1-9][0-9]{0,8}$/.test(raw) || !show(key)
      || Number(raw) > Math.max(1, Math.ceil(filtered[key].length / PAGE_SIZE))) {
      invalidPage = true;
    } else {
      pages[key] = Number(raw);
    }
  }
  // Hash the ordered public projections used to classify and render this view. The upstream reads have no shared cutoff.
  const resultKey = ({ s, p, check }: typeof pending[number]) => [
    s.problem_id, s.pr_url, s.handle, s.created_at, s.polarity, p.title, p.source,
    check && [check.reporter, check.confirmed_by, check.issue, check.date],
  ];
  const cut = createHash("sha256").update(JSON.stringify([
    "review/v1", PAGE_SIZE, solved.ok, steps !== null, missingCatalogue, section, source,
    show("checked") && filtered.checked.map(resultKey),
    show("waiting") && filtered.waiting.map(resultKey),
    show("flags") && filtered.flags.map(({ id, p, reason }) => [id, p?.title, p?.source, reason]),
  ])).digest("hex");
  const changedCut = (query.cut !== undefined || sections.some((key) => query[key] !== undefined)) && query.cut !== cut;
  const invalidFilter = (query.section != null && query.section !== section) || (query.source != null && query.source !== source);
  const hold = changedCut || invalidFilter || invalidPage;
  const page = <T,>(key: Section, records: T[]) => pageOf(hold || !show(key) ? [] : records, pages[key], labels[key],
    (next) => reviewHref(section, source, { ...pages, [key]: next }, cut, anchors[key]));
  const waitingPage = page("waiting", filtered.waiting);
  const checkedPage = page("checked", filtered.checked);
  const flagsPage = page("flags", filtered.flags);
  const checks = await checksOf(waitingPage.rows.map(({ s }) => s.problem_id));
  const incompleteResults = !solved.ok || steps === null || missingCatalogue > 0;
  const emptyResults = (key: Section) => key !== "flags" && incompleteResults
    ? "No matching cases could be established from the available records. Coverage is incomplete."
    : "No matching cases in the available records.";
  return (
    <main className="wrap prose" style={{ maxWidth: 1000 }}>
      <h1>Review queue</h1>
      <p>
        Lean proves the formal statement; it cannot tell whether that statement says what the original problem says, or whether the result was already
        known. Accepted proofs awaiting those checks appear as <i>statement being verified</i>.
      </p>
      <p className="recognition-note">This queue covers the available result and public review records. The sources have no shared cutoff, so newer cases may be missing.</p>
      {incompleteResults && <div className="callout">
        <p>Coverage for statement review and sign-off is incomplete.</p>
        <ul>
          {!solved.ok && <li>{solved.value.length ? "The result ledger returned a partial set of records." : "Result records are unavailable."}</li>}
          {steps === null && <li>The reduction-step index is unavailable.</li>}
          {missingCatalogue > 0 && <li>{missingCatalogue.toLocaleString("en")} result {missingCatalogue === 1 ? "record has" : "records have"} no matching catalogue entry to determine review eligibility.</li>}
        </ul>
      </div>}
      <p><a href="#queue-results">Browse review cases</a></p>
      <h2>How to review one</h2>
      <ol>
        <li>Open the problem and its proof. Compare the Lean statement with the source word by word: quantifiers, ranges, offsets, definitions, degenerate cases
          (n = 0, empty sets, Lean&apos;s default values such as <code>sSup ∅ = 0</code> or division by zero).</li>
        <li>Look at the <i>automatic checks</i> column first: it lists the coercions, default values and shapes worth a second look (ℕ subtraction,
          division by zero, <code>sSup ∅</code>, a docstring admitting a solved case, a variable the statement never uses). They are hints computed from the
          text, not a review: an empty cell does not mean the statement is faithful.</li>
        <li>Search for prior art: the source&apos;s own comments and references, papers, arXiv, erdosproblems.com, public Lean libraries.</li>
        <li>Open a review report with the links below (the problem and the pull request are filled in). Choose <i>the result is genuinely new</i> if
          everything checks out, or the problem you found, and give the evidence.</li>
        <li>Confirm other people&apos;s reports: a comment line <code>/confirm</code>, or <code>/object</code> with a reason, on an{" "}
          <a href={`${REPO_URL}/issues?q=${encodeURIComponent('is:issue is:open in:title "Review:"')}`} target="_blank" rel="noreferrer">open review report</a>.
          With 2 confirmations from established contributors (GitHub account at least 60 days old with pull requests merged here on 2 different days, the first at least 3 days ago, or a maintainer, or a listed trusted reviewer), no objection and 24
          hours, a bot records it and credits everyone on <Link href="/contributors#reviewers">Reviewers</Link>.</li>
      </ol>
      <p style={{ fontSize: ".9rem", color: "var(--muted)" }}>
        A confirmed check is listed as <i>checked by the community, awaiting maintainer sign-off</i>; a maintainer then marks it solved. Findings that lower a claim
        (mis-stated, already known, loophole) are applied by the vote directly. You cannot review your own proof. See{" "}
        <a href={`${REPO_URL}/blob/main/VERIFY.md`} target="_blank" rel="noreferrer">VERIFY.md</a>, section 3.
      </p>

      <h2 id="queue-results" tabIndex={-1}>Browse review cases</h2>
      <form key={JSON.stringify([section, source])} method="get" action="/review#queue-results">
        <div className="searchbar">
          <label htmlFor="review-section">
            Review section
            <select className="select" id="review-section" name="section" defaultValue={section}>
              <option value="">All sections</option>
              {sections.map((key) => <option key={key} value={key}>{labels[key]}</option>)}
            </select>
          </label>
          <label htmlFor="review-source">
            Catalogue source
            <select className="select" id="review-source" name="source" defaultValue={source}>
              <option value="">All sources</option>
              {sourceOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        <button className="btn" type="submit">Apply filters</button>{" "}
        {(section || source || invalidFilter) && <Link href="/review#queue-results">Clear filters</Link>}
      </form>

      {hold && <div className="callout">
        <p>{changedCut ? "The requested queue page has expired or its source records have changed."
          : invalidFilter ? "The requested review filter is unavailable."
            : "The requested review page is out of range."}</p>
        <Link href={reviewHref(section, source)}>Restart browsing from the first page</Link>
      </div>}

      {!hold && show("checked") && (
        <>
          <h3 id="sign-off" tabIndex={-1}>Checked by the community, awaiting sign-off</h3>
          <p className="recognition-note">Next step is maintainer sign-off. The review issue records the community check.</p>
          {checkedPage.rows.length ? <table className="t action-table" role="table" aria-labelledby="sign-off">
            <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Result</th><th scope="col" role="columnheader">Checked by</th><th scope="col" role="columnheader">Links</th></tr></thead>
            <tbody role="rowgroup">
              {checkedPage.rows.map(({ s, p, check }) => {
                const reviewers = [check?.reporter, ...(check?.confirmed_by ?? [])].filter(Boolean).map((handle) => `@${handle}`).join(", ");
                return (
                  <tr role="row" key={s.problem_id}>
                    <td role="cell" className="action-title"><Link href={`/p/${encodeURIComponent(s.problem_id)}`}><MathTitle text={p.title} /></Link></td>
                    <td role="cell" style={{ fontSize: ".85rem" }}><span className="mobile-label" aria-hidden="true">Checked by </span>{reviewers || "Reviewers unavailable"}</td>
                    <td role="cell" className="action-links">
                      {check?.issue && <a href={`${REPO_URL}/issues/${check.issue}`} target="_blank" rel="noreferrer" aria-label={`Review issue for ${s.problem_id}`}>Issue</a>}
                      <a href={s.pr_url.replace(/#closed$/, "")} target="_blank" rel="noreferrer" aria-label={`Proof for ${s.problem_id}`}>Proof</a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table> : <p>{emptyResults("checked")}</p>}
          {checkedPage.controls}
        </>
      )}

      {!hold && show("waiting") && <>
      <h3 id="waiting" tabIndex={-1}>Waiting for a reviewer</h3>
      <p className="recognition-note">Compare the formal statement with the original and check for prior art. Cases are sorted by catalogue prominence and difficulty.</p>
      {waitingPage.rows.length ? <table className="t action-table" role="table" aria-labelledby="waiting">
        <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Result</th><th scope="col" role="columnheader">Source</th><th scope="col" role="columnheader">Solver</th><th scope="col" role="columnheader">Automatic checks</th><th scope="col" role="columnheader">Review</th></tr></thead>
        <tbody role="rowgroup">
          {waitingPage.rows.map(({ s, p }) => (
            <tr role="row" key={s.problem_id}>
              <td role="cell" className="action-title"><Link href={`/p/${encodeURIComponent(s.problem_id)}`}><MathTitle text={p.title} /></Link></td>
              <td role="cell"><span className="mobile-label" aria-hidden="true">Source </span>{p.source || unknownSource.label}</td>
              <td role="cell" style={{ fontSize: ".85rem" }}><span className="mobile-label" aria-hidden="true">Solver </span>@{s.handle}</td>
              <td role="cell" style={{ fontSize: ".85rem" }}>{(() => {
                const c = checks.get(s.problem_id);
                if (!c?.length) return <span><span className="mobile-label" aria-hidden="true">Automatic checks </span>{c ? "No hints found" : "Checks unavailable"}</span>;
                const top = c.filter((check) => check.severity !== "low");
                return <details>
                  <summary><span className="mobile-label" aria-hidden="true">Automatic checks </span>{top.length ? summarize(top) : `${c.length} low-severity hints`}</summary>
                  <ul>{c.map((check, index) => <li key={index}>{check.severity} — {check.message}</li>)}</ul>
                </details>;
              })()}</td>
              <td role="cell" className="action-links">
                <a href={s.pr_url.replace(/#closed$/, "")} target="_blank" rel="noreferrer" aria-label={`Proof for ${s.problem_id}`}>Proof</a>
                <a href={reviewReportUrl(s.problem_id, { confirm: true, prUrl: s.pr_url })} target="_blank" rel="noreferrer" aria-label={`Confirm ${s.problem_id}`}>Confirm</a>
                <a href={reviewReportUrl(s.problem_id, { prUrl: s.pr_url })} target="_blank" rel="noreferrer" aria-label={`Report an issue with ${s.problem_id}`}>Report</a>
                <a href={reviewIssuesUrl(s.problem_id)} target="_blank" rel="noreferrer" aria-label={`Reports for ${s.problem_id}`}>Reports</a>
              </td>
            </tr>
          ))}
        </tbody>
      </table> : <p>{emptyResults("waiting")}</p>}
      {waitingPage.controls}
      </>}

      {!hold && show("flags") && (
        <>
          <h3 id="ai-flags" tabIndex={-1}>AI flags awaiting human review</h3>
          <p style={{ fontSize: ".9rem", color: "var(--muted)" }}>
            During the night of 29–30 November, AI reviewers flagged these formal statements as not saying what the problem says. The flags already count
            (the results show as mis-stated), but no person has checked them, and AI reviewers are better at finding defects than at being right every time. If
            a flag is wrong, open a review report with the evidence: a maintainer can lift it. Sorted by catalogue prominence.
          </p>
          {flagsPage.rows.length ? <table className="t action-table" role="table" aria-labelledby="ai-flags">
            <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Problem</th><th scope="col" role="columnheader">Why it was flagged</th><th scope="col" role="columnheader">Links</th></tr></thead>
            <tbody role="rowgroup">
              {flagsPage.rows.map((f) => (
                <tr role="row" key={f.id}>
                  <td role="cell" className="action-title"><Link href={`/p/${encodeURIComponent(f.id)}`}>{f.p ? <MathTitle text={f.p.title} /> : f.id}</Link></td>
                  <td role="cell" style={{ fontSize: ".85rem" }}><span className="mobile-label" aria-hidden="true">Why </span>{aiReason(f.reason)}</td>
                  <td role="cell" className="action-links">
                    <a href={reviewReportUrl(f.id)} target="_blank" rel="noreferrer" aria-label={`Challenge the AI flag for ${f.id}`}>Challenge</a>
                    <a href={reviewIssuesUrl(f.id)} target="_blank" rel="noreferrer" aria-label={`Reports for ${f.id}`}>Reports</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table> : <p>{emptyResults("flags")}</p>}
          {flagsPage.controls}
        </>
      )}
    </main>
  );
}

/** The flag's reason without the night audit's common preamble, cut to a table cell. */
function aiReason(reason: string) {
  const r = reason.replace(/^Night audit[^:]*:\s*/u, "");
  return r.length > 260 ? `${r.slice(0, 259).trimEnd()}…` : r;
}
