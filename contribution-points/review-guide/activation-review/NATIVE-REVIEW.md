# Native website review

## Local bootstrap

Use trusted offline Node modules matching the pinned upstream lock, absolute Node 22.18.0, installed Playwright WebKit 27.2, an unprivileged macOS user, verified PostgreSQL 16.16 and the expected upstream commit `06d0a51e5888c97e1ca6e5ffca8090ed76a07d62` and tree `e9565946d2f8641a3c2a1625ee934b6c07a5aa5f`. The frontend starts the ordinary catalogue, Worker and read-only services in an owned loopback sandbox. Allow several GiB of temporary disk and run only one owned stage at a time.

```bash
UPSTREAM_TREE=/path/to/local-git-object-store
OFFLINE_MODULES=/path/to/vetted/node_modules
NODE_EXE=/path/to/node
PG16_BIN=/path/to/postgresql/bin
PORT=19462
COHORT=-

LTS_ENABLE_CONTRIBUTION_POINTS=1 bash native-site/stage-macos.sh "$UPSTREAM_TREE" "$OFFLINE_MODULES" "$NODE_EXE" "$PORT" \
  "$COHORT" "$PG16_BIN" --exercise-activation
```

From a Git checkout the rehearsal binds its exact checked out commit. For a sealed source export use the externally committed release identity and set `LTS_ACTIVATION_SOURCE_COMMIT` to its exact 40-character commit after verifying the file manifest. `-` starts without genuine history. Only with separate permission set `COHORT` to the exact detached archived input with SHA-256 `44d5c953f32c5654eb521c5b198380b390e3f7ab358c6672d8f960f446ffabd7`. That input contains the eight-PR regression sample only. Run the browser with network restricted to the review origin and keep the shipped sandbox intact. The validated runtime and guarded setup are described in [native source instructions](../../START-HERE.md).

## Walkthrough

1. On the homepage follow the Points Guide or browse problems. Open `/p/Erdos165.erdos_165`, its unpriced prerequisite and the `fixture-author` portfolio. Inspect the ordinary submission and protected separate Solution Points views. Open `/contributions/fictional-exact-support` for a disposable `7/3` receipt with exact `5/3` and `2/3` shares. The journal and the historical data are clearly separated.
2. Use the Points Guide and the current Policy simulator to compare an independently useful result, a repeat result and a held receipt interval. The engine computes the proposal and challenger. The 52 categories remain accessible. Official rates are held.
3. Open `Review coverage` from the expandable Contribution Points review data disclosure. Match the retained view cutoff, collection cutoff, known counts and genuine holds across ordinary home, problem, profile, receipt, contributor ranking and policy views. The genuine scoring and accounting cut and last complete refresh are unavailable. The legacy ranking retains its own basis. The genuine cohort shows stale and incomplete. Strict history omits later data that cannot qualify at the selected cut.
4. On `/points/review`, the fictional activation panel uses the disposable catch-up reader. The initial candidate shows twelve recognized and one held item. Select Contributor and enter `fixture:fixture-author`, or select Problem and enter `fixture:problem-erdos17.erdos_17`. Links, queries and the next page retain the active generation. The scoped problem has thirteen records across both pages. There is no economic award or genuine participant value.
5. In your own stage, the `recognition-transition` directory accepts empty `advance.request` then `rollback.request` exactly once. Wait for the matching `.done` file before navigating back to the aggregate. The later epoch turns a held item into a corrected item and retains its exact original history. A query pinned to the prior generation holds even after rolling back to that earlier epoch. It must reopen at the new generation. A journal change holds the previous rehearsal projection until a new approved cut. The original fictional receipt exercise may then use `correct.request`, `publish.request` and `withdraw.request` in order with their matching acknowledgments.

The desktop and mobile harnesses use the installed WebKit only. Run them with the launcher's displayed `NATIVE_STAGE` and the staged application. The coverage harness requires the authorized detached cohort. The activation harness uses only fictional data and can run without the cohort.

```bash
env -i HOME="$NATIVE_STAGE/home" TMPDIR="$NATIVE_STAGE/tmp" PATH='/usr/local/bin:/usr/bin:/bin' \
  PLAYWRIGHT_BROWSERS_PATH="$OFFLINE_WEBKIT_CACHE" \
  /usr/bin/sandbox-exec -f "$NATIVE_STAGE/sandbox.sb" "$NODE_EXE" \
  "$PWD/native-site/qualify-review-snapshot.mjs" "$NATIVE_STAGE/app" \
  "http://127.0.0.1:$PORT" "$NATIVE_STAGE/coverage-evidence"
```

Substitute `native-site/qualify-activation-preview.mjs` and the output directory `activation-evidence` for the activation device drill. Run it before manually signaling advance or rollback. Retain the output from your owned stage, stop the launcher with Ctrl+C, confirm the loopback listener closed and remove the owned scratch directory. Chromium remains on an intact-sandbox HOLD. There is no current or remote genuine-data preview until original sources and applicable access have been independently established.
