"use client";

import Link from "@/components/Link";
import { CoverageCutoffs, UtcTime, useReviewCoverage } from "@/components/ReviewCoverageManifest";

export default function ReviewSnapshot() {
  const { coverage, retry, hasRetried } = useReviewCoverage();
  const archive = coverage === "unavailable" ? null : coverage;
  const label = coverage === null ? "Checking archive coverage" : coverage === "unavailable" ? "Archive coverage unavailable" :
    coverage.archivedObservationsStale ? "Stale and incomplete archive" : "Partial archive";

  return <details className="recognition-source" data-review-snapshot>
    <summary>Genuine review data · {label}</summary>
    {coverage === null ? <p role="status">Checking retained archive coverage…</p> : <>
      {archive && <p>The retained archive covers selected source records. Current genuine-data coverage remains unestablished.</p>}
      <dl className="recognition-facts">
        {archive && <>
          <dt>Retained observations</dt><dd>{archive.observations.toLocaleString("en-GB")} across {archive.lanes.length} partial source lanes</dd>
          <dt>Latest reported archive event</dt><dd><UtcTime value={archive.archiveLatestReportedEvent} /></dd>
        </>}
        <CoverageCutoffs coverage={archive} />
        {archive?.reviewData && <><dt>Proposed policies</dt>
          <dd><code>{archive.reviewData.policy.candidate}</code> and <code>{archive.reviewData.policy.challenger}</code></dd></>}
      </dl>
      <p>Genuine valuation and the proposed leaderboard remain held. Solution Points keep their official source.</p>
    </>}
    {(coverage === "unavailable" || hasRetried) &&
      <button type="button" className="btn" aria-disabled={coverage === null} onClick={retry}>Reload archive coverage</button>}
    <p><Link href="/points/review">Review coverage and source limits</Link></p>
  </details>;
}
