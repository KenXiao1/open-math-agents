"use client";

import { useEffect, useState } from "react";
import Link from "@/components/Link";
import { PROFILE, type History, type Source, type TimeRange } from "@/lib/native-history/contract";

const kinds = { "pr-open": "Pull request opened", "pr-revision": "Revision recorded", "pr-landing": "Merge recorded", "pr-closed": "Closed without merge", "source-observation": "Source observation" };
const scope = { "pre-window-context": "Earlier context", "in-window": "Inside selected window", "window-start-uncertain": "May overlap window start" };

function Time({ value }: { value: string }) {
  return <time dateTime={value}>{value.replace("T", " ").replace(/(?:\.000)?Z$/, " UTC")}</time>;
}
function Range({ lo, hi }: TimeRange) {
  if (lo === hi) return lo === null ? <>Unavailable</> : <Time value={lo} />;
  return <>{lo ? <Time value={lo} /> : "Start unknown"} to {hi ? <Time value={hi} /> : "End unknown"}</>;
}
function Sources({ items, sha }: { items: Source[]; sha?: string | null }) {
  return <details className="recognition-source">
    <summary>Source and artifact version</summary>
    {items.length > 0 ? <ol>{items.map(({ url, sha256 }, index) => <li key={`${url}:${index}`}>
      <a href={url}>Open GitHub source {index + 1}</a>{sha256 && <><br />SHA-256 <code>{sha256}</code></>}
    </li>)}</ol> : <p>No source link is available in this view.</p>}
    {sha && <p>Proof SHA-256 <code>{sha}</code></p>}
  </details>;
}
export default function HistoricalTimeline({ query }: { query: string }) {
  const [data, setData] = useState<History | "unavailable" | "invalid" | null>(null);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => { controller.abort(); setData("unavailable"); }, 6000);
    (async () => {
      try {
        const response = await fetch(`/api/historical-replay?${query}`, { cache: "no-store", signal: controller.signal, credentials: "same-origin", redirect: "error" });
        if (controller.signal.aborted) return;
        if (response.status === 400) { setData("invalid"); return; }
        if (!response.ok) throw new Error("Unavailable history");
        const value = await response.json() as History;
        if (!controller.signal.aborted) setData(value.profile === PROFILE ? value : "unavailable");
      } catch {
        if (!controller.signal.aborted) setData("unavailable");
      } finally { clearTimeout(timeout); }
    })();
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [query, refresh]);

  const message = data === null ? "Loading the historical selection…" : data === "invalid" ? "Choose a valid UTC time within the replay window and check the optional observation cutoff." :
    data === "unavailable" ? "The retained historical projection is unavailable." : !data.timeline.length && !data.held.length ?
      "No retained observations qualify for this selection. Missing receipts and verification records leave earlier activity unresolved." : "Historical selection loaded.";

  return <section className="history-replay" aria-labelledby="history-replay-title">
    <h2 id="history-replay-title">Observation timeline</h2>
    <p role="status" className="recognition-note">{message}</p>
    {(data === "unavailable" || refresh > 0) && data !== "invalid" &&
      <button type="button" className="btn" aria-disabled={data === null} onClick={() => {
        if (data !== null) { setData(null); setRefresh(value => value + 1); }
      }}>Reload timeline</button>}
    {data && typeof data !== "string" && <>
      <dl className="recognition-facts">
        <dt>Evidence view</dt><dd>{data.selection.mode === "as-known" ? "Strict as-known" : "Retrospective"}</dd>
        <dt>Replay time</dt><dd><Time value={data.selection.asOf} /></dd>
        <dt>Evidence collected by</dt><dd><Time value={data.selection.observedBy} /></dd>
      </dl>
      <p>{data.counts.confirmed} dated observations ({data.counts.preWindow} earlier context, {data.counts.inWindow} inside the window). {data.counts.undatedOrUnresolved} occurrences held.
        {data.held.length > 0 && <> <a href="#history-held">Jump to held observations</a>.</>}
      </p>
      <p className="callout">The fixed replay follows {data.coverage.selectedPullRequests} selected GitHub pull requests{data.coverage.retainedObservations !== null && <> and contains {data.coverage.retainedObservations} retained observations</>}. Complete coverage of the five-day window is unknown. Original submission receipts, exact verification times and the preceding mathematical baseline remain unverified. Historical comparison and valuation are held for this replay.</p>
      <ol className="recognition-list">{data.timeline.map(({ start, end, chronology, observations }) => <li key={`${start}:${end}`}>
        <h3><Range lo={start} hi={end} /></h3>
        {chronology === "same-instant-no-priority-inference" && <p>Same recorded time. Priority remains unresolved.</p>}
        {chronology === "overlapping-order-unresolved" && <p>Intervals overlap. Exact order remains unresolved.</p>}
        <ul>{observations.map((event) => <li key={event.id}>
          <h4>PR #{event.pullRequest} · {kinds[event.kind]}</h4>
          <p><code>{event.target}</code> · {scope[event.scopeRelation]}</p>
          <p>{event.description}</p>
          <details className="recognition-source"><summary>Evidence timing</summary>
            <dl className="recognition-facts">
              <dt>Event time</dt><dd><Range {...event.eventTime} /></dd>
              <dt>Source availability</dt><dd><Range {...event.availability} /></dd>
              <dt>Collected</dt><dd><Time value={event.observedAt} /></dd>
              <dt>Original receipt</dt><dd>Unverified</dd>
              <dt>Exact verification</dt><dd>Unverified</dd>
            </dl>
          </details>
          <Sources items={event.sources} sha={event.proofSha256} />
        </li>)}</ul>
      </li>)}</ol>
      {data.held.length > 0 && <section aria-labelledby="history-held">
        <h3 id="history-held">Held observations</h3>
        <ul className="recognition-list">{data.held.map((event) => <li key={event.id}>
          <strong>PR #{event.pullRequest}</strong> · Occurrence time unresolved
          <Sources items={event.sources} />
        </li>)}</ul>
      </section>}
      <details className="recognition-source"><summary>Replay provenance</summary>
        <dl className="recognition-facts">
          <dt>Population</dt><dd>Selected GitHub pull requests #1–#8</dd>
          <dt>Window start</dt><dd><Time value={data.window.start} /></dd>
          <dt>Window end (exclusive)</dt><dd><Time value={data.window.end} /></dd>
          <dt>Source SHA-256</dt><dd><code>{data.provenance.sourceSha256}</code></dd>
          <dt>Projection SHA-256</dt><dd><code>{data.provenance.projectionSha256}</code></dd>
        </dl>
      </details>
    </>}
    <p><Link href="/points/review">Review archive coverage and unresolved evidence</Link></p>
  </section>;
}
