# Reconstructed public history

Run the offline reconstruction from the branch root with Python 3.11 or later.

```sh
python3 team-history/rebuild.py /absolute/path/public-history.sqlite
```

The command prints the absolute database path, its SHA-256 digest and the verified counts. It needs approximately 360 MB of temporary space alongside the requested output. The review launcher supplies the database and digest to the read-only local history service used by `/points/reconstruction`. The reconstruction has no network or private workspace dependencies.

The builder checks the archive and each source digest against [SNAPSHOT.json](SNAPSHOT.json). It verifies the original receipt chain, replays all 98 Git trees from the opening snapshot, verifies the eight additional receipts against the exact parent checkpoint, and checks SQLite integrity before installing the database. The reported `referenceBytesMatch` compares it with the original independently reproduced SQLite file. The same pinned inputs produce the same logical revision. SQLite library versions can affect physical file bytes, so use the SHA-256 printed by your build for the local service.

## Coverage

| Source | Scope |
| --- | --- |
| Original receipt chain | 79,263 receipts from sequence 1 through 79,263, grouped into 20,251 direct submissions. This includes 6,947 groups with more than one receipt. Five groups retain verified public signed manifest evidence. |
| Receipt extension | Eight more receipts, independently verified through 79,271. The historical index keeps the original 79,263-receipt observation. |
| Public Git main | Commit `87f687ea577634998a47c2d0b999dd4333232126`, tree `4773f681c0f365adc3f85a182eef9c8ccce850bd`, observed at `2026-12-10T20:22:04Z`. The 98-commit first-parent window starts after `f776b35bc79270ccefd77b470fad5e8bc660ada3` and contains 109 changed paths. The index also retains 63 file observations from four sampled PR heads. |
| Published outcomes | 56,280 unique normalized source records. The latest reported creation time is `2026-12-10T20:18:24Z`. Outcome creation, receipt, Git and reported PR merge times each retain their recorded meanings. |
| Reported legacy ledger | Public summary of 135,042 entries and three successful detailed PR lookups. Exact credit timestamps remain unresolved for the sampled records. |
| Retrospective measurements | Four rate-free comparisons, including the 620 → 588 code-point shortening for PR #180410. Zero genuine numerical prices were admitted. |

The original receipt chain was witnessed at `2026-12-10T20:21:30.824Z`, and its last receipt is stamped `2026-12-10T20:21:07.067Z`. The original reconstruction completed at `2026-12-10T20:31:06Z`. The paired observations leave pre-chain intake, Git history outside the retained interval and all-source scoring completeness unresolved. The eight-receipt extension has its own witnessed head and SHA-256 chain hash in [SNAPSHOT.json](SNAPSHOT.json).

Receipt chain consistency and exact Git object joins establish identity within their scopes. Checked execution, consumed artifacts, priority, eligibility, independently useful benefit, beneficiary attribution and applicable numerical rules require their own evidence. The genuine measurements remain unpriced. The separately generated fictional demonstration supplies the proposed numerical scoring, accounting and correction walkthrough.

## Provenance

The committed archive contains exact normalized index inputs from the qualified public reconstruction and the separate public extension response with its checkpoint. The original implementation and public collection commands are described in [Public historical reconstruction](../public-reconstruction/README.md). File-level commitments retain the reviewed normalized revision. Git has opening and cutoff path/object inventories, main interval commit and member rows, selected branch/PR projections, and a checkpoint. Receipt data contains public canonical lines, grouped public submission membership, public signature observations and checkpoints. The archive also contains normalized published outcomes and bounded retrospective comparisons. The database is generated locally.

The public sources are the [Left to Solve receipt log](https://lefttosolve.com/api/receipts), [reported outcomes](https://lefttosolve.com/api/solved), [reported legacy ledger](https://lefttosolve.com/api/ledger), and [pinned upstream Git commit](https://github.com/lefttosolve2/open-math-agents/commit/87f687ea577634998a47c2d0b999dd4333232126). The snapshot preserves source attribution and links where the feeds supplied them. Public signed manifest evidence contains signatures over published manifest bytes and public key identifiers. The source repository and linked artifacts retain their respective attribution and licensing terms.
