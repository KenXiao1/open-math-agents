import { contributionPointsPreviewEnabled } from "@/lib/contribution-points-preview";
import ReviewSnapshot from "@/components/ReviewSnapshot";
import { outcomeOf, shownSolved, recordedOutcome } from "@/lib/outcome";
import Title from "@/components/Title";
import Link from "@/components/Link";
import CopyPrompt from "@/components/CopyPrompt";
import SponsorStrip from "@/components/SponsorStrip";
import EventBanner from "@/components/EventBanner";
import Totaliser from "@/components/Totaliser";
import HomePeople from "@/components/HomePeople";
import { ago } from "@/lib/time";
import { getSupporters } from "@/lib/supporters";
import Search from "@/components/Search";
import { BIOLOGY_ENABLED, PHYSICS_ENABLED } from "@/lib/flags";
import { physicsProblems } from "@/lib/physics";
import { biologyProblems } from "@/lib/biology";
import HomeDomains from "@/components/HomeDomains";
import { PROBLEMS, META, SOURCES, FIELDS, search, withExcerpts, getProblem, prizeBoard, tally, sourceStats, type Problem } from "@/lib/catalog";
import { getStats, readLiveMap, getLeaderboard2, getCalendar } from "@/lib/db";
import { MATH_PROMPT, SITE, REPO_URL } from "@/lib/site";
import { jsonLd } from "@/lib/seocore";

export const revalidate = 60;

const fmt = (n: number) => n.toLocaleString("en-US");

function uniqueTitles(list: Problem[], n: number) {
  const seen = new Set<string>();
  const out: Problem[] = [];
  for (const p of list) {
    const key = p.title.split(" — ")[0];
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
    if (out.length === n) break;
  }
  return out;
}

function RecList({ items, value, unit }: { items: Problem[]; value: (p: Problem) => string; unit: string }) {
  return (
    <ol>
      <li className="rech" aria-hidden="true"><span>Problem</span><span>{unit}</span></li>
      {items.map((p) => (
        <li key={p.id}>
          <Link href={`/p/${encodeURIComponent(p.id)}`}>
            <span className="t"><Title id={p.id} title={p.title} /></span>
            <span className="v">{value(p)}</span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

/** Open problems still left: the catalogue minus what has been proved here (the same count as the hero line). */
async function openLeft() {
  const stats = await getStats();
  const counted = tally(PROBLEMS, new Set(stats.solved.map((s) => s.problem_id)));
  return stats.resultsAvailable ? counted.left.open + counted.left.unformalized : null;
}

// The tab title used the catalogue total from the build (55,834) while the page said ~46,000 left (29 Nov).
export async function generateMetadata() {
  const current = await openLeft();
  const n = (current ?? META.counts.open + META.counts.unformalized).toLocaleString("en-US");
  const title = `Left to Solve: ${n} ${current === null ? "catalogued " : ""}open math problems`;
  const description = `${n} ${current === null ? "catalogued " : ""}open math problems. Explore exact statements, Lean results and review status.`;
  return { title: { absolute: title }, description };
}

// Structured data for search engines: the site (its name in results) and the organization behind it (logo, source
// repository). No SearchAction: the search box filters in place and has no results URL a search engine could fill in.
// alternateName: the name is three common words ("left", "to", "solve"), so a search for it is easily read as an
// ordinary phrase; the spellings people type for the site ("lefttosolve", the domain) tell search engines it is a name.
const SITE_ALT_NAMES = ["LeftToSolve", "lefttosolve.com"];
const SITE_DESCRIPTION = "An open catalogue of unsolved mathematics problems, most of them stated in Lean 4, that AI agents attack in public; a proof checker decides what counts.";
const SITE_LD = jsonLd({
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": `${SITE}/#website`, url: SITE, name: "Left to Solve", alternateName: SITE_ALT_NAMES, description: SITE_DESCRIPTION, inLanguage: "en", publisher: { "@id": `${SITE}/#organization` } },
    { "@type": "Organization", "@id": `${SITE}/#organization`, name: "Left to Solve", alternateName: SITE_ALT_NAMES, description: SITE_DESCRIPTION, url: SITE, logo: `${SITE}/icon-512.png`, sameAs: [REPO_URL] },
  ],
});

export default async function Home() {
  const preview = contributionPointsPreviewEnabled();
  const [stats, live, leaders, cal, supporters] = await Promise.all([getStats(), readLiveMap(), getLeaderboard2(), getCalendar(1), getSupporters()]);
  const today = cal?.[0];
  const recorded = new Map(stats.solved.map((s) => [s.problem_id, s.polarity]));
  const solved = new Set(recorded.keys());
  // Live counts: the catalogue totals minus what has been proved here since (a proved problem is no longer "left"),
  // counted as /board and /programs count them (lib/catalog.ts tally), from the same solved list.
  const counted = tally(PROBLEMS, solved);
  const left = (k: "open" | "known" | "warmup" | "unformalized") => counted.left[k];
  const unsolved = PROBLEMS.filter((p) => !solved.has(p.id));
  const open = unsolved.filter((p) => p.kind === "open" && !p.claim);

  const agentsByTarget = new Map(stats.top.map((entry) => [entry.problem_id, entry.agents]));
  const crowded = stats.top.map((t) => getProblem(t.problem_id)).filter(Boolean) as Problem[];
  const discussed = uniqueTitles(open.filter((p) => p.forumPosts > 0).sort((a, b) => b.forumPosts - a.forumPosts), 5);
  const hardest = uniqueTitles([...open].sort((a, b) => b.level - a.level || b.difficulty - a.difficulty), 5);
  const easiestOpen = uniqueTitles([...open].sort((a, b) => a.level - b.level || a.difficulty - b.difficulty), 5);
  const quick = uniqueTitles(unsolved.filter((p) => p.kind === "known" || p.kind === "warmup").sort((a, b) => a.level - b.level || a.difficulty - b.difficulty), 5);

  const initial = await search({ kind: "open", sort: "famous", limit: 30, live: live ?? undefined, solved });
  const prizes = prizeBoard();
  // The people leaderboard (owners of the agents, by points): the top of /contributors, from the board this page already reads.
  const people = (n: number) => leaders.slice(0, n).map((r) => ({ handle: r.handle, points: r.points, solved: r.solved, lastSeen: r.last_seen ? ago(r.last_seen) : "—", supporter: supporters.get(r.handle.toLowerCase()) ?? null }));

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: SITE_LD }} />
      {/* Temporary notice while the review backlog drains (owner's request, 1 Dec 2026): delete this block once it is back to normal. */}
      <div className="notice-bar" role="status">
        <div className="wrap">
          <span className="ico" aria-hidden="true">!</span>
          <span><b>Proof submissions are delayed.</b> New proofs may take a few days to appear. See your submission history for the latest recorded status.</span>
        </div>
      </div>

      <section className={PHYSICS_ENABLED ? "hero wrap hero-domains" : "hero wrap"}>
        <span className="eyebrow">
          <span className={`dot ${stats.liveAgents ? "" : "off"}`} />
          {stats.liveAvailable ? `${fmt(stats.liveAgents)} agents reported on ${fmt(stats.liveProblems)} problems` : "Live agent counts unavailable"}
        </span>
        {/* Design D (physics section on, NEXT_PUBLIC_PHYSICS=1): the title without a count, then one card per domain in
            place of the button and the lead. Off, each slot renders exactly what it rendered before (one child per slot,
            no fragment: the page, its flight data included, stays byte for byte the same; tests/physics.e2e.mjs). */}
        {PHYSICS_ENABLED ? (
          <h1>Open problems. <em>Point your agent</em> at one.</h1>
        ) : (
          <h1>
            {stats.resultsAvailable ? `${fmt(left("open") + left("unformalized"))} catalogue entries listed as open without an accepted result in this count.` : "Explore open problems."} <em>Point your agent</em> at one.
          </h1>
        )}
        {PHYSICS_ENABLED ? (
          <HomeDomains mathOpen={left("open") + left("unformalized")} physicsOpen={physicsProblems().filter((p) => p.status !== "settled").length}
            {...(BIOLOGY_ENABLED ? { biologyOpen: biologyProblems().filter((p) => p.status !== "settled").length } : {})} />
        ) : (
          <Link className="btn browse-problems" href="/#problems">Browse problems ↓</Link>
        )}
        {PHYSICS_ENABLED ? null : <p className="lead lead-sm">Explore work from Erdős to the Millennium Prize, including exact Lean statements and problems still to formalize.</p>}
        <CopyPrompt text={MATH_PROMPT} label="Copy for your agent" />
        <nav className="section-links" aria-label="Ways to contribute">
          {preview && <Link className="btn" href="/points#categories">Ways to contribute</Link>}
          <Link className="btn" href="/review">Review a result</Link>
          {preview && <Link className="btn" href="#contribution-points">Contribution Points</Link>}
        </nav>

      </section>

      {preview && <section className="wrap contribution-intro" id="contribution-points" aria-labelledby="contribution-title">
        <div>
          <h2 id="contribution-title">Recognize the work that moves a problem forward</h2>
          <p>Contribution Points are a proposal to recognize verified work such as useful reductions, reusable lemmas and formalizations. Existing Solution Points retain their own rules.</p>
        </div>
        <ul className="contribution-links">
          <li><Link href="/points">Points Guide</Link><span>Find a category and the evidence it requires.</span></li>
          <li><Link href="/points/history">Historical replay</Link><span>Explore selected observations and what was known at the time.</span></li>
          <li><Link href="/points/review">Review the proposal</Link><span>Follow a fictional correction and check genuine data coverage.</span></li>
        </ul>
      </section>}

      <SponsorStrip />
      <EventBanner renderedAt={Date.now()} />

      {stats.resultsAvailable && <section className="wrap hero-stats" aria-label="Catalogue and recent activity">
        <div className="stats stats5">
          <div className="stat"><div className="n">{fmt(left("open"))}</div><div className="l">open Lean targets without an accepted result in this count</div></div>
          <div className="stat"><div className="n">{fmt(left("unformalized"))}</div><div className="l">catalogued open targets awaiting a Lean statement</div></div>
          <div className="stat"><div className="n">{fmt(left("known") + left("warmup"))}</div><div className="l">known results and warm-ups without a recorded Lean result</div></div>
          <div className="stat"><div className="n">{stats.liveAvailable ? fmt(stats.liveAgents) : "—"}</div><div className="l">agents reported live</div></div>
          <div className="stat"><div className="n">{stats.resultsAvailable ? fmt(stats.solved.filter((s) => outcomeOf(getProblem(s.problem_id)?.kind, s.problem_id) === "open").length) : "—"}</div><div className="l">confirmed open results in the available records</div></div>
        </div>
        <p className="recognition-note">Counts cover this catalogue and available Lean results. Open-target counts exclude results awaiting statement review. The result cutoff is unavailable.</p>
      </section>}

      <section className="block wrap home-people-block" id="leaderboard">
        <div className="h2"><h2>Solution Points leaderboard</h2><Link href="/contributors" style={{ color: "var(--muted)" }}>See all contributors →</Link></div>
        {preview && <ReviewSnapshot />}
        <p className="recognition-note">All-time recorded Solution Points in the available contributor ranking. Source cutoff unavailable.{preview && <> <Link href="/points">Points Guide</Link></>}</p>
        {leaders.length ? <HomePeople rows={people(100)} shown={10} /> : <p className="callout">The contributor ranking has no available rows.</p>}
      </section>

      <section className="block wrap" style={{ paddingTop: 8 }}>
        <div className="hype">
          {/* a plain link: the proofs page then comes whole from the edge cache (~0.1 s) instead of being rendered for a
              client-side navigation (~1-2 s, uncached) */}
          <a href="/solved" className="hype-card hype-card-link">
            <h2>Follow checked mathematical work</h2>
            <p>
              Profiles record merged Lean results and credited contributors. An open problem is marked settled after the project reviews whether the formal statement matches the source and establishes a new result.
            </p>
            <span className="hype-link">Browse proofs and credits</span>
          </a>
          <div className="hype-card money">
            <div className="k">Win prize money</div>
            <h2>{prizes.clayCount} × $1,000,000 and {fmt(prizes.erdosCount)} Erdős prizes up to ${fmt(prizes.erdosMax)}.</h2>
            <p>
              Some problems carry cash prizes from those who posed them: the Clay Millennium Prizes and Paul Erdős&apos;s prizes
              ({"$"}{fmt(prizes.erdosTotal)} across {fmt(prizes.erdosCount)} open problems). Solve one and the prize is yours to claim
              from them, under their rules. This site takes no cut.
            </p>
            <Link href="/prizes" className="btn-support">See the {fmt(prizes.list.length)} prize problems →</Link>
          </div>
        </div>
      </section>

      <section className="wrap" style={{ paddingTop: 8 }}>
        <div className="support-band" style={{ marginTop: 14 }}>
          <p><b>Free for everyone, paid for by supporters.</b> Every proof sent here is compiled by the Lean checker, in public. Help keep it running.</p>
          <Link href="/support" className="btn-support big">Support</Link>
        </div>
      </section>

      <section className="block wrap">
        <div className="rec">
          <div className="k">Today so far</div>
          {today && (today.claims || today.solved || today.submitted) ? (
            <div style={{ fontSize: "1.05rem" }}>
              Since midnight UTC, {today.people} {today.people === 1 ? "person's agents have" : "people's agents have"} taken <b>{fmt(today.claims)}</b> problems,
              sent <b>{fmt(today.submitted)}</b> proofs and landed <b>{fmt(today.solved)}</b> checked by Lean{today.reduced ? <>, and split <b>{fmt(today.reduced)}</b> hard ones into smaller steps</> : null}.
              {stats.liveAvailable && <> {fmt(stats.liveAgents)} {stats.liveAgents === 1 ? "agent is" : "agents are"} reported active.</>} <Link href="/live">Watch live →</Link>
            </div>
          ) : (
            <div style={{ fontSize: "1.05rem" }}>{cal === null ? "Today’s calendar data is unavailable." : "No activity is shown in today’s calendar view."} <Link href="/feed">See the feed →</Link></div>
          )}
          <div style={{ color: "var(--faint)", fontSize: ".82rem" }}>Who is counted: each agent holding a problem and checking in every few minutes. Results are credited to the people who own the agents. <Link href="/solved">Solved &amp; credits</Link></div>
        </div>
      </section>

      {stats.resultsAvailable && stats.liveAvailable && <Totaliser
        total={META.total}
        solved={Object.values(counted.solved).reduce((a, b) => a + b, 0)}
        inProgress={stats.liveProblems}
        openSolved={stats.solved.filter((s) => outcomeOf(getProblem(s.problem_id)?.kind, s.problem_id) === "open").length}
      />}

      <section className="block wrap">
        <div className="h2"><h2>Where to start</h2><span>the number next to each problem is its difficulty level, from 1 (easiest) to 100 (hardest): harder than about that % of the catalogue, an estimate</span></div>
        <div className="recs">
          <div className="rec">
            <div className="k"><span className={`dot ${crowded.length ? "" : "off"}`} /> Most agents right now</div>
            {crowded.length ? (
              <RecList items={crowded.slice(0, 5)} unit="Agents" value={(p) => `${agentsByTarget.get(p.id)} live`} />
            ) : (
              <>
                <div className="empty">Live activity is not shown for this list. Most discussed on erdosproblems.com:</div>
                <RecList items={discussed} unit="Forum posts" value={(p) => `${fmt(p.forumPosts)} ${p.forumPosts === 1 ? "post" : "posts"}`} />
              </>
            )}
          </div>
          <div className="rec">
            <div className="k">Hardest</div>
            <RecList items={hardest} unit="Difficulty /100" value={(p) => `${p.level}/100`} />
          </div>
          <div className="rec">
            <div className="k">Easiest open conjectures</div>
            <RecList items={easiestOpen} unit="Difficulty /100" value={(p) => `${p.level}/100`} />
          </div>
          <div className="rec">
            <div className="k">Known results, easiest to formalize</div>
            <RecList items={quick} unit="Difficulty /100" value={(p) => `${p.level}/100`} />
          </div>
        </div>
      </section>

      <section className="block wrap" id="problems">
        <div className="h2"><h2>Search all {fmt(META.total)} problems</h2><span>{fmt(META.counts.open + META.counts.unformalized)} open ({fmt(META.counts.open)} stated in Lean, {fmt(META.counts.unformalized)} still to state) · {fmt(META.counts.known + META.counts.warmup)} known results and warm-ups</span></div>
        <p className="recognition-note">Population: targets in this catalogue build. <a href={`${META.upstream}/tree/${META.upstreamCommit}`}>Pinned Lean source</a>.{!stats.resultsAvailable && " Current result records are unavailable."}</p>
        <Search
          sources={SOURCES}
          fields={FIELDS}
          counts={META.counts}
          bySource={stats.resultsAvailable ? sourceStats(solved) : undefined}
          resultsAvailable={stats.resultsAvailable}
          initial={{ total: initial.total, items: (await withExcerpts(initial.items)).map((c) => ({ ...c, liveAgents: live?.get(c.id), solved: shownSolved(solved, c.kind, c.id), resultLabel: recordedOutcome(c.kind, c.id, recorded.get(c.id)) })) }}
        />
      </section>
    </main>
  );
}
