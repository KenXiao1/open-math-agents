"use client";

import { useEffect, useState } from "react";

type Coverage = { status: "partial"; commitment: string; pages: number; observations: number; uniqueObservationIds: number;
  documentaryGroups: number; linkedPrNumbers: number; archivedObservationsStale: boolean; archiveLatestReportedEvent: string; fixedReplayEndExclusive: string; historicalCollection: string;
  contiguousCoverageThrough: string | null; lastSuccessfulGenuineRefreshAt: string | null;
  scoringCompleteThrough: string | null; accountingCompleteThrough: string | null;
  lanes: { id: string; pages: number; observations: number; undatedObservations: number; firstReportedEventAt: string | null; lastReportedEventAt: string | null }[];
  reviewData?: { revision: string; preferredRefreshHours: number; staleAfterHours: number;
    policy: { candidate: string; challenger: string };
    populations: { rateFreeComparisons: number; heldResearchComparisons: number; conditionalDiagnosticFindings: number; pricedContributions: number } } };
export function UtcTime({ value, fallback = "Unestablished" }: { value: string | null; fallback?: string }) {
  return value ? <time dateTime={value}>{value.replace("T", " ").replace(/Z$/, " UTC")}</time> : <>{fallback}</>;
}
const count = new Intl.NumberFormat("en-GB");

export function useReviewCoverage() {
  const [coverage, setCoverage] = useState<Coverage | "unavailable" | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
      setCoverage("unavailable");
    }, 5000);
    fetch("/api/review-coverage", { cache: "no-store", credentials: "same-origin", redirect: "error", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Unavailable coverage manifest");
        const body = await response.json() as Coverage;
        if (!controller.signal.aborted) setCoverage(body.status === "partial" ? body : "unavailable");
      })
      .catch(() => { if (!controller.signal.aborted) setCoverage("unavailable"); })
      .finally(() => clearTimeout(timeout));
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [attempt]);

  function retry() {
    if (coverage === null) return;
    setCoverage(null);
    setAttempt(value => value + 1);
  }
  return { coverage, retry, hasRetried: attempt > 0 };
}

export function CoverageCutoffs({ coverage }: { coverage: Coverage | null }) {
  return <>
    <dt>Independently reconciled source cutoff</dt><dd><UtcTime value={coverage?.contiguousCoverageThrough ?? null} /></dd>
    <dt>Last successful genuine refresh</dt><dd><UtcTime value={coverage?.lastSuccessfulGenuineRefreshAt ?? null} fallback="Unavailable" /></dd>
    <dt>Genuine scoring complete through</dt><dd><UtcTime value={coverage?.scoringCompleteThrough ?? null} /></dd>
    <dt>Genuine accounting complete through</dt><dd><UtcTime value={coverage?.accountingCompleteThrough ?? null} /></dd>
  </>;
}

export default function ReviewCoverageManifest() {
  const { coverage, retry, hasRetried } = useReviewCoverage();
  return <section className="panel" aria-labelledby="review-source-register">
    <h2 id="review-source-register">Retained source coverage</h2>
    {coverage === null ? <p role="status">Checking the staged evidence manifest…</p> : coverage === "unavailable" ?
      <><p role="status">The retained coverage manifest is unavailable. The fictional rehearsal uses a separate source.</p>
        <dl className="recognition-facts"><CoverageCutoffs coverage={null} /></dl></> : <>
        <p role="status">{coverage.archivedObservationsStale ? "Stale and incomplete documentary archive." : "Partial documentary archive."} {count.format(coverage.observations)} observations across {count.format(coverage.pages)} pages and {coverage.lanes.length} source lanes.</p>
        <dl className="recognition-facts">
          <dt>Distinct observation IDs</dt><dd>{count.format(coverage.uniqueObservationIds)}</dd>
          <dt>Documentary groups</dt><dd>{count.format(coverage.documentaryGroups)}</dd>
          <dt>Linked PR numbers</dt><dd>{count.format(coverage.linkedPrNumbers)}</dd>
          <dt>Latest reported archive event</dt><dd><UtcTime value={coverage.archiveLatestReportedEvent} /></dd>
          <dt>Fixed replay window end (exclusive)</dt><dd><UtcTime value={coverage.fixedReplayEndExclusive} /></dd>
          <dt>Fixed replay evidence collected</dt><dd><UtcTime value={coverage.historicalCollection} /></dd>
          <CoverageCutoffs coverage={coverage} />
          <dt>Pending contributions</dt><dd>Complete intake is required to establish their number.</dd>
          {coverage.reviewData && <>
            <dt>Genuine-data freshness</dt><dd>Unestablished. Target refresh every {coverage.reviewData.preferredRefreshHours} hours. A verified cut becomes stale after {coverage.reviewData.staleAfterHours} hours.</dd>
            <dt>Review policies</dt><dd><code>{coverage.reviewData.policy.candidate}</code> and <code>{coverage.reviewData.policy.challenger}</code>. Valuation remains held.</dd>
            <dt>Selected research</dt><dd>{coverage.reviewData.populations.rateFreeComparisons} rate-free comparisons, {coverage.reviewData.populations.heldResearchComparisons} held comparisons and {coverage.reviewData.populations.conditionalDiagnosticFindings} conditional diagnostic findings.</dd>
          </>}
        </dl>
        <details className="recognition-source">
          <summary>Show source lanes and manifest commitment</summary>
          <ul className="recognition-list">{coverage.lanes.map(lane => <li key={lane.id}>
            <strong>{lane.id}</strong> · {count.format(lane.observations)} observed rows in {lane.pages} pages · {lane.undatedObservations} undated · <UtcTime value={lane.firstReportedEventAt} fallback="Undated" /> to <UtcTime value={lane.lastReportedEventAt} fallback="Undated" />
          </li>)}</ul>
          <p>Coverage manifest SHA-256 <code style={{ overflowWrap: "anywhere" }}>{coverage.commitment}</code></p>
          {coverage.reviewData && <p>Review-data revision <code style={{ overflowWrap: "anywhere" }}>{coverage.reviewData.revision}</code></p>}
        </details>
      </>}
    {(coverage === "unavailable" || hasRetried) &&
      <button type="button" className="btn" aria-disabled={coverage === null} onClick={retry}>Reload archive coverage</button>}
  </section>;
}
