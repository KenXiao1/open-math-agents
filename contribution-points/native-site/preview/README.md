# Contribution Points preview

This branch supplies the complete private candidate and two preview entry points. The existing macOS stage uses the reviewed public native tree and build inputs, then runs the real nonposting rehearsal against an owned scratch PostgreSQL 16.16 cluster and its own catalogue D1. A separate password gateway protects the reviewer URL. The Cloudflare entry implements the same request boundary before assets and rendering.

## Local review

1. Follow [the native prerequisites and nine-phase exercise](../../review-guide/activation-review/FINAL-ACTIVATION-REVIEW.md). Launch with `LTS_ENABLE_CONTRIBUTION_POINTS=1 LTS_RETAIN_FINAL_ACTIVATION=1`, a free private backend port and the cohort argument `-`. Leave genuine coverage variables unset. The default stage has Contribution Points off. The simulator, recognition histories and accounting all use fictional data. Without a detached archive, the genuine historical replay and coverage appropriately show unavailable.
2. Run the existing integrated WebKit controller against the private backend port. It releases the nine owned phase barriers and leaves the fresh, expiring fictional cut available for readback.
3. Put a random URL-safe password of at least 24 characters in a mode-0600 file outside Git. Run `node native-site/preview/local-gateway.mjs BACKEND_PORT REVIEW_PORT ABSOLUTE_PASSWORD_FILE`. Both listeners are loopback-only. Reviewers connect to the displayed reviewer port with username `reviewer`. The unproxied backend port is for the local operator and qualification controller.
4. Open the Points Guide, Policy Simulator, review dashboard, corrected receipt and associated contributor portfolio. Receipt changes and the exact accounting example are read-only to reviewers. The preview denies coordination, submission and account APIs. Some inherited pages explain live-site workflows. This rehearsal is for browsing the synthetic scoring product. Corrections, withdrawals and activation belong to the separate synthetic controller. Stop both owned processes to end the local rehearsal.

## Cloudflare integration contract

Use an upstream checkout whose native overlay has been reconciled and whose exact source, audience, destination and effects have been cleared. The development branch keeps the flag off by default. Keep the Cloudflare config and entry difference on the preview branch. Run `node native-site/preview/prepare-cloudflare.mjs OWNED_STAGED_APP` on a disposable assembly. It selects the dedicated Worker entry and disables the inherited shared Cache API for this build. Build with the native upstream's lock and Vinext/Cloudflare configuration, without the macOS dev-only auxiliary Workers. Set build-time `NEXT_PUBLIC_SITE_URL` to the same exact preview hostname. Keep external caches disabled for preview credentials and pages.

The website Worker is `lts-contribution-points-preview`, with its own workers.dev hostname and Worker-first authentication for assets, no custom route and no version preview URLs. The independent catalogue D1 is `CATALOG`. Both `NATIVE_FICTIONAL_RECOGNITION_READ` and `NATIVE_HISTORICAL_READ` use the private service-only `lts-contribution-points-preview-read` Worker declared in [reader.wrangler.jsonc](reader.wrangler.jsonc). The service forwards three GET paths to the isolated reader host. The fictional views use the fresh, expiring PostgreSQL fixture. The reconstruction uses SHA-256-pinned read-only SQLite and preserves the exact publicly reconstructed revision, including the separately verified extension displayed by the site.

### Isolated reader host

On the owned preview fixture host, use the already-qualified fictional rehearsal to obtain its current private loopback origin and fresh `x-lts-local-recognition` capability. Keep its tested reconciliation generation and expiry. Set the private Worker secret `PREVIEW_READER_TOKEN` to that capability. Generate a separate 32-byte random value as lowercase hex. Set the private Worker secret `PREVIEW_HISTORY_TOKEN` and the origin process secret `LTS_PUBLIC_RECONSTRUCTION_CAPABILITY` to that same hex value through the preview environment's secret store.

Run the following on the isolated reader host from the exact review checkout. The command keeps the history reader in the foreground and prints its loopback URL only after it verifies the database bytes. The generated index and bootstrap result stay in the private work directory.

```sh
umask 077
history_dir=$(mktemp -d)
python3 -B team-history/rebuild.py "$history_dir/history.sqlite" > "$history_dir/build.json" || exit 1
history_sha=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["sha256"])' "$history_dir/build.json") || exit 1
: "${LTS_PUBLIC_RECONSTRUCTION_CAPABILITY:?Configure the preview history origin secret}"
python3 -B public-reconstruction/index.py serve "$history_dir/history.sqlite" "$history_sha"
```

Route `lts-contribution-points-reader.<preview-domain>` through the dedicated Access application and tunnel for this isolated host. Use a Service Auth policy scoped to the preview service token, and have the connector validate the Access JWT for that application audience. Configure the following exact path matches at the tunnel ingress or the owned reverse proxy behind it. Keep a final 404 for other paths on this hostname. Preserve the request path and query, pass only to the loopback listeners and disable shared caching for the reader hostname. [Cloudflare Service Auth](https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/) · [Tunnel ingress rules](https://developers.cloudflare.com/tunnel/features/locally-managed-tunnels/configuration-file/) · [Origin parameters](https://developers.cloudflare.com/tunnel/reference/origin-parameters/)

| Exact path | Loopback destination | Origin capability |
| --- | --- | --- |
| `/v1/reconstruction` | HTTP address printed by the SHA-pinned SQLite reader | Preserve `Authorization: Bearer` from the private Worker. |
| `/v1/public-view` | HTTP address from the qualified fictional rehearsal's private endpoint file | Preserve `x-lts-local-recognition`. Set the origin Host header to the loopback authority from that file, `127.0.0.1:<port>`. |
| `/v1/activation-review` | Same fictional loopback reader | Use the same capability and Host value. |

Bind `PREVIEW_READER_HOSTNAME`, `PREVIEW_ACCESS_CLIENT_ID` and `PREVIEW_ACCESS_CLIENT_SECRET` on the private Worker. The service uses the dedicated Access header pair, leaving `Authorization` available to the history reader. Deploy using [reader.wrangler.jsonc](reader.wrangler.jsonc) in the review checkout so the build includes its pinned [snapshot](../../team-history/SNAPSHOT.json). If a reader restarts on a new loopback port, update the corresponding isolated ingress target before enabling reviewer access. Keep the two origin listeners on loopback and scope the tunnel to this preview hostname.

Run `node --test native-site/preview/cloudflare-reader.test.mjs` for the local bridge checks. During hosted readback, verify anonymous refusal on the preview and direct origin hostname, then use reviewer access to verify `/points/reconstruction`, API bounded pagination, the original 79,263 receipts, 20,251 groups, 6,947 multi-file submissions, 56,280 outcomes, exact main commitment and extension through 79,271. Check a wrong history query gets HTTP 400 and a valid one retains the published data revision. Then confirm the fictional correction and maintainer views still use the fresh owned PostgreSQL reader. Historical paths for the separate private replay or coverage remain unavailable in this hosted configuration.

### Build and deployment

Store `PREVIEW_PASSWORD` as a separate Worker secret. Keep deployment credentials in a protected GitHub preview environment, scoped independently of production. Configure exact branch restrictions and owner-reviewed GitHub event and Cloudflare Worker Builds routing. An approved build checks out the selected immutable commit and runs `check-built-config.mjs` from the generated native app root against the locked CLI’s actual `.cloudflare/output/v0` output before any remote catalogue seed or Worker deploy. Set `CONTRIBUTION_PREVIEW_APPROVED_SHA`, `CONTRIBUTION_PREVIEW_ACCOUNT_ID`, `CONTRIBUTION_PREVIEW_D1_ID`, `CONTRIBUTION_PREVIEW_HOSTNAME` and the matching Cloudflare account identity from the approved environment. Review the build and set `CONTRIBUTION_PREVIEW_ARTIFACT_SHA256` to the approved digest for its complete generated configuration, bundles and assets. The checker verifies the exact repo, branch, SHA, Worker, host, routes, asset ordering, and expected bindings. The owner additionally verifies the real account, resource labels, secret scope, generated assets and complete artifact list. An approved workflow should remain manual until those checks and the hosted reader are verified.

Hosted acceptance covers anonymous rejection on pages, APIs and assets, valid reviewer access, blocked operations and no shared caches. Exercise the signed fictional correction, withdrawal, prior-generation refusal, scope pagination and fresh reviewer reproduction from the approved branch. Preview removal must never dispatch the existing production workflow. A launch branch requires a subsequent explicit team decision.

## Upstream Biology-style review branch

The upstream feature branch carries the native integration plus the sealed portable review under `contribution-points/`. The upstream preview branch adds the guarded `deploy-contribution-points-preview` GitHub workflow. Its `verify` job runs on pushes to the exact preview ref, with read-only repository permissions and no provider secret. The `deploy` job requires the repository variable `CONTRIBUTION_POINTS_PREVIEW_ENABLED=1` and the separate environment `contribution-points-preview`. Restrict that environment to the literal `preview/contribution-points` branch. The workflow never selects the production environment or the repository-wide Cloudflare secret.

The environment supplies `CONTRIBUTION_PREVIEW_ACCOUNT_ID`, `CONTRIBUTION_PREVIEW_D1_ID`, `CONTRIBUTION_PREVIEW_HOSTNAME` and the exact `CONTRIBUTION_PREVIEW_APPROVED_SHA`. Put `CONTRIBUTION_POINTS_PREVIEW_CLOUDFLARE_TOKEN` and `CONTRIBUTION_POINTS_PREVIEW_PASSWORD` in that environment. Commission the private reader Worker with its own listed secrets and Access-protected isolated origins first. The approved token needs deployment rights to the dedicated website Worker and direct D1 write access for the isolated catalogue seed. Initial provider provisioning requires the corresponding Cloudflare account authority. Keep the service-only reader disconnected from public routes. Share the website password through the team's existing secret channel.

The job checks the exact built configuration, seals its artifact identity, seeds only the approved preview D1, checks the artifact again and deploys prebuilt without automatic resource provisioning. Set `CONTRIBUTION_PREVIEW_ARTIFACT_SHA256` in the protected environment if the provider owner has a separately approved artifact digest. The final job checks the password challenge for assets and data, prohibited routes, exact history revision, and the current fictional accounting correction. Publish the team URL only after those checks and an independent reviewer walkthrough pass.
