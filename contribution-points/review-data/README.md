# Detached historical review data

`refresh.py` compiles independently reconciled historical evidence into a private nonposting dataset and a minimized native coverage manifest. It requires Python 3.9 or later and uses the standard library. The source review and data revision can move independently. No archive, credential, service connection, official credit, participant award, or team distribution is supplied by this command.

Pass `--pins APPROVED_INPUT_DIGESTS.json --pins-sha256 APPROVED_HASH` with the separately approved SHA-256 of the commitment file. It maps six inputs to their exact file SHA-256s. Provide the six corresponding paths.

| Flag | Independently reconciled input |
| --- | --- |
| `--coverage` | Partial `lts-historical-coverage/1` source and chronology summary |
| `--population` | Independent archive and per-lane reconciliation, linking the exact coverage digest |
| `--research` | Corroborating corpus review and independently accepted rate-free case results |
| `--cohort` | Exact detached historical observation set admitted for documentary replay |
| `--diagnostic` | Scoped diagnostic execution result from the reviewed source |
| `--diagnostic-review` | Independent diagnostic checks tied to the exact result digest |

Use `--output` with a new directory under a private parent. A successful run stages and installs exactly two files together. `PRIVATE-PROJECTION.json` carries the input pins, selected documentary, unpriced and held results, and explicit unknowns. Keep it private. Only `COVERAGE.json` is suitable for the separately authorized private native preview. Stage it using `LTS_HISTORICAL_COVERAGE_FILE` and `LTS_HISTORICAL_COVERAGE_SHA256` as documented in the native review guide. Identical reviewed inputs produce byte-identical data under supported runtimes. SHA-256 of the private projection before its revision field is added defines the data revision. Attest application source separately.

Reconciliation preserves exact event identity, matched record counts, immutable public member references, documentation-only duplicate aliases and explicitly limited research findings. It derives archive chronology from lane extrema and checks each lane’s available range against the independent reviewed inputs. Undated rows retain their chronology limits. The active scoring engine retains its evidence, eligibility and authority requirements. No retained genuine case meets those requirements for a proposed amount. Independently accepted rate-free results stay unpriced, and unavailable official credit, authoritative coverage and genuine refresh clocks remain null. The 6-hour target and 24-hour stale threshold concern genuine refresh operations when such a refresh is established. Rebuilding the detached data leaves both genuine clocks unchanged.

A future owner export needs an independently reconciled new source and authority contract before passing its results to a genuine pricing or complete-data path. This compiler accepts the bounded partial, no-price contract and refuses assertions of genuine completeness, freshness, corrections or official credit. Source-only fictional reproduction does not depend on these private review inputs.
