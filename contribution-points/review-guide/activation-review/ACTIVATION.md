# Nonproduction activation rehearsal and production gates

## Run the local controls

Use the source manifest checked against the exact local review commit. Use PostgreSQL 16.16 from a verified absolute binary directory with its matching share and library assets, Node 22.18.0 or a qualified equivalent, and Python 3.13 or newer for standalone accounting. The native sandbox uses its own interpreter for its fixed commands.

```bash
shasum -a 256 --strict -c SHA256SUMS  # Linux with GNU coreutils: sha256sum --strict -c SHA256SUMS
bash run-clean.sh score-components
bash run-clean.sh mixed-ledger "$PG16_BIN"
node --test activation/priority.test.mjs
```

The priority and catch-up exercises instrument disposable clusters. See the [priority contract](../../activation/priority.md) and [catch-up contract](../../activation/catchup.md) for exact arguments, known negative controls and runner scope. The native review adds a generation-pinned reads exercise to the existing fixture routes. [Native walkthrough](NATIVE-REVIEW.md)

## Proposed activation order

| Barrier | Required evidence and owner action | Abort and recovery |
| --- | --- | --- |
| 1. Review exact source | Release maintainer approves source, tested dependency locks, audience, destination and workflows. A source merge has separate authority and carries no economic activation flag. | Keep current service. Fix an identified defect in a versioned successor and repeat affected qualification. |
| 2. Open isolated shadow | Intake/checker/identity owners provide exact authentic receipts, revisions, checked member/attempt and evidence availability, a population roster and complete anchored ranges. Capture initial per-source watermarks. Accounting owner and reviewer pin official earned and owed obligations, corrections and reservations. Keep existing intake available. | On missing range or authority keep held rows explicit, retain receipt evidence, and withhold the barrier. Restore migration snapshots in the disposable rehearsal. Owner migration 054 remains separate. |
| 3. Reconcile backfill and incremental intake | Preserve raw exact event IDs and positions, compare incumbent/residual effect and protected lineage, authorize each correction against its policy and exact predecessor. Join verified full prefixes to incremental positions without duplicates, including late arrivals, rechecks, withdrawals and batch members. Bind the latest reconciled cuts to an immutable candidate. | Retry by identity. If the predecessor or exact bytes changed, hold for a new decision. Do not fetch from the checker or merger critical path. |
| 4. Seal final manifest and fence reads | An independent reviewer binds source, approved policy, authorized priority, evidence and checker cut, protected legacy and approved correction batches, all pending or held dispositions, nonposting journal and projection commitments. Fresh barrier positions define inclusion. Preserve arrivals after the cut for the next successor. Independently validate representative performance and freshness. | An unresolved record can be pending. A silent omission, gap, stale or incompatible cut holds the switch. No publish flag until replay and repeated cut agree. |
| 5. Switch visibility only through authority | Publisher and release/on-call owners approve the exact manifest and expected active generation. Require the reconciled projection ready before serving any new scoring view. Bind profile, problem, aggregate, cursor, caches and publication epoch to the approved read product. Strictly separate previously earned official amounts and held review values. | Use an expected-generation rollback to the prior approved reconciled state, or hold the changed projection. Preserve post-cut receipts, append-only journals and protected obligations. Reconcile origin, edge and client state before reopening. |
| 6. Authorize economic activation separately | Operator, policy, entitlement and accounting owners sign versions, authorized rate and entitlement rules, exact journal and legacy reconciliation, scope and effective instant. Approve economic writing, settlement, issuance and broader publication separately. #193181 remains independently held. | A failed reconciliation leaves existing operations active and new economic functions disabled. Any genuine correction after cut requires authorized compensation and forward recovery. |
| 7. Maintain the cut and support contributors | Continue exact incremental intake. Bound monitored drift, read cost, queue impact, freshness and held populations. Independent reconciliation accompanies scope expansion. Direct contributor questions through a staffed authorized channel. | Pause only the affected scope, reconcile pending inventory, restore an approved projection if safe, and document the reason and actual effective cut. |

## Proposed contributor communication and support

Before any activation announce the evidence window, policy version, affected areas and visibility status through an approved team-owned channel. Explain how original submission receipts, formalizations, partial work, collaboration and legitimate reuse are recognized. Retain the distinction between Solution Points, proposed units, pending or unpriced work and authorized earned contributions. Ensure every submitted item in scope has a receipt or a clearly explained pending disposition.

Name the owner for a contributor to request an attribution or coverage review. Ask for the exact receipt or authorized PR/member, affected benefit or displayed row, and a description of the mismatch. Accept sensitive evidence only through the approved private route. Set acknowledgment and decision expectations when staff and authority have agreed them. Explain which correction changed, its previous and effective cuts, applicable policy, remaining scope and review contact. Retain artifacts privately under existing access and retention rules. A report of an issue confers no authority to alter another contributor’s credit. Avoid publishing speculative misconduct or unsupported participant values. No messages are sent by this rehearsal.
