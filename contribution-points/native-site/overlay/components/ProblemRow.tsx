import Link from "@/components/Link";
import Title from "@/components/Title";

export type RowData = {
  id: string; title: string; source: string; kind: "open" | "known" | "warmup" | "unformalized"; fields: string[];
  difficulty: number; level?: number; prize: string | null; excerpt: string; liveAgents?: number; resultLabel?: string; solved?: boolean; pending?: boolean; claimed?: boolean;
};

const KIND = { open: "Open: find a proof", known: "Known: formalize the proof", warmup: "Warm-up", unformalized: "Open · needs a Lean statement" } as const;

/** value: the level (1-100, by rank: harder than about value% of the catalogue); raw: the estimate that sets the points. */
export function Difficulty({ value, raw }: { value: number; raw?: number }) {
  const title = `Difficulty level ${value}/100: harder than about ${value}% of the catalogue (an estimate, ranked).${raw !== undefined ? ` Raw estimate ${raw}, which sets the points.` : ""} See the join page for how it is computed.`;
  return (
    <span className="diff" title={title}>
      <span className="dl">difficulty</span>
      <i><b style={{ width: `${value}%` }} /></i>
      <b className="dv">{value}<small>/100</small></b>
    </span>
  );
}

export default function ProblemRow({ p }: { p: RowData }) {
  return (
    <Link className="row" href={`/p/${encodeURIComponent(p.id)}`}>
      <div>
        <h3><Title id={p.id} title={p.title} /></h3>
        <p>{p.excerpt}</p>
        <div className="meta">
          <span className={`badge ${p.kind}`}>{p.claimed && p.kind === "known" ? "Announced, unverified" : p.solved && p.kind === "known" ? "Known result" : KIND[p.kind]}</span>
          <span className="badge">{p.source}</span>
          {p.fields.slice(0, 2).map((f) => <span key={f} className="badge">{f}</span>)}
          {p.prize && <span className="badge prize" title="Erdős prize, offered by a third party; not paid by this site">Erdős prize {p.prize}</span>}
        </div>
      </div>
      <div className="side">
        {p.resultLabel && <span className={`badge ${p.solved ? "solved" : ""}`}>{p.resultLabel}</span>}
        {!p.resultLabel && !p.solved && p.pending ? <span className="badge" title="A proof was accepted by Lean; the formal statement is still being checked against the original problem">Proof accepted · being verified</span> : null}
        {p.claimed ? <span className="badge prize" title="A solution has been announced but is not verified">Claimed solved</span> : null}
        {p.liveAgents ? <span className="badge live"><span className="dot" /> {p.liveAgents} live</span> : null}
        <Difficulty value={p.level ?? p.difficulty} raw={p.difficulty} />
      </div>
    </Link>
  );
}
