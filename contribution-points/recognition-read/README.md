# Disposable recognition and economic reads

The ordinary native preview starts this service when recognition is enabled. It owns a new PostgreSQL 16.16 cluster and binds the HTTP listener to a fresh loopback port. The mode 0600 endpoint file identifies the listener and its per-run capability. The launcher can start it directly:

```sh
python3 -B recognition-read/run.py --pg-bin /path/to/pg16/bin --endpoint-file /private/owned/run/recognition-endpoint.json
```

The service accepts GET requests with `x-lts-local-recognition` set from that file. The native Worker points its internal service binding at the ephemeral endpoint. Only the PostgreSQL role `recognition_reader` is used by requests. It has no table access, schema creation, temporary storage, scorer, booking, approval, or publication routines. The server takes neither a DSN nor an input plan. When it stops, it closes the endpoint and destroys the cluster it created.

## Publication

`GET /v1/public-view?audience=public&scope=contributor|problem|receipt&key=<key>&limit=12[&cursor=<cursor>]` serves the native contract. Recognized unpriced work has null valuation and no fictional accrual. An independently approved current journal publication can also contain `fictionalAccrual`, which is labeled fictional and keeps exact amounts and explicitly scoped shares. The normal posted award and allocation fields remain unposted. Attributed roles and changes to those roles have their own reviewed record. A former beneficiary receives their own previous amount, current amount and signed delta when explicitly included in current publication authority. Unknown contributor/problem coverage is incomplete. An absent read never encodes zero contribution.

`GET /v1/economic-view?audience=public&key=<receipt>` serves only a current authorized fictional accrual, with official points null and posting false. There is one public receipt identity for an economic effect. Both entry points check the declared journal generation against the current source, exact visibility and independent publication authority. A separate authority actor approves a reviewed recognition record. It cannot grant an economic movement. The recognition service does no accounting writes.

A linked economic read adds a committed current coordination transition and a release. Every registered domain owner consents to the exact release ID, transition and expiry. A separate authority then issues the release and approves each public receipt. This path requires the link's `separate-effects` disposition. Related amounts stay in their own reference frames with no group total. A new coordination tip, unsettled source, expiry or revocation invalidates the previously issued group read. A domain owner can revoke public visibility for the release without changing the linked journal. The pre-existing ordinary ledger interface continues to hold linked records.

Each response is read in one PostgreSQL statement snapshot, the linearization point for a source change or withdrawal. A request that acquired its snapshot before the withdrawal can complete with its prior authorized contents. Fresh reads see the change. The opaque cursor binds the scope, key, page size, source/authority fingerprint, cutoff, expiry and anchor to that process. Later pages keep the original cutoff and never extend expiry. Replies are no-store, valid for at most 30 seconds, and withdrawn or stale replies contain no prior records. A cursor forgery or an invalidated live result has no rows. The native client independently revalidates on refresh, foreground return and restored navigation.

## Qualification

```sh
python3 -B recognition-read/qualify.py --pg-bin /path/to/pg16/bin
python3 -B recognition-read/qualify_linked.py --pg-bin /path/to/pg16/bin
```

These use typed fictional control values, independent runtime role grants, the real exact fractional journal and the real read contract. The first runner covers loopback HTTP. The second runs the same reader against actual separately consented transactions in its own PostgreSQL cluster. The fresh authenticated scorer must run in its supported Linux isolation before its results can qualify the scoring-to-journal path. Native migration 054, genuine checker and ownership inputs, real authority, legacy balances, distributed serving, official rates and issuance require their separate gates.

## Guarded scoring-to-journal handoff

On the isolated Linux scorer, retain the successful raw stdout from `bash run-clean.sh category-case B03` (or from the supported `operator-score` entry). A separate reviewer verifies the run and its installed trust, preserves the exact output, and creates a detached fictional allocation plan. Pin the plan's exact SHA-256 through that separate review channel. A portfolio file by itself cannot authenticate which process emitted it. The adapter verifies its byte identity and the canonical quote chain against the independently pinned plan.

The JSON plan has the following shape. Repeat the entries in `quotes` in scorer output order. Each entry supplies the reviewed financial operation, explicit support status, and complete current fictional allocation for that revision.

```json
{
  "profile": "lts.reviewed-fictional-scorer-handoff/1",
  "source_entry": "category-case",
  "capsule_sha256": "<SHA-256 of exact RC-CAPSULE.json>",
  "portfolio_sha256": "<SHA-256 of exact scorer stdout>",
  "source_head": "<source_head in scorer output>",
  "quotes": [
    {
      "quote_id": "<canonical scorer quote ID>",
      "operation": "establish",
      "support_status": "accrued",
      "allocations": {
        "fixture-example-author": "<exact reduced quote successor amount>"
      }
    }
  ]
}
```

```sh
python3 -B recognition-read/fresh_scorer_handoff.py \
  --portfolio /private/run/scorer-output.json \
  --allocation-plan /private/review/approved-plan.json \
  --plan-sha256 "$REVIEWED_PLAN_SHA256" \
  --pg-bin /path/to/pg16/bin
```

Use `--verify-only` in place of `--pg-bin` to validate the two artifacts and print the exact command commitments before opening a database. The admitted case is one complete, supported, nonposting fictional portfolio for one effect, with up to 16 reviewed revisions. Historical, incomplete or unpriced inputs hold before booking. A mismatched portfolio or review pin also holds. A restoration can only move accrued value with its own explicitly reviewed economic command. The run makes a new disposable PostgreSQL cluster and routes each command through the exact existing qualification, authority and writer roles. It then verifies the separately approved private economic projection through the reader role and discards the cluster. A public recognition record still requires separately approved identity, attribution and publication.

### Serve the reviewed scored effect to the ordinary website

The publisher can consume those same scorer and allocation files. It also requires a separately pinned recognition plan. Supply all five options together:

```sh
python3 -B recognition-read/run.py --pg-bin /path/to/pg16/bin \
  --endpoint-file /private/owned/run/recognition-endpoint.json \
  --portfolio /private/run/scorer-output.json \
  --allocation-plan /private/review/approved-plan.json \
  --plan-sha256 "$REVIEWED_PLAN_SHA256" \
  --recognition-plan /private/review/approved-recognition.json \
  --recognition-sha256 "$REVIEWED_RECOGNITION_SHA256"
```

The recognition plan has profile `lts.reviewed-fictional-recognition-handoff/1` and exactly three further fields. `allocation_plan_sha256` and `portfolio_sha256` identify the reviewed allocation and scorer stdout. `record` contains the separately reviewed fictional recognition metadata and omits the journal key. Its fields are `kind` (`fictional-recognition-review/v1`), a `fictional-` receipt `id`, problem `target`, `title`, millisecond UTC `occurrence`, `mathematicalSupport`, `recognition` (`recognized`), `additionalBenefit`, `evidence`, `attribution`, `support`, and `reason`. Attribution uses qualified fictional handles and labels. The evidence and support items use the same fields as the public read contract.

Reviewed mode enrolls the fictional participant handles, applies the approved exact commands and independently authorizes the economic projection in the same PostgreSQL cluster that backs the publisher. It binds the recognition record to that cluster's exact current effect, head and visibility revision. The guarded ordinary and economic GETs read that same effect once setup succeeds. The listener remains unavailable if any approval or projection fails. The typed demonstration is available by omitting all five options. It is absent from reviewed mode. Public changes to roles or allocation history require separately approved revisions.
