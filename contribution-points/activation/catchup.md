# Incremental catch-up and activation rehearsal

Run from the successor checkout with Python 3.13 or newer and the repository's exact PostgreSQL 16.16 prerequisite.

```bash
PYTHONDONTWRITEBYTECODE=1 python3 activation/qualify-catchup.py --pg-bin /absolute/path/to/pg16/bin
```

[Rehearsal criteria](qualify-catchup-prespec.md) fix the source populations, failure outcomes and timing boundaries. The runner creates a new owned PostgreSQL database for each workload. The installer checks the disposable database, role and loopback peer, and the runner supplies its own connection credentials. The fixture accepts generated `fixture:` identities and installs `activation_catchup` through the portable lab. It has no application configuration, credentials, economic writer calls or network source connector. The accepted source at `7ffabf008270066ddd035a60847f1de146405636`, including native migration 054 and the existing intake, stays frozen.

## Durable source contract

1. Setup binds the exact required source roster and coverage anchor for each source. Its context also binds the accepted source commit, candidate source, historical scope, proposed policy, original-submission priority mechanism, protected legacy inventory and operational owner approvals. In fixture runs, only the accepted commit is a real project commitment. The candidate commit and all detached input commitments are fictional.
2. Intake assigns each authorized source a gapless sequence of its sealed member observations. The same producer event and position can be retried with the identical body. A different body at that position, reused producer event identity, reused batch member or conflicting contribution revision aborts the transaction. Out-of-order positions are staged durably. A correction or withdrawal appends a revision with its predecessor identity and evidence. Approval binds the exact amendment event and its approval artifact.
3. The checkpoint verifier uses an independent exact census. It binds the prior prefix, end position and every ordered member commitment, then requires an unbroken range and whole batches before atomically saving the checkpoint. A committed retry confirms the original segment without moving the head. Batch members are grouped within one source, with one shared batch name, common member count, and complete ordinals from 1 through that count. Numbered source observations, present member identities and batch completeness drive progress.
4. The projection worker establishes one repeatable-read snapshot and prepares the manifest from its latest verified cuts. A roster omission, known intake above the cut, missing revision or predecessor, unapproved amendment, or uncertain item missing from the externally supplied outstanding inventory all refuse preparation. The intake transactions remain independent of preparation. Events committed after the snapshot remain in the durable intake for the next checkpoint or projection.
5. The final projection refreshes one current immutable disposition per contribution. The manifest binds both source heads and coverage anchors, the cut's exact pending and held inventory, the approved amendment event set, immutable context and legacy commitments, the externally supplied journal digest, a projection digest and freshness deadline. An authorized publisher reviews the detached manifest identity and advances the generation and active epoch together in one compare-and-swap transaction.
6. Readers share one epoch per request and pass their observed generation when crossing routes or continuing a page. A changed generation requires reacquisition of the entire view. An expired epoch is withheld. An authorized rollback makes a previous visible, fresh epoch current again at a new generation, or reinstates the legacy route. Committed input, verified checkpoints and the original immutable manifests survive rollback. The durable visibility history includes each publication or rollback and the authorizing commitment. A lost switch acknowledgment can be resolved by exact retry and an observed current generation.

The event tuple fields in wire order are position, source event ID, source batch ID, batch ordinal, batch size, contribution ID, revision, predecessor event digest, disposition, person, problem, evidence digest, original priority digest, and amendment approval digest. Predecessor, person, original-priority digest and amendment approval digest can be null where the SQL contract allows. Recognized or corrected items require an identified person and original-priority commitment. Moving a recognized attribution or changing an already recorded priority requires an approved correction. Claimed contribution identity and evidence still require independent adjudication.

The versioned SHA-256 definitions use UTF-8 bytes of PostgreSQL 16 JSONB output in the owned lab. Event identity commits the array `["catchup-event/1", source, tuple]`. A prefix commits `["catchup-source-segment/1", source, priorPosition, priorDigest, endPosition, [[position, eventDigest], ...]]` in sequence order. A projection commits `["catchup-projection/1", [[contributionId, currentEventDigest], ...]]` sorted by contribution ID. The manifest commits the complete JSONB document. The runner implements an outside-database serializer for these fixture inputs and independently compares the exact manifests.

## Interfaces and roles

| Isolated lab role | SQL functions |
| --- | --- |
| `l3_setup` | `configure(roster, context)` |
| `l3_writer` | `ingest(source, tuples)` |
| `l3_qualification` | `verify_segment(source, priorPosition, priorDigest, endPosition, expectedDigest)` |
| `l3_projection` | `prepare(epoch, cuts, outstanding, journal, expiry)`, `prepared(epoch)` |
| `l3_authority` | `approve_amendment(eventDigest, approvalDigest)`, `prepared(epoch)`, `approve_publication(epoch, manifestDigest, approvalDigest)`, `switch_epoch(expectedGeneration, target, approvalDigest, rollback)` |
| `l3_reader` | `read_epoch(generation, scope, scopeKey, afterItem, maxItems)` |

Every function is in schema `activation_catchup`. For `read_epoch`, `aggregate` omits both keys. A `profile` key is an exact person and a `problem` key an exact problem. Pagination requires the previous response generation and the last item key. The page size is bounded from 1 to 200. A current response supplies generation, epoch, manifest identity and disposition counts or item rows. The other statuses are `legacy`, `changed` and `stale`. The rehearsal is nonposting and every current response marks `posting: false`.

`seed_native_review(lab)` in [qualify-catchup.py](qualify-catchup.py) seeds two detached fictional epochs inside a supplied owned lab. The initial visible epoch contains twelve recognized and one held item. The separately approved successor contains one corrected and twelve recognized items. In the native drill both manifests bind the actual accepted fictional journal and legacy projection read from the same owned database, and an ensuing journal mutation withholds that due-for-requalification rehearsal view. Local drill controls switch to the successor and roll back at a new generation. It is suitable for the authenticated loopback sidecar, with activation state remaining distinct from established historical review material and monetary displays.

## Release sequence and operational gates

| Phase | Evidence required before progressing |
| --- | --- |
| Source merge | Review exact accepted predecessor, successor archive and installation, then obtain the appropriate source-owner authorization. Merge decisions carry no visibility or economic authority. |
| Database migration | A separately reviewed, organization-owned schema migration and native route plan. Preserve migration 054 and 0jz ownership. Run transactional failure and rollback checks with the actual migration surface. |
| Shadow work | Independently verified signed exports and exact source roster, coverage anchors and cut definitions. Separately validate checked artifact and member identity, authorized priority, scoring and historical reservations. Maintain visible pending and held scope. |
| Historical reconciliation | Obtain the approved general correction and reason-code policy, auditable original admission evidence, exact mathematical and ownership matching, and an independently reconciled immutable journal and full earned and owed legacy census. Preserve the separate #193181 HOLD. |
| Final catch-up | Verify both intake and checking populations at the same declared barrier. Supply all outstanding submissions and any holds. Recompute the manifest and verify the deadline, population, old awards and immutable journal/projection consistency. Repeat the barrier if freshness or integrity fails. |
| Recognition publication | Obtain exact manifest authorization and exercise coherent native profile, problem, aggregate and cache reads through the actual supported deployment path. Protect pending visibility and cursor bindings under the real audience policy. |
| Economic activation | Independently authorize rates, entitlement, cross-writer exclusivity, accounting, settlement or issuance where relevant. Require exact cross-epoch legal obligations and a separate economic approval and cut. This fixture has no economic switch. |
| Continuous processing | A real intake/checking owner operates successor checkpoints and reconciliation, and records recovery, withdrawal, pause and failure decisions. Expired or suspect new views stay withheld, with an authorized return to the last independently approved available epoch or the legacy route. |

The full projection currently scans the sealed intake prefix, while source verification processes only new sealed members. The 256-, 1,024- and 4,096-event workload measures this boundary and exercises an immediate PostgreSQL stop after durable writes. A production source may lack an independent gapless sequence and complete detached manifest. Establish the exact census and deterministic batch and member identity before adapting it. This rehearsal establishes transactional coverage and fixture recognition visibility. Genuine priority decisions, real exact accounting, full source populations, operational privileges, legacy API coherence, distributed caches, whole-site browser coverage and production capacity each require their own evidence.
