import { contributionPointsPreviewEnabled } from "@/lib/contribution-points-preview";
import { notFound } from "next/navigation";
import Link from "@/components/Link";
import HistoricalTimeline from "@/components/HistoricalTimeline";
import { WINDOW } from "@/lib/native-history/contract";

export const dynamic = "force-dynamic";

export function generateMetadata() {
  if (!contributionPointsPreviewEnabled()) return {};
  return { title: "Historical replay", robots: { index: false, follow: false } };
}
type Props = { searchParams: Promise<{ asOf?: string | string[]; mode?: string | string[]; observedBy?: string | string[] }> };

export default async function HistoricalPage({ searchParams }: Props) {
  if (!contributionPointsPreviewEnabled()) notFound();
  const raw = await searchParams;
  const selection = new URLSearchParams();
  for (const key of ["mode", "asOf", "observedBy"] as const) {
    // Keep at most two values so the API can reject a repeated parameter.
    for (const value of [raw[key] ?? []].flat().slice(0, 2)) {
      if (value) selection.append(key, value.slice(0, 41));
    }
  }
  const mode = selection.get("mode") === "as-known" ? "as-known" : "retrospective";
  const time = (key: string) => selection.get(key)?.replace(/Z$/, "");
  function jump(asOf: string) {
    const next = new URLSearchParams(selection);
    next.set("asOf", asOf);
    return `/points/history?${next}#history-replay-title`;
  }
  return <main className="wrap prose recognition-page">
    <p className="crumbs"><Link href="/points">Points Guide</Link></p>
    <h1>Historical replay</h1>
    <p><Link href="/points/reconstruction">Browse reconstructed public history</Link></p>
    <p>Explore a partial archive of public GitHub activity from 26 November to 1 December 2026. A recorded merge is one kind of observation. Original receipt and verification times require separate evidence.</p>
    <dl className="recognition-facts">
      <dt>Retrospective</dt><dd>Includes later-collected evidence about events up to the selected replay time.</dd>
      <dt>Strict as-known</dt><dd>Includes observations already available and collected by the replay time. An optional earlier collection cutoff can narrow the view.</dd>
    </dl>
    <form className="panel history-selection" action="/points/history#history-replay-title" method="get">
      <label>Evidence view
        <select className="select" name="mode" defaultValue={mode}>
          <option value="retrospective">Retrospective</option>
          <option value="as-known">Strict as-known</option>
        </select>
      </label>
      <label>Replay time (UTC)
        <input className="input" name="asOf" type="datetime-local" step="0.001" min={WINDOW.first} max={WINDOW.latest} defaultValue={time("asOf") ?? WINDOW.latest} required />
      </label>
      <details open={selection.has("observedBy")}>
        <summary>Choose an observation cutoff</summary>
        <label>Collected by (UTC)
          <input className="input" name="observedBy" type="datetime-local" step="0.001" defaultValue={time("observedBy")} />
        </label>
        <p>Leave empty to use the retained source’s collection time for retrospective replay or the selected replay time for strict as-known replay.</p>
      </details>
      <div className="section-links">
        <button className="btn primary" type="submit">Show timeline</button>
        <Link className="btn" href={jump(WINDOW.first)}>Start of window</Link>
        <Link className="btn" href={jump(WINDOW.latest)}>Latest in window</Link>
      </div>
    </form>
    <noscript><p>Enable JavaScript to check the available historical projection.</p></noscript>
    <HistoricalTimeline key={selection.toString()} query={selection.toString()} />
  </main>;
}
