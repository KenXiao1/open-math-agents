import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { contributionPointsPreviewEnabled } from "@/lib/contribution-points-preview";
import { readPublicReconstruction, type EvidencePage, type RecordView } from "@/lib/public-reconstruction";

export const dynamic = "force-dynamic";
const route = "/points/reconstruction";
const views: [RecordView,string][] = [
  ["receipts","Original receipts"], ["versions","Git file versions"], ["branches","PR branch members"], ["batches","Multi-file submissions"], ["outcomes","Published outcomes"], ["comparisons","Measured comparisons"], ["credits","Legacy ledger observations"],
];
const number = new Intl.NumberFormat("en");
const github = "https://github.com/lefttosolve2/open-math-agents";
const publicSite = "https://lefttosolve.com";

export function generateMetadata() {
  if (!contributionPointsPreviewEnabled()) return {};
  return { title:"Reconstructed public history", robots:{ index:false, follow:false } };
}

function navigation(view: RecordView, q="", page=1) {
  return route+"?"+new URLSearchParams({view, ...(q && {q}), ...(page>1 && {page:String(page)})});
}

function Entry({ record:r, view }: { record:EvidencePage["records"][number]; view:RecordView }) {
  if (view === "receipts") return <>
    <h3>Receipt {r.seq} · <code>{r.path}</code></h3>
    <p>Original receipt <time>{r.received}</time> · Submitted by <strong>{r.submitter}</strong></p>
    <p>{number.format(Number(r.matches))} matching Git versions by exact path and blob.{r.at_main_cut ? " Those exact bytes are present at the pinned main tree." : ""}</p>
    <details className="recognition-source"><summary>Provenance and hashes</summary>
      <dl className="recognition-facts">
        <dt>Git blob</dt><dd><code>{r.blob}</code></dd>
        <dt>Artifact SHA-256</dt><dd><code>{r.sha}</code></dd>
        <dt>Receipt chain hash</dt><dd><code>{r.hash}</code></dd>
        <dt>Submission</dt><dd><code>{r.submission}</code></dd>
        <dt>Observed</dt><dd><time>{r.observed}</time></dd>
        <dt>Public capture SHA-256</dt><dd><code>{r.page_sha}</code></dd>
        <dt>Submission manifest</dt><dd>{r.manifest_evidence ? "Public manifest evidence captured" : "Individual manifest not independently hydrated"}</dd>
      </dl>
      <p><a href={publicSite+"/r/"+r.seq}>Open public receipt</a> · <Link href={navigation("receipts",String(r.submission))}>Browse submission members</Link></p>
    </details>
  </>;
  if (view === "versions") return <>
    <h3><code>{r.path}</code></h3>
    <p>{r.kind} · {r.change_status}{r.pr ? <> · PR #{r.pr} in Git metadata</> : null} · {r.matches} matching receipts</p>
    <p>Git committer time <time>{r.committed}</time></p>
    <details className="recognition-source"><summary>Version and provenance</summary>
      <dl className="recognition-facts">
        <dt>Git author time</dt><dd><time>{r.authored}</time></dd>
        {r.matched_pr != null && <>
          <dt>Public PR record</dt><dd><a href={github+"/pull/"+r.matched_pr}>PR #{r.matched_pr}</a> · {r.pr_actor}</dd>
          <dt>Reported PR opening</dt><dd><time>{r.pr_opened}</time></dd>
          <dt>Reported PR merge</dt><dd><time>{r.pr_merged}</time></dd>
          <dt>Public review records returned</dt><dd>{r.review_count ?? "Unavailable"}</dd>
        </>}
        <dt>Previous blob</dt><dd><code>{r.before_blob ?? "Unavailable"}</code></dd>
        <dt>New blob</dt><dd><code>{r.blob ?? "Removed"}</code></dd>
        <dt>Commit</dt><dd><a href={github+"/commit/"+r.commit_sha}><code>{r.commit_sha}</code></a></dd>
      </dl>
    </details>
  </>;
  if (view === "batches") return <>
    <h3>{number.format(Number(r.member_count))} receipt members</h3>
    <p><code>{r.id}</code></p>
    <p>Sequence {r.first_seq}–{r.last_seq} · <time>{r.first_received}</time> to <time>{r.last_received}</time></p>
    <p><Link href={navigation("receipts",String(r.id))}>Browse all receipt members</Link> · <a href={publicSite+"/api/submissions/"+r.id}>Open public submission record</a></p>
  </>;
  if (view === "branches") return <>
    <h3>PR #{r.pr} · <code>{r.path}</code></h3>
    <p>{r.relation === "same-path-same-postimage" ? "Exact path and bytes in the paired main change." :
      r.relation === "outside-this-main-delta" ? "Outside this paired main change. Overall disposition remains unestablished." :
      "This paired main change contains different bytes."}</p>
    <details className="recognition-source"><summary>Branch and main provenance</summary>
      <dl className="recognition-facts">
        <dt>Branch commit</dt><dd><a href={github+"/commit/"+r.branch}><code>{r.branch}</code></a></dd>
        <dt>Branch blob</dt><dd><code>{r.blob ?? "Unavailable"}</code></dd>
        <dt>Paired main commit</dt><dd><a href={github+"/commit/"+r.main}><code>{r.main}</code></a></dd>
        <dt>Paired main blob</dt><dd><code>{r.main_blob ?? "No exact path in this delta"}</code></dd>
      </dl>
    </details>
  </>;
  if (view === "credits") return <>
    <h3>PR #{r.pr} · <code>{r.path}</code></h3>
    <p>Reported {r.kind} · {r.handle ?? "attribution unavailable"} · Reported merge <time>{r.reported_merge}</time></p>
    <p>Credit timestamp unavailable. <a href={publicSite+"/api/ledger?pr="+r.pr}>Open public ledger lookup</a></p>
  </>;
  if (view === "comparisons") return <>
    <h3>{r.id}</h3>
    <p>{r.before_count} → {r.after_count} on the {r.unit} measure · measured difference {r.delta}</p>
    <p>Unpriced genuine evidence. Pricing requires an eligible comparison, checked attempt, and applicable rule.</p>
    {r.pr_url && <p><a href={String(r.pr_url)}>Open public pull request</a></p>}
  </>;
  return <>
    <h3><code>{r.target}</code></h3>
    <p>Published outcome {r.outcome ?? "unavailable"} · {r.handle ?? "attribution unavailable"}</p>
    <p>Published outcome creation time <time>{r.reported_created_at}</time></p>
    {(r.pr_url || r.receipt_url) && <p><a href={String(r.pr_url ?? r.receipt_url)}>Open public source record</a></p>}
  </>;
}

type Props = { searchParams: Promise<{view?:string|string[]; q?:string|string[]; page?:string|string[]}> };
export default async function PublicReconstructionPage({searchParams}:Props) {
  if (!contributionPointsPreviewEnabled()) notFound();
  const raw = await searchParams;
  const selection = new URLSearchParams();
  for (const [key,value] of Object.entries(raw)) {
    if (["view","q","page"].includes(key)) for (const val of [value ?? []].flat().slice(0,2)) selection.append(key,val.slice(0,101));
  }
  const query = selection.toString();
  const data = await readPublicReconstruction(query ? "?"+query : "");
  const reviewCheckpoint = data && data !== "invalid" &&
    data.revision === "8af49e78ed13053b389e81b994f61f6fc8e11d091022ca419561339bed7aecd0" ? {
      reconstructedAt: "2026-12-10T20:31:06Z",
      extension: {
        count: 8, sequence: 79271,
        hash: "978bfaaba262d3686c60a1255ec8209dd537c30ea623da8af29b839e3f27e4fc",
        observedAt: "2026-12-10T20:25:26.688Z",
        verifiedAt: "2026-12-10T20:27:09.806Z",
      },
    } : null;
  return <main className="wrap prose recognition-page">
    <p className="crumbs"><Link href="/points">Points Guide</Link> / <Link href="/points/review">Review coverage</Link></p>
    <h1>Reconstructed public history</h1>
    <p>Browse genuine public submission records, Git file history and reported outcomes. Observed timestamps keep their original meaning. Eligibility and awards use separate evidence.</p>
    {data && data !== "invalid" ? <>
      <dl className="recognition-facts">
        <dt>Verified receipt checkpoint</dt><dd>{number.format(data.receiptCut.sequence)} · Last receipt <time>{data.receiptCut.lastReceivedAt}</time> · Head observed <time>{data.receiptCut.observedAt}</time></dd>
        <dt>Git main checkpoint</dt><dd>{data.gitCut.commit ? <a href={github+"/commit/"+data.gitCut.commit}><code>{data.gitCut.commit}</code></a> : "See coverage report"} · Ref observed <time>{data.gitCut.observedAt}</time></dd>
        {data.gitCut.tree && <><dt>Git tree object</dt><dd><code>{data.gitCut.tree}</code></dd></>}
        <dt>Source coverage</dt><dd>{number.format(data.counts.receipts)} receipts across {number.format(data.counts.submissions)} direct submissions · {number.format(data.counts.gitMembers)} Git member versions · {number.format(data.counts.reportedOutcomes)} reported outcomes</dd>
        {reviewCheckpoint && <>
          <dt>Last verified reconstruction</dt><dd><time>{reviewCheckpoint.reconstructedAt}</time></dd>
          <dt>Verified receipt extension</dt><dd>{number.format(reviewCheckpoint.extension.count)} further receipts through {number.format(reviewCheckpoint.extension.sequence)} · Head observed <time>{reviewCheckpoint.extension.observedAt}</time> · Verified <time>{reviewCheckpoint.extension.verifiedAt}</time></dd>
        </>}
        <dt>Provisional Contribution Points</dt><dd>{number.format(data.counts.provisionallyPriced)} eligible priced contributions in the current index</dd>
      </dl>
      <details className="recognition-source"><summary>Coverage and unresolved evidence</summary>
        <p>Matching paths and blobs link {number.format(data.counts.matchingReceipts)} receipt events to {number.format(data.counts.matchingLandingVersions)} Git member versions. A byte match leaves consumed attempts, priority, separate benefit and attribution to their own evidence.</p>
        <p>{number.format(data.counts.multiMemberSubmissions)} direct multi-member submissions and {number.format(data.counts.multiMemberCommits)} multi-member Git changes. {number.format(data.counts.branchMembers)} sampled branch members include {number.format(data.counts.branchOutsidePairedMainDelta)} outside the paired main changes. The receipt and Git checkpoints were observed separately.</p>
        {data.creditSummary.count != null && <p>The existing Solution Points ledger reports {number.format(data.creditSummary.count)} entries. This index retains {data.counts.reportedCreditLookups} selected lookups. The summary is a separate reported population.</p>}
        {data.counts.laterReportedPrMerges>0 && <p>{data.counts.laterReportedPrMerges} linked PR merge clock falls after the witnessed main cut. The source clocks remain separate.</p>}
        <p>Exact checker, original-priority, comparative and approval evidence is incomplete for genuine valuation. Historical activity earlier than the verified sources remains open.</p>
        <p>The Git ref observation covers the retained first-parent interval. A reconciled scoring cutoff would also require coverage and timing evidence from the other sources.</p>
        <p>Receipt chain SHA-256 <code>{data.receiptCut.hash}</code><br />Data revision <code>{data.revision}</code></p>
        {reviewCheckpoint && <p>The original observation stays pinned at {number.format(data.receiptCut.sequence)} receipts. The separately verified extension reaches {number.format(reviewCheckpoint.extension.sequence)} with chain SHA-256 <code>{reviewCheckpoint.extension.hash}</code>.</p>}
      </details>
      <nav className="section-links" aria-label="Public historical evidence">
        {views.map(([key,label])=><Link className="btn" href={navigation(key)} key={key} aria-current={key===data.view?"page":undefined}>{label}</Link>)}
      </nav>
      <form className="panel history-selection" action={route} method="get">
        <input type="hidden" name="view" value={data.view} />
        <label>Filter this evidence source <input className="input" type="search" name="q" maxLength={100} defaultValue={data.q} /></label>
        <button className="btn" type="submit">Search</button>
        {data.q && <Link className="btn" href={navigation(data.view)}>Clear search</Link>}
      </form>
      <h2>{views.find(([key])=>key===data.view)?.[1]}</h2>
      <p role="status">{data.records.length} records on page {data.page}{data.q ? " for "+data.q : ""}.</p>
      <ol className="recognition-list">{data.records.map(r=><li key={String(r.seq??r.git_row??r.item??r.id??r.sha??r.pr)}><Entry record={r} view={data.view}/></li>)}</ol>
      <nav className="section-links" aria-label="Evidence pages">
        {data.page>1 && <Link className="btn" href={navigation(data.view,data.q,data.page-1)}>Previous page</Link>}
        {data.hasNext && <Link className="btn" href={navigation(data.view,data.q,data.page+1)}>Next page</Link>}
      </nav>
    </> : <p role="status">{data === "invalid" ? "Choose an available view and valid page." : "This stage has no verified public reconstruction snapshot."} <Link href={route}>Return to the latest index</Link>.</p>}
  </main>;
}
