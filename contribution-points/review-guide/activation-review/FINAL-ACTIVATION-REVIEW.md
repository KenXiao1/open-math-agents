# Final activation and native review

[Start here](../../START-HERE.md) · [Scoring policy](SCORING-POLICY.md) · [Category cases](CATEGORY-GUIDE.md) · [Activation controls](ACTIVATION.md)

The review exercise uses fictional submissions, signed receipt and checker evidence, a disposable PostgreSQL 16.16 ledger and the ordinary native website. The final cut must include the separately approved entitlement replacement and all covered intake. A release approval and independent qualification are bound to an exact Git commit and tree in the accompanying release record. Confirm those exact values, the complete file inventory and the executable modes before using the commands below.

## Set up the review prerequisites

Use a clean checkout in a user-owned macOS environment with `/usr/bin/sandbox-exec`, Bash, Git, Python 3 and a matching full PostgreSQL 16.16 distribution. `PG16_BIN` points to its absolute `bin` directory. The supplied launchers create and own their scratch databases, use only loopback, and run server and browser processes under the intact sandbox. Use the documented compatible Node runtime and the native dependency versions pinned below. The separate authenticated production-style scorer guard requires the x86-64 Linux prerequisites in the [scoring commands](../../START-HERE.md#exact-prerequisites).

The upstream application comes from the public Git repository. The native launcher checks commit `06d0a51e5888c97e1ca6e5ffca8090ed76a07d62`, tree `e9565946d2f8641a3c2a1625ee934b6c07a5aa5f`, its lockfile and direct dependency versions. Prepare modules and matching Playwright WebKit in scratch space from the public lock and browser registry before starting any sandboxed processes. Set `NODE_EXE` to your absolute Node executable, `NPM_EXE` to the corresponding npm executable, and `PG16_BIN` to your verified distribution. The following commands start in the approved checkout and require normal access to the public upstream and pinned registries.

```bash
shasum -a 256 -c SHA256SUMS
LTS_REVIEW_DEPS=$(mktemp -d "${TMPDIR:-/tmp}/lts-review-deps.XXXXXXXX")
UPSTREAM_TREE="$LTS_REVIEW_DEPS/upstream"
LTS_UPSTREAM_COMMIT=06d0a51e5888c97e1ca6e5ffca8090ed76a07d62
git init "$UPSTREAM_TREE"
git -C "$UPSTREAM_TREE" fetch --depth=1 --no-tags https://github.com/lefttosolve2/open-math-agents.git "$LTS_UPSTREAM_COMMIT"
test "$(git -C "$UPSTREAM_TREE" rev-parse "$LTS_UPSTREAM_COMMIT^{tree}")" = e9565946d2f8641a3c2a1625ee934b6c07a5aa5f
mkdir "$LTS_REVIEW_DEPS/locked"
for filename in package.json package-lock.json; do
  git -C "$UPSTREAM_TREE" show "$LTS_UPSTREAM_COMMIT:$filename" > "$LTS_REVIEW_DEPS/locked/$filename"
done
OFFLINE_MODULES="$LTS_REVIEW_DEPS/locked/node_modules"
OFFLINE_WEBKIT_CACHE="$LTS_REVIEW_DEPS/webkit"
(
  cd "$LTS_REVIEW_DEPS/locked"
  echo '6d54b248b4dcdae52984a37c012010567821c97a03299144beb25d4f6c944305  package-lock.json' | shasum -a 256 -c -
  PATH="$(dirname "$NODE_EXE"):$PATH" "$NPM_EXE" ci --ignore-scripts --include=dev --no-audit --no-fund --registry https://registry.npmjs.org
  PLAYWRIGHT_BROWSERS_PATH="$OFFLINE_WEBKIT_CACHE" "$NODE_EXE" node_modules/playwright/cli.js install webkit
)
```

Run the blocks in a shell that stops on errors. The acquired versions include Playwright 1.65.1 with WebKit 27.2 (build 2388), Next 16.4.6, React and React DOM 19.3.1, TypeScript 5.8.3, Vite 8.3.8 and Vinext 1.4.5. The source-only path uses fresh fictional authorities created in the owned scratch directory. The historical cohort and genuine coverage manifest are optional inputs with separate provenance and access.

## Run the final end-to-end exercise

Run this from the checkout root. Leave the launcher running during the browser exercise and use a free loopback port.

```bash
PORT=19462
LTS_ENABLE_CONTRIBUTION_POINTS=1 bash native-site/stage-macos.sh "$UPSTREAM_TREE" "$OFFLINE_MODULES" "$NODE_EXE" "$PORT" - "$PG16_BIN" --exercise-integrated-launch
```

Use the displayed `Private staging directory` as `NATIVE_STAGE` in a second shell. Set its `NODE_EXE`, `OFFLINE_WEBKIT_CACHE` and `PORT` to the same values. Keep the current working directory at the approved checkout. The harness writes the evidence in the owned stage.

```bash
env -i HOME="$NATIVE_STAGE/home" TMPDIR="$NATIVE_STAGE/tmp" PATH='/usr/local/bin:/usr/bin:/bin' \
  PLAYWRIGHT_BROWSERS_PATH="$OFFLINE_WEBKIT_CACHE" \
  /usr/bin/sandbox-exec -f "$NATIVE_STAGE/sandbox.sb" "$NODE_EXE" \
  "$PWD/native-site/qualify-integrated-launch.mjs" "$NATIVE_STAGE/app" \
  "http://127.0.0.1:$PORT" "$NATIVE_STAGE/launch-evidence"
```

- Open `/contributions/fictional-priority-ownership`, `/a/fixture-priority-alpha`, `/a/fixture-priority-beta` and `/p/Erdos165.erdos_165`. Compare original receipt and late retry context, recorded original beneficiary, held interval, approved earlier-recipient correction and separately reserved useful work. Exact ownership correction transfers `7/3` from Beta to Alpha while conserving the collective amount. Beta retains the independent `5/7` residual.
- Open `/contributions/fictional-priority-replacement`. The later entitlement correction reverses `7/3`, establishes `13/5` under the successor authority and preserves Beta's `5/7`. The resulting increase is `4/15`. Review the original and updated statements and their reason and evidence labels. The fictional journals display separately from existing official credit.
- Use `/points/review` to compare generations, scoped contributor and problem pages, and reconciliation. The shared ordinary read scope invalidates the earlier ownership generation during replacement. The `replacement-activated` phase serves the freshly approved generation 5. The `replacement-caught-up` phase advances to generation 6 with the submission and check received after the preceding switch. Compare the native receipt, profile, problem and aggregate views. The harness checks all four receipt and residual entries, 18 problem items across two pages, sixteen requests across the visibility change, rejection of prior-generation cursors and withholding of stale reconciliation. The final independent release record reconciles every covered event, exact journal, source range, retry and protected obligation.
- Record WebKit results and loopback scope. Chromium and distributed production serving require separate qualification. Stop the launcher with Ctrl+C, confirm the owned listener closed, then keep the evidence you need and remove your scratch files.

For a longer maintainer walkthrough, launch with `LTS_RETAIN_FINAL_ACTIVATION=1` and run the same harness. After its final acknowledgement the reviewed fictional cut stays available for readback during the owned loopback stage. This changes neither the publication scope nor the genuine-data cutoff.

## Genuine coverage and required owner decisions

Optional `LTS_HISTORICAL_COVERAGE_FILE` and `LTS_HISTORICAL_COVERAGE_SHA256` attach an independently verified read-only coverage summary. The preview shows the verified basis, actual cohort and coverage dates and data limitations. Use the separately versioned review-data input approval and coverage record for a genuine refresh. A new archive page, package build or fictional ledger advancement supplies no authoritative genuine cutoff. Preserve pending, unpriced and held entries. The unresolved upstream historical #6 comparison still requires the exact original checked member and contemporaneous reported 971 artifact and metric.

When authorized, regenerate the independently versioned partial review data with `python3 -B review-data/refresh.py`. Use the separate historical review record for the exact six authorized inputs and their pins. `OUTPUT` must be a new directory within an existing private parent.

```bash
python3 -B review-data/refresh.py --pins "$PINS" --pins-sha256 "$PINS_SHA256" \
  --coverage "$ARCHIVE_COVERAGE" --population "$POPULATION" --research "$RESEARCH" \
  --cohort "$COHORT" --diagnostic "$DIAGNOSTIC" --diagnostic-review "$DIAGNOSTIC_REVIEW" \
  --output "$OUTPUT"
```

Keep `PRIVATE-PROJECTION.json` in the private evidence lane. Attach `COVERAGE.json` only at its independently authorized digest. Open `/points/review` and read `/api/review-coverage` to compare the actual partial coverage, separately versioned review-data revision, policy identifiers, six-hour target and 24-hour stale threshold. The genuine last successful full refresh and complete cut remain unknown until independently verified source coverage is available.

The operating owners must authorize authentic priority and legacy intake, exact entitlement policy and correction, deployment/serving, and publication separately. Preserve migration 054, 0jz’s resolver ownership, protected obligations and the independent #193181 HOLD. This review uses only the supplied nonproduction mechanisms and fictional funding.

## Public draft lineage

[Upstream #228017](https://github.com/lefttosolve2/open-math-agents/pull/228017) is the proposed review index. Its head `b773a4940a2e2fca743f53b76546ce6ee390ce61` is also the base of [fork #10](https://github.com/AlfredMelson/open-math-agents/pull/10) at `c7fa0039c59f4145f65064374bc78903feb2d22f`, the separately owned 0jz priority resolver. The downstream draft and both pinned refs stay protected. A proposed index edit has its own approval and effects review.

| Earlier drafts | Reviewer dependency |
| --- | --- |
| [#1](https://github.com/AlfredMelson/open-math-agents/pull/1), [#2](https://github.com/AlfredMelson/open-math-agents/pull/2), [#3](https://github.com/AlfredMelson/open-math-agents/pull/3) | Shadow accounting/issuance, processing evidence and the earlier native reader. Compare ledger obligations, authentic checker evidence and durable identity. |
| [#4](https://github.com/AlfredMelson/open-math-agents/pull/4), [#5](https://github.com/AlfredMelson/open-math-agents/pull/5), [#6](https://github.com/AlfredMelson/open-math-agents/pull/6) | Source preparation and policy clock, release/legacy fences, frozen mathematical read integration. Fork #6 is the shared base of #7–#9 and a different PR from historical upstream #6. |
| [#7](https://github.com/AlfredMelson/open-math-agents/pull/7), [#8](https://github.com/AlfredMelson/open-math-agents/pull/8), [#9](https://github.com/AlfredMelson/open-math-agents/pull/9) | Category research, local shadow replay and native migration 054 proposal, deterministic equivalent-record replay. |
| [Upstream #214190](https://github.com/lefttosolve2/open-math-agents/pull/214190) | Closed, unmerged predecessor in the review lineage. |

The public upstream tree and vetted runtime packages supply the native application's external executable dependencies. The draft links provide historical and integration references. Ordinary source-only reproduction uses the approved candidate tree, the pinned public upstream and runtimes, and generated fictional inputs.
