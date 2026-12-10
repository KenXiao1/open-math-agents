"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/Link";
import { formatAmount, type Evidence, type Read, type RecordSummary, type Scope, type Support } from "@/lib/native-recognition/contract";

const messages = {
  unavailable: "Current Contribution Points records are unavailable in this view.",
  stale: "This view needs a fresh publication check. Refresh to see the current records.",
  withdrawn: "The publisher withdrew this view.",
  changed: "The published snapshot changed. Refresh from the first page.",
};
const recognition = { recognized: "Recognized", pending: "Recognition review pending", ineligible: "Ineligible under the reviewed policy", unknown: "Recognition status unavailable" };
const relations: Record<Support["relation"], string> = {
  independent: "Independent result", alternative: "Alternative route", prerequisite: "Complementary prerequisite", reuse: "Reusable result", unresolved: "Unresolved obligation",
};
const checks: Record<Support["status"], string> = { checked: "Checked for this scope", candidate: "Candidate", open: "Open", refuted: "Refuted for this scope" };
const changeTypes = { allocation: "Beneficiary allocation", valuation: "Valuation", attribution: "Attribution", support: "Mathematical support" };
const portfolioFilters: Record<string, { label: string; matches: (row: RecordSummary) => boolean }> = {
  recognized: { label: "Recognized work", matches: (row) => row.recognition === "recognized" },
  pending: { label: "Pending review", matches: (row) => row.recognition === "pending" },
  unpriced: { label: "Recognized and unpriced", matches: (row) => row.recognition === "recognized" && row.valuation.state === "unpriced" },
  proposed: { label: "Proposed valuation", matches: (row) => row.valuation.state === "proposed" },
  posted: { label: "Official awards", matches: (row) => row.accounting === "posted" },
  changed: { label: "Role or allocation correction", matches: (row) => row.changes.length > 0 },
};

function Time({ value }: { value: string }) {
  return <time dateTime={value}>{value.replace("T", " ").replace(/(?:\.\d+)?Z$/, " UTC")}</time>;
}
function Source({ evidence }: { evidence: Evidence }) {
  return <details className="recognition-source">
    <summary>Source and version</summary>
    <p><a href={evidence.url}>{evidence.label}</a><br />Version <code>{evidence.version}</code></p>
  </details>;
}
function valuationLabel(row: RecordSummary) {
  const { state, amount } = row.valuation;
  if (state === "unpriced") return row.recognition === "recognized" ? "Unpriced" : "No valuation available";
  if (state === "proposed") return `${formatAmount(amount)} proposed units`;
  return `${formatAmount(amount)} Contribution Points (total award)`;
}
function PriorityRule() {
  return <details className="recognition-source">
    <summary>How original submission priority works</summary>
    <p>Independently authenticated original receipt evidence determines priority among eligible submissions. An earlier eligible submission can retain priority even if a later one is checked or merged first. The review keeps any independently useful work from the later submission.</p>
    <p><Link href="/points/review#activation-rehearsal">See the fictional correction rehearsal</Link></p>
  </details>;
}
function Receipt({ row }: { row: RecordSummary }) {
  return <article className="recognition-receipt">
    <h3>{row.title}</h3>
    <p><Link href={`/p/${encodeURIComponent(row.target)}#recognition`}>Problem and research support</Link></p>
    <p className="recognition-note">Recorded occurrence <Time value={row.occurrence} /></p>
    <dl className="recognition-facts">
      <dt>Mathematical support</dt><dd>{row.mathematicalSupport}</dd>
      <dt>Recognition</dt><dd>{recognition[row.recognition]}</dd>
      <dt>Additional benefit</dt><dd>{row.additionalBenefit ?? "No finding on additional benefit is published in this record."}</dd>
      <dt>{row.valuation.state === "posted" ? "Official Contribution Points" : "Proposed valuation"}</dt><dd>{valuationLabel(row)}
        {row.recognition === "recognized" && row.valuation.state === "unpriced" && <p className="recognition-note">Evidence supports the contribution. The current record carries no price.</p>}
        {row.valuation.state === "proposed" && row.valuation.amount === "0/1" && <p className="recognition-note">The proposed valuation is exactly zero in the reviewed scope.</p>}
      </dd>
      <dt>Contribution roles</dt><dd>{row.attribution.length ? <ul>{row.attribution.map(({ handle, label }) => <li key={`${handle}:${label}`}><Link href={`/a/${handle}#recognition`}>@{handle}</Link> · {label}</li>)}</ul> : "Roles unavailable"}</dd>
      <dt>Official beneficiary shares</dt><dd>{row.allocation.length ? <ul>{row.allocation.map(({ beneficiary, amount }) => <li key={beneficiary}><Link href={`/a/${beneficiary}#recognition`}>@{beneficiary}</Link> · {formatAmount(amount)} Contribution Points</li>)}</ul> : "No published allocations in this record"}</dd>
      <dt>Accounting</dt><dd>{row.accounting === "posted" ? "Posted award total" : row.accounting === "unposted" ? "No official award is published for this receipt." : "Unavailable"}</dd>
      {row.fictionalAccrual && <>
        <dt>Fictional journal</dt><dd>{formatAmount(row.fictionalAccrual.amount)} exact proposed units in a disposable journal.</dd>
        <dt>Fictional shares</dt><dd><ul>{row.fictionalAccrual.allocation.map(({ beneficiary, amount }) =>
          <li key={beneficiary}><Link href={`/a/${beneficiary}#recognition`}>@{beneficiary}</Link> · {formatAmount(amount)} proposed units</li>)}</ul>
          {!row.fictionalAccrual.allocationComplete && <p>Only part of this allocation is visible.</p>}</dd>
      </>}
    </dl>
    {row.accounting === "posted" && !row.allocationComplete && <p className="recognition-note">Visible allocations cover part of the award. Other shares are unavailable in this record.</p>}
    <details className="recognition-source">
      <summary>Receipt, evidence and policy</summary>
      <p>This published view gives the reviewed source and decision. The exact checked member and checker attempt are held in the authorized evidence record when available.</p>
      <dl className="recognition-facts">
        <dt>Receipt ID</dt><dd><code>{row.id}</code></dd>
        <dt>Evidence</dt><dd>{row.evidence ? <><a href={row.evidence.url}>{row.evidence.label}</a><br />Evidence version <code>{row.evidence.version}</code></> : "Source and version unavailable in this publication."}</dd>
        <dt>Policy</dt><dd>{row.valuation.policy ? <code>{row.valuation.policy}</code> : "Policy version unavailable."} <Link href="/points#categories">Category and scoring guide</Link></dd>
      </dl>
      <p className="recognition-note">The recorded occurrence is the timestamp supplied by the publisher. Any authenticated original receipt, checked version or calculation must be established by the linked evidence.</p>
    </details>
    <PriorityRule />
    <h4>Changes to this record</h4>
    {row.changes.length ? <ol className="recognition-list">{row.changes.map((item, index) => <li key={`${item.type}:${item.date}:${index}`}>
      <strong>{changeTypes[item.type]}</strong> · <Time value={item.date} />
      <p>{item.reason}</p>
      {item.beneficiary && <p>Beneficiary <Link href={`/a/${item.beneficiary}#recognition`}>@{item.beneficiary}</Link></p>}
      {item.role && <p><Link href={`/a/${item.role.handle}#recognition`}>@{item.role.handle}</Link> · {item.role.label}</p>}
      {item.previous !== null && <p>Previous {formatAmount(item.previous)} · Current {formatAmount(item.current)} · Exact change {formatAmount(item.delta)}</p>}
      {item.evidence && <Source evidence={item.evidence} />}
    </li>)}</ol> : <p>No changes appear in the current record.</p>}
  </article>;
}

function PartialSupportExample() {
  return <details className="recognition-source">
    <summary>Fictional example of independently surviving support</summary>
    <p>In the finite sum-of-two-squares exercise, one checked artifact supports 25 and 65. Another independently supports 25.</p>
    <ul className="recognition-list">
      <li><strong>25 remains supported.</strong> The independent artifact still provides <span role="math" aria-label="3 squared plus 4 squared equals 25">3² + 4² = 25</span>. The review stops relying on the invalidated artifact’s witness <span role="math" aria-label="0 squared plus 5 squared equals 25">0² + 5² = 25</span>.</li>
      <li><strong>65 loses checked support at that cut.</strong> Its witness <span role="math" aria-label="1 squared plus 8 squared equals 65">1² + 8² = 65</span> was carried by the invalidated artifact. A subsequent exact check of a new witness can restore support.</li>
    </ul>
    <p>An alternative proof can preserve an effect. Any dependent proof that used the invalidated artifact needs its own exact check before the replacement can support that composition.</p>
  </details>;
}

function SupportExplorer({ support, fictional }: { support: Support[]; fictional: boolean }) {
  const [relation, setRelation] = useState("");
  const [status, setStatus] = useState("");
  const visible = support.filter((item) => (!relation || item.relation === relation) && (!status || item.status === status));
  return <section aria-labelledby="support-title">
    <div className="recognition-head">
      <h3 id="support-title">Mathematical support</h3>
      {support.length > 1 && <div className="section-links">
        <label>Relationship{" "}
        <select className="select" value={relation} onChange={(event) => setRelation(event.currentTarget.value)}>
          <option value="">All relationships</option>
          {Object.entries(relations).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        </label>
        <label>Check status{" "}
        <select className="select" value={status} onChange={(event) => setStatus(event.currentTarget.value)}>
          <option value="">All check statuses</option>
          {Object.entries(checks).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        </label>
      </div>}
    </div>
    <p className="recognition-note" role="status">{visible.length} of {support.length} {support.length === 1 ? "relationship" : "relationships"} on this page. Each check applies to the cited result and its scope.</p>
    {!visible.length && <p>Try a different relationship or check status.</p>}
    <ul className="recognition-list">
      {visible.map((item, index) => <li key={`${item.evidence.url}:${item.relation}:${index}`}>
        <h4>{item.title}</h4>
        <p><strong>{relations[item.relation]}</strong> · {checks[item.status]}</p>
        <p>{item.detail}</p>
        {item.receipt && <p><Link href={`/contributions/${item.receipt}`} aria-label={`Read contribution receipt ${item.receipt}`}>Read contribution receipt</Link></p>}
        <Source evidence={item.evidence} />
      </li>)}
    </ul>
    {fictional && <PartialSupportExample />}
  </section>;
}

function AccountCredit({ row, subject }: { row: RecordSummary; subject: string }) {
  const roles = row.attribution.filter(({ handle }) => handle.toLowerCase() === subject);
  const official = row.allocation.find(({ beneficiary }) => beneficiary.toLowerCase() === subject);
  const fictional = row.fictionalAccrual?.allocation.find(({ beneficiary }) => beneficiary.toLowerCase() === subject);
  const allocationChanged = row.changes.some(({ type }) => type === "allocation");
  const roleChanged = row.changes.some(({ type }) => type === "attribution");
  return <>
    {roles.length > 0 && <p>Contribution roles · {roles.map(({ label }) => label).join(", ")}</p>}
    {official && <p>This account’s published allocation · {formatAmount(official.amount)} Contribution Points</p>}
    {fictional && <p>This account’s fictional share · {formatAmount(fictional.amount)} proposed units</p>}
    {!roles.length && !official && !fictional && <p>This account appears in the published correction history.</p>}
    {allocationChanged && <p>Allocation correction recorded for this account. See the contribution receipt.</p>}
    {roleChanged && <p>Role correction recorded for this account. See the contribution receipt.</p>}
  </>;
}

export default function RecognitionView({ scope, subject }: { scope: Scope; subject: string }) {
  const [read, setRead] = useState<Read | null>(null);
  const [page, setPage] = useState<{ cursor: string | null; visit: number }>({ cursor: null, visit: 0 });
  const request = useRef<AbortController | null>(null);
  const expiresSoon = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hasPaged, setHasPaged] = useState(false);
  const [previous, setPrevious] = useState<(string | null)[]>([]);
  const [portfolioFilter, setPortfolioFilter] = useState("");

  function open(cursor: string | null) {
    request.current?.abort();
    if (expiresSoon.current) clearTimeout(expiresSoon.current);
    setRead(null);
    setPage((last) => ({ cursor, visit: last.visit + 1 }));
  }
  function refresh() { setPrevious([]); setHasPaged(false); open(null); }

  useEffect(() => {
    if (document.visibilityState === "hidden") return;
    const controller = new AbortController();
    request.current = controller;
    const params = new URLSearchParams({ scope, key: subject });
    if (page.cursor) params.set("cursor", page.cursor);
    const timeout = setTimeout(() => {
      controller.abort();
      setRead({ status: "unavailable" });
    }, 5000);
    (async () => {
      try {
        const response = await fetch(`/api/recognition?${params}`, { cache: "no-store", signal: controller.signal, credentials: "same-origin", redirect: "error" });
        if (!response.ok) throw new Error("Unavailable view");
        const value = await response.json() as Read;
        if (controller.signal.aborted) return;
        if (value.status === "current") {
          const wait = Date.parse(value.expires) - Date.now();
          if (!Number.isFinite(wait) || wait <= 0) { setRead({ status: "stale" }); return; }
          expiresSoon.current = setTimeout(() => setRead({ status: "stale" }), wait);
        }
        setRead(value);
      } catch {
        if (!controller.signal.aborted) setRead({ status: "unavailable" });
      } finally {
        clearTimeout(timeout);
      }
    })();
    return () => {
      controller.abort();
      clearTimeout(timeout);
      if (expiresSoon.current) clearTimeout(expiresSoon.current);
    };
  }, [scope, subject, page]);

  useEffect(() => {
    const hide = () => {
      request.current?.abort();
      if (expiresSoon.current) clearTimeout(expiresSoon.current);
      setRead(null);
    };
    const onVisibilityChange = () => { if (document.visibilityState === "visible") refresh(); else hide(); };
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    addEventListener("pagehide", hide);
    addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      removeEventListener("pagehide", hide);
      removeEventListener("pageshow", onPageShow);
    };
  }, []);

  const title = scope === "problem" ? "Research support and recognition" : scope === "contributor" ? "Contribution portfolio" : "Recognition and credit";
  const current = read?.status === "current" ? read : null;
  const records = current?.records ?? [];
  const portfolioRule = portfolioFilters[portfolioFilter];
  const visible = scope === "contributor" && portfolioRule ? records.filter(portfolioRule.matches) : records;
  const status = !read ? "Checking the current publication…" : read.status !== "current" ? messages[read.status] :
    read.records.length || read.support.length ? "Current public view." : read.complete ? "No records are visible in this scope." : "This is an incomplete view. No records are visible on this page.";

  return <section className="panel profile-list recognition" id="recognition" aria-labelledby="recognition-title">
    <div className="recognition-head">
      <h2 id="recognition-title">{title}</h2>
      <button type="button" className="btn" onClick={refresh}>Refresh current view</button>
    </div>
    <p className="recognition-note" role="status">{status}</p>
    {scope === "contributor" && <>
      <p>Explore the work attributed to this account, its published credit and any changes to its roles or shares.</p>
      <p className="recognition-note">Additional records may appear in <a href="#submissions">submission history</a> or the <Link href="/points/history">historical timeline</Link>. See <a href="#solution-credit">Solution Points</a> for legacy credit.</p>
      <details className="recognition-source">
        <summary>Account and publication scope</summary>
        <p>Roles describe a person’s contribution. A beneficiary share records an allocation. This view uses the publisher’s account mapping and may omit historical aliases or work from other submission channels if their identity links are unresolved. Withdrawn records may be withheld.</p>
      </details>
      <PriorityRule />
    </>}
    {current && <>
      {current.fictional && <p className="callout">Fictional review data. The displayed recognition and supporting results belong to a local exercise.</p>}
      <p className="recognition-note">Source cutoff <Time value={current.cutoff} />.{!current.complete && (scope === "receipt" && current.next ?
        " Older published changes are available below." : " Coverage is limited to this published selection.")}</p>
      {scope === "problem" && current.support.length > 0 && <SupportExplorer support={current.support} fictional={Boolean(current.fictional)} />}
      {scope === "problem" && !current.support.length && <p>No mathematical support relationships are published on this page.</p>}
      {scope === "problem" && current.records.length > 0 && <h3>Contribution receipts</h3>}
      {scope === "contributor" && records.length > 0 && <div className="recognition-head">
        <label>Filter this page{" "}
          <select className="select" value={portfolioFilter} onChange={(event) => setPortfolioFilter(event.currentTarget.value)}>
            <option value="">All published records</option>
            {Object.entries(portfolioFilters).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <p className="recognition-note" role="status">Showing {visible.length} of {records.length} {records.length === 1 ? "record" : "records"} on this page.</p>
      </div>}
      {scope === "contributor" && records.length > 0 && !visible.length && <p>Choose another filter to see records on this page.</p>}
      {scope === "receipt" ? <Receipt row={current.records[0]} /> : visible.length > 0 && <ul className="recognition-list">
        {visible.map((row) => <li key={row.id}>
          <h3><Link href={`/contributions/${row.id}`}>{row.title}</Link></h3>
          <p>{row.mathematicalSupport}</p>
          <p>{recognition[row.recognition]} · {valuationLabel(row)}</p>
          {scope === "contributor" && <p><Link href={`/p/${encodeURIComponent(row.target)}#recognition`}>Problem and research support</Link></p>}
          {row.fictionalAccrual && <p>Fictional journal · no official award</p>}
          {scope === "contributor" && <AccountCredit row={row} subject={subject} />}
          <p><Time value={row.occurrence} /></p>
        </li>)}
      </ul>}
    </>}
    {scope === "receipt" && (hasPaged || current?.next) && <nav className="section-links" aria-label="Receipt correction history">
      <button type="button" className="btn" aria-disabled={!current?.next} onClick={() => {
        if (!current?.next) return;
        setHasPaged(true);
        open(current.next);
      }}>Older corrections</button>
      {page.cursor && current && <p className="recognition-note" role="status">Showing older changes from this publication.</p>}
    </nav>}
    {scope !== "receipt" && (hasPaged || current?.next) && <nav className="section-links" aria-label="Contribution records pages">
      <button type="button" className="btn" aria-disabled={!previous.length || !current} onClick={() => {
        if (!previous.length || !current) return;
        open(previous[previous.length - 1]);
        setPrevious(previous.slice(0, -1));
      }}>Previous contributions</button>
      <span aria-live="polite">Page {previous.length + 1}</span>
      <button type="button" className="btn" aria-disabled={!current?.next} onClick={() => {
        if (!current?.next) return;
        setHasPaged(true);
        setPrevious([...previous, page.cursor]);
        open(current.next);
      }}>Next contributions</button>
    </nav>}
    <noscript><p>Enable JavaScript to check the current publication.</p></noscript>
    <p className="recognition-note"><Link href="/points">Points Guide</Link> explains recognition, valuation and Solution Points.</p>
  </section>;
}
