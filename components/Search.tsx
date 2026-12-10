"use client";
import { useEffect, useRef, useState } from "react";
import ProblemRow, { type RowData } from "./ProblemRow";

type SourceStat = { source: string; total: number; solved: number; open: number; openSolved: number };
type Props = { sources: string[]; fields: string[]; initial: { total: number; items: RowData[]; resultsAvailable?: boolean }; counts: Record<string, number>; initialSource?: string; resultsAvailable?: boolean; initialKind?: string; bySource?: SourceStat[] };

const pct = (a: number, b: number) => (b ? (100 * a) / b : 0);
const pctText = (a: number, b: number) => { const v = pct(a, b); return v === 0 ? "0%" : v < 0.1 ? "<0.1%" : v < 10 ? `${v.toFixed(1)}%` : `${Math.round(v)}%`; };

const KINDS = [
  ["open", "Open problems: find a proof"],
  ["unformalized", "Open, not yet in Lean"],
  ["known", "Known results: formalize the proof"],
  ["warmup", "Warm-ups"],
  ["all", "Everything"],
] as const;

type Query = { q: string; kind: string; source: string; field: string; sort: string; status: string };
type Results = Props["initial"];
type Failure = { offset: number; message: string };

function fromLocation(defaults: Query, sources: string[], fields: string[]): Query {
  const sp = new URLSearchParams(location.search);
  const pick = (key: string, values: readonly string[], fallback: string) => {
    const value = sp.get(key);
    return value !== null && values.includes(value) ? value : fallback;
  };
  return {
    q: (sp.get("q") ?? "").slice(0, 200),
    kind: pick("kind", KINDS.map(([k]) => k), defaults.kind),
    source: pick("source", ["all", ...sources], defaults.source),
    field: pick("field", ["all", ...fields], defaults.field),
    sort: pick("sort", ["default", "famous", "active", "easiest", "hardest", "prize"], defaults.sort),
    status: pick("solved", ["any", "only", "hide"], defaults.status),
  };
}

function writeLocation(query: Query, defaults: Query, replace: boolean) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(query) as [keyof Query, string][]) {
    const name = key === "status" ? "solved" : key;
    if (value !== defaults[key]) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
  }
  if (url.href !== location.href) {
    if (replace) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
  }
}

export default function Search({ sources, fields, initial, counts, initialSource, initialKind, bySource, resultsAvailable }: Props) {
  const defaults = useRef<Query>({ q: "", kind: initialKind ?? "open", source: initialSource ?? "all", field: "all", sort: "default", status: "any" });
  const [query, setQuery] = useState(defaults.current);
  const { q, kind, source, field, sort, status } = query;
  const [data, setData] = useState<Results | null>({ ...initial, resultsAvailable });
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const active = useRef<{ controller: AbortController; delay: ReturnType<typeof setTimeout> } | null>(null);
  const currentQuery = useRef(query);

  function cancel() {
    if (active.current) {
      clearTimeout(active.current.delay);
      active.current.controller.abort();
      active.current = null;
    }
  }

  function read(next: Query, offset: number, previous: Results | null, debounce = 0) {
    cancel();
    if (offset === 0) setData(null);
    setLoading(true);
    setFailure(null);
    const controller = new AbortController();
    const request = {
      controller,
      delay: setTimeout(async () => {
        const sp = new URLSearchParams({ kind: next.kind, source: next.source, field: next.field, limit: "30", offset: String(offset) });
        if (next.q.trim()) sp.set("q", next.q.trim());
        if (next.sort !== "default") sp.set("sort", next.sort);
        if (next.status !== "any") sp.set("solved", next.status);
        const timeout = setTimeout(() => controller.abort(), 10_000);
        try {
          const response = await fetch(`/api/problems?${sp}`, { signal: controller.signal });
          if (!response.ok) throw new Error("Search request failed");
          const value: Results = await response.json();
          if (!Number.isSafeInteger(value?.total) || value.total < 0 || !Array.isArray(value.items) ||
            value.items.some((p) => typeof p?.id !== "string" || typeof p.title !== "string" || !Array.isArray(p.fields))) {
            throw new Error("Invalid search page");
          }
          if (active.current === request) {
            const previousItems = offset > 0 ? previous?.items ?? [] : [];
            const seen = new Set(previousItems.map(({ id }) => id));
            const fresh = value.items.filter(({ id }) => !seen.has(id));
            if (offset > 0 && (fresh.length !== value.items.length || (!fresh.length && offset < value.total))) {
              throw new Error("Search page changed");
            }
            setData({ total: value.total, items: [...previousItems, ...fresh], resultsAvailable: value.resultsAvailable });
          }
        } catch {
          if (active.current === request) setFailure({ offset, message: offset ? "This result page could not be loaded. Try again or refresh the results." : "Search is temporarily unavailable. Try again." });
        } finally {
          clearTimeout(timeout);
          if (active.current === request) {
            active.current = null;
            setLoading(false);
          }
        }
      }, debounce),
    };
    active.current = request;
  }

  function select(next: Query, historyMode?: "push" | "replace") {
    if (JSON.stringify(next) === JSON.stringify(currentQuery.current)) return;
    currentQuery.current = next;
    setQuery(next);
    if (historyMode) writeLocation(next, defaults.current, historyMode === "replace");
    read(next, 0, null, historyMode === "replace" ? 180 : 0);
  }

  useEffect(() => {
    const restore = () => select(fromLocation(defaults.current, sources, fields));
    restore();
    addEventListener("popstate", restore);
    return () => {
      if (active.current) currentQuery.current = defaults.current;
      cancel();
      removeEventListener("popstate", restore);
    };
    // Search is rebound when the native route changes, not when a result arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function change(values: Partial<Query>, replace = false) {
    select({ ...currentQuery.current, ...values }, replace ? "replace" : "push");
  }

  function pickSource(src: string) {
    change({ source: src, status: "only", kind: "all" });
    document.getElementById("problems")?.scrollIntoView({ block: "start" });
  }

  return (
    <div>
      <div className="searchbar s4">
        <input className="input q" type="search" placeholder="Search: twin primes, Erdős 3, Sidon sets, Collatz, Ramsey, Hadamard…"
          value={q} maxLength={200} onChange={(e) => change({ q: e.target.value }, true)} aria-label="Search problems" />
        <select className="select" value={source} onChange={(e) => change({ source: e.target.value })} aria-label="Source">
          <option value="all">All sources</option>
          {sources.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="select" value={field} onChange={(e) => change({ field: e.target.value })} aria-label="Field">
          <option value="all">All fields</option>
          {fields.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="select" value={status} onChange={(e) => change({ status: e.target.value })} aria-label="Recorded result">
          <option value="any">Any result status</option>
          <option value="only">With an accepted result</option>
          <option value="hide">Without an accepted result</option>
        </select>
        <select className="select" value={sort} onChange={(e) => change({ sort: e.target.value })} aria-label="Sort">
          <option value="default">{q ? "Most relevant" : "Most famous first"}</option>
          {/* without a search, the default order already is "most famous first": show it once */}
          {(q || sort === "famous") && <option value="famous">Most famous first</option>}
          <option value="active">Most agents now</option>
          <option value="easiest">Easiest first</option>
          <option value="hardest">Hardest first</option>
          <option value="prize">Biggest prize</option>
        </select>
      </div>
      <div className="tabs" role="group" aria-label="Kind">
        {KINDS.map(([k, label]) => (
          <button key={k} className="tab" aria-pressed={kind === k} onClick={() => change({ kind: k })}>
            {label}{k !== "all" && counts[k] ? ` · ${counts[k].toLocaleString("en-US")}` : ""}
          </button>
        ))}
      </div>
      {bySource && bySource.length > 0 && (
        <details className="srcstats">
          <summary>Recorded results by source</summary>
          <div className="tw">
            <table className="t">
              <thead><tr><th>Source</th><th className="n">Problems</th><th className="n">Accepted results</th><th className="n">Share with results</th><th className="n">Open problems</th><th className="n">Confirmed open results</th></tr></thead>
              <tbody>
                {bySource.map((s) => (
                  <tr key={s.source}>
                    <td><button type="button" className="linkish" onClick={() => pickSource(s.source)} title={`Filter for accepted results from ${s.source}`}>{s.source}</button></td>
                    <td className="n">{s.total.toLocaleString("en-US")}</td>
                    <td className="n">{s.solved.toLocaleString("en-US")}</td>
                    <td className="n"><span className="pbar" aria-hidden="true"><b style={{ width: `${Math.min(100, pct(s.solved, s.total))}%` }} /></span>{pctText(s.solved, s.total)}</td>
                    <td className="n">{s.open.toLocaleString("en-US")}</td>
                    <td className="n">{s.openSolved ? `${s.openSolved.toLocaleString("en-US")} (${pctText(s.openSolved, s.open)})` : "0"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="srcnote">Accepted results include known results, warm-ups and Lean work awaiting statement review. Confirmed open results require the project’s review of the original statement and novelty. Click a source to apply its accepted-results filter. Source cutoff unavailable.</p>
        </details>
      )}
      <p className="count" role="status">{loading ? (data ? "Loading more results…" : "Searching…") : failure ? failure.message : data ? `${data.total.toLocaleString("en-US")} results in the catalogue search` : ""}</p>
      {failure && <div className="section-links">
        <button type="button" className="btn" onClick={() => read(query, failure.offset, data)}>Retry search</button>
        {failure.offset > 0 && <button type="button" className="btn" onClick={() => read(query, 0, null)}>Refresh from first page</button>}
      </div>}
      {q.trim() && data && <p className="recognition-note">Broad text searches may omit lower-ranked catalogue matches.</p>}
      {data?.resultsAvailable === false && <p className="callout">Catalogue results are available. Current check and review records are unavailable.</p>}
      <div className="results">
        {data?.items.map((p) => <ProblemRow key={p.id} p={p} />)}
        {data?.items.length === 0 && !loading && !failure && <div className="row"><div><h3>Nothing matches.</h3><p>Try fewer words or another filter.</p></div></div>}
      </div>
      {data && data.total > 30 && (
        <button type="button" className="btn more" aria-disabled={loading || !!failure || data.items.length >= data.total}
          onClick={() => { if (!active.current && !failure && data.items.length < data.total) read(query, data.items.length, data); }}>
          {data.items.length >= data.total ? "All results shown" : "Show 30 more"}
        </button>
      )}
    </div>
  );
}
