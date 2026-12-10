# Read-only historical timeline

`read.mjs` projects the retained public GitHub observations for PRs #1 through #8. It uses the preserved historical replay engine and its unchanged semantic dependency. The selected interval starts with the #5 final merge on 2026-11-26 at 20:50:47 UTC and ends before 2026-12-01 at 20:50:47 UTC. The source population and preceding mathematical frontier are incomplete. Original receipts, exact verification authority, proposed valuation and official awards remain unestablished for this cohort.

## Local read

Supply a server-configured, owner-readable detached copy of `sources/events.json` from the exact authorized `LTS-Historical-Replay-v1-Private(1).zip`. The detached file is 53,373 bytes with SHA-256 `44d5c953f32c5654eb521c5b198380b390e3f7ab358c6672d8f960f446ffabd7`. Keep that file and the rest of the private archive outside the checkout and publication package. The reader accepts this exact source and exposes a display payload. Keep file selection in server configuration.

```js
import { loadRetainedCohort, readHistoricalTimeline } from './historical-replay/read.mjs';

const cohort = loadRetainedCohort(process.env.LTS_HISTORICAL_COHORT);
const view = readHistoricalTimeline(cohort, {
  asOf: '2026-11-30T12:00:00Z',
  mode: 'retrospective',
});
```

The `as-known` view shows evidence that was available and observed by the cut. For this retained collection its historical cuts hold, with no known rows to show. The `retrospective` view also considers later-collected observations available by the observation cutoff. An uncertain occurrence appears among the held records. Event time, original receipt time, verification time, availability and collection time have distinct fields. Timeline groups express known ordering while preserving tied and overlapping intervals. Display counts describe the selected observations and never stand in for mathematical progress, eligibility or money. The route-neutral result exposes only the selected documentary observations and public source links.

An application that already holds the trusted detached bytes may use `loadRetainedCohortBytes(bytes)`. `serveHistoricalRead(request, cohort)` exposes the same view as a GET-only, private no-store response. Mount it behind the application’s local or authorized private boundary.

## Approved observation pages

Use the retained `replay.mjs stage` CLI to create an initial local checkpoint for the separately approved scope. `ingest.mjs` opens an exact plan against its independently approved SHA-256. The plan explicitly declares its public source lane, finite observation range, starting checkpoint, and ordered page or missing-range records. Page records bind their lane, cursor, range, exact bytes and predecessor and successor checkpoint digests. Source observation times determine the acquisition page. A late observation can establish a retrospective record without entering the earlier as-known view.

`commitHistoricalPage(intake, checkpointPath, cursor, bytes)` checks the current on-disk checkpoint under the inherited exclusive lock and replaces it atomically after syncing. It supports exact retry and refuses stale predecessors, forged pages, undeclared gaps and oversized successors. `historicalIntakeCoverage(intake, checkpoint)` reports each declared range as received, pending, unavailable, withheld or unverified. Receipt of every planned page still carries no independent completeness or filing authority. The fixed eight-PR reader continues to serve only its pinned cohort. Page ingestion is a private offline mechanism. Wider standalone operation requires an independently approved new plan and serving release.

## Recover after a writer interruption

1. Keep the affected writer and any scheduler fenced on the original host. Use `node historical-replay/recover.mjs inspect <old-checkpoint>` to record the exact committed checkpoint, lock and pending-file digests. The old checkpoint and pending files stay in place.
2. Record an independent review of the writer fence and bind that evidence into an approval with `profile` set to `lts.historical-recovery/1`. Set `snapshot` to the inspected JSON, `destination` to an absolute path for a new directory, and `quiescence` to an object containing `state: "verified-fenced"`, the named `reviewer`, and `evidenceSha256`. Use the approval SHA-256 verified through the independent review channel.
3. Run `node historical-replay/recover.mjs recover <approval.json> <approved-sha256>` on the original host. It checks the approved identities and the recorded writer's inactivity before writing `checkpoint.json` in the new directory. Restart the authorized local intake using that returned path and the approved source plan. The previous generation remains fenced. The recovered checkpoint starts at the last committed page. Retry any pending page through the normal approved intake; pending file bytes confer no commit authority.

A live or unverifiable lock owner, changed bytes, or preexisting destination holds recovery. Locks produced before owner recording, including empty or partial records, require separately verified source retirement before an operator can establish a fresh checkpoint under a separately approved source plan. This local command does not remove those locks or manage writers, schedulers or cross-host recovery.

From the checkout run `LTS_HISTORICAL_COHORT=<detached-path> node --test historical-replay/read.test.mjs historical-replay/ingest.test.mjs historical-replay/recover.test.mjs`. The detached read test requires the exact retained source. The ingestion and recovery tests use generated observations and disposable checkpoints.
