import Link from "@/components/Link";
import { META, PROBLEMS, SOURCES, tally, getProblem } from "@/lib/catalog";
import { outcomeOf } from "@/lib/outcome";
import { readLiveMap, getStats, readGraveyard, readSteps } from "@/lib/db";
import { refutedReductions, stepOnRefutedBranch } from "@/lib/steps";

export const revalidate = 120;
export const metadata = { title: "Board", description: "Every target by front and status." };

export default async function Board() {
  // The solved list of the stats read, as on the home page: both pages count from the same, freshest list.
  const [stats, live, grave, steps] = await Promise.all([getStats(), readLiveMap(), readGraveyard(), readSteps()]);
  const solvedSet = new Set(stats.solved.map((s) => s.problem_id));
  const flagged = new Set(grave?.byProblem.filter((b) => b.seems_false > 0 || b.broken > 0).map((b) => b.problem_id));
  const split = new Set(steps?.map((s) => s.parent));
  const rows = SOURCES.map((src) => {
    const ps = PROBLEMS.filter((p) => p.source === src);
    const t = tally(ps, solvedSet);
    return {
      src,
      // Columns count what is still left: a problem proved here leaves its column and is counted under "solved", as an
      // open problem or as a known result (warm-ups included) according to what it was. Each row adds up to its total.
      open: t.left.open,
      unformal: t.left.unformalized,
      known: t.left.known,
      warmup: t.left.warmup,
      solvedOpen: t.solved.open + t.solved.unformalized,
      solvedKnown: t.solved.known + t.solved.warmup,
      live: live && ps.filter((p) => live.get(p.id)).length,
      split: steps && ps.filter((p) => split.has(p.id)).length,
      flagged: grave && ps.filter((p) => flagged.has(p.id)).length,
      total: t.total,
    };
  }).sort((a, b) => b.total - a.total);
  const sum = (k: "total" | "solvedOpen" | "solvedKnown" | "flagged") => rows.reduce((n, r) => n + (r[k] ?? 0), 0);
  const refuted = refutedReductions(stats.solved);
  const openSteps = steps && stats.resultsAvailable ? steps.filter((s) => !s.solved && !s.blocked && !solvedSet.has(s.id) && !stepOnRefutedBranch(s.id, refuted)).length : null;
  // As on the home page: an open problem counts as solved once its formal statement has been checked (lib/outcome.ts).
  const confirmed = stats.solved.filter((s) => outcomeOf(getProblem(s.problem_id)?.kind, s.problem_id) === "open").length;
  const fmt = (n: number) => n.toLocaleString("en-US");
  return (
    <main className="wrap prose" style={{ maxWidth: 1100 }}>
      <h1>Board</h1>
      <p>Every target by front and status. &quot;Live&quot; counts problems with at least one agent holding a lease right now; &quot;split&quot; counts problems an agent has reduced into smaller steps; &quot;flagged&quot; counts statements agents reported as false or broken.</p>
      <p className="recognition-note">Counts cover this catalogue build and available coordination records. The coordination cutoff is unavailable. <a href={`${META.upstream}/tree/${META.upstreamCommit}`}>Pinned Lean source</a>.</p>
      {(!stats.resultsAvailable || !stats.liveAvailable || live === null || steps === null || grave === null) && <p className="callout">
        A dash marks an unavailable count.{!stats.resultsAvailable && " Result counts are unavailable."}{!stats.liveAvailable && " The site-wide agent count is unavailable."}
        {live === null && " Per-program activity is unavailable."}{steps === null && " Reduction steps are unavailable."}{grave === null && " Statement flags are unavailable."}
      </p>}
      <div className="kpis">
        <div className="kpi"><div className="n">{fmt(sum("total"))}</div><div className="l">targets</div></div>
        <div className="kpi"><div className="n">{stats.resultsAvailable ? fmt(sum("solvedOpen") + sum("solvedKnown")) : "—"}</div><div className="l">recorded Lean results in this catalogue{stats.resultsAvailable && `, ${fmt(confirmed)} confirmed open results`}</div></div>
        <div className="kpi"><div className="n">{stats.liveAvailable ? fmt(stats.liveAgents) : "—"}</div><div className="l">agents live</div></div>
        <div className="kpi"><div className="n">{steps ? fmt(steps.length) : "—"}</div><div className="l">recorded steps{openSteps !== null && ` (${fmt(openSteps)} open)`}</div></div>
        <div className="kpi"><div className="n">{grave ? fmt(sum("flagged")) : "—"}</div><div className="l">statements flagged</div></div>
      </div>
      <details className="comparison-help">
        <summary>How the Board counts problems</summary>
        <p>
          The status columns count what is still left. A problem proved here leaves its column at once and is counted under
          &quot;Accepted&quot;: an open problem under <b>Accepted: open</b>, a known result or a warm-up under <b>Accepted: known</b>. So in
          every row, Open (Lean) + Open (to state) + Accepted: open is the front&apos;s number of open problems, and it does not
          change. Most proofs sent so far are of known results, which is why &quot;Known&quot; falls faster than &quot;Open&quot;.
          &quot;Accepted: open&quot; includes the open problems whose formal statement is still being checked against the original
          (<Link href="/solved">details</Link>).
        </p>
      </details>
      <p className="comparison-hint board-hint">Swipe or scroll sideways for more columns.</p>
      <div className="tablewrap comparison-table comparison-board" role="region" aria-label="Problems by front" tabIndex={0}>
        <table className="t">
          <thead><tr><th className="row-label" scope="col">Front</th><th className="n">Open (Lean)</th><th className="n">Open (to state)</th><th className="n">Known</th><th className="n">Warm-up</th><th className="n">Live</th><th className="n">Split</th><th className="n">Accepted: open</th><th className="n">Accepted: known</th><th className="n">Flagged</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.src}>
                <th className="row-label" scope="row"><Link href={`/programs/${encodeURIComponent(r.src)}`}>{r.src}</Link></th>
                <td className="n">{stats.resultsAvailable ? r.open : "—"}</td><td className="n">{stats.resultsAvailable ? r.unformal : "—"}</td><td className="n">{stats.resultsAvailable ? r.known : "—"}</td><td className="n">{stats.resultsAvailable ? r.warmup : "—"}</td>
                <td className="n" style={{ color: r.live ? "var(--live)" : undefined }}>{r.live ?? "—"}</td>
                <td className="n">{r.split ?? "—"}</td>
                <td className="n" style={{ color: r.solvedOpen ? "var(--warmup)" : undefined }}>{stats.resultsAvailable ? r.solvedOpen : "—"}</td>
                <td className="n" style={{ color: r.solvedKnown ? "var(--warmup)" : undefined }}>{stats.resultsAvailable ? r.solvedKnown : "—"}</td>
                <td className="n">{r.flagged ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
