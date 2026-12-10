"use client";

import { useEffect, useState } from "react";
import type { Reconciliation } from "@/app/api/activation-review/route";

type Projection = { status: "legacy" | "stale" | "changed" | "unavailable" | "invalid" } | {
  status: "current"; epoch: string; generation: number; manifest: string; expires: string;
  summary: Record<string, number>; next: string | null;
  records: { item: string; person: string | null; problem: string; disposition: string }[];
  reconciliation?: Reconciliation[];
};
const messages = {
  legacy: "The rehearsal serves the previous projection. No candidate is active.",
  stale: "The rehearsal needs a fresh cut or publication check. Current candidate records are withheld.",
  changed: "The rehearsal generation changed. Open the aggregate view for a new cut.",
  unavailable: "The isolated activation rehearsal is unavailable in this stage.",
  invalid: "Choose a fictional contributor or problem key from the rehearsal.",
};

const handle = (person: string) => person.replace(/^fixture:/, "fixture-");
const receiptTitles: Record<string, string> = {
  "fictional-priority-ownership": "Ownership correction",
  "fictional-priority-replacement": "Entitlement replacement",
  "fictional-priority-ownership-residual": "Residual after ownership correction",
  "fictional-priority-replacement-residual": "Residual after entitlement replacement",
};
function Contributor({ person }: { person: string | null }) {
  return person ? <a href={`/a/${handle(person)}#recognition`}>@{handle(person)}</a> : "Attribution unresolved";
}
function CreditReconciliation({ rows }: { rows: Reconciliation[] }) {
  return <section aria-labelledby="credit-reconciliation">
    <h3 id="credit-reconciliation">Maintainer reconciliation</h3>
    <p>These fictional amounts and attributions come from the same activation manifest. They carry no official credit.</p>
    <ul className="recognition-list reconciliation-list">{rows.map(row => <li key={row.item}>
      <h4><a href={`/contributions/${row.receipt}`}>{receiptTitles[row.receipt] ?? row.receipt}</a></h4>
      <p>{row.kind === "residual" ? "Independently useful residual" : "Overlapping contribution"} · {row.disposition}</p>
      {row.formerContributor && <p>Earlier booking · <Contributor person={row.formerContributor} /> · {row.originalAmount} proposed units</p>}
      {row.amount === null ? <p>Public receipt withdrawn. Latest reviewed attribution · <Contributor person={row.recognizedContributor} /></p> :
        <p>Current attribution · <Contributor person={row.recognizedContributor} /> · {row.amount} proposed units</p>}
    </li>)}</ul>
  </section>;
}

export default function ActivationProjection({ query }: { query: string }) {
  const [data, setData] = useState<Projection | null>(null);
  const [visit, setVisit] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let expiry: ReturnType<typeof setTimeout> | undefined;
    const timeout = document.visibilityState === "visible" ?
      setTimeout(() => { controller.abort(); setData({ status: "unavailable" }); }, 6000) : undefined;
    async function read() {
      try {
        const response = await fetch(`/api/activation-review?${query}`, {
          credentials: "same-origin", cache: "no-store", redirect: "error", signal: controller.signal,
        });
        if (response.status === 400 && !controller.signal.aborted) { setData({ status: "invalid" }); return; }
        if (!response.ok) throw new Error("Unavailable activation projection");
        const body = await response.json() as Projection;
        if (controller.signal.aborted) return;
        if (body.status === "current") {
          const remaining = Date.parse(body.expires) - Date.now();
          if (!Number.isFinite(remaining) || remaining <= 0) { setData({ status: "stale" }); return; }
          expiry = setTimeout(() => setData({ status: "stale" }), remaining);
        }
        setData(body);
      } catch {
        if (!controller.signal.aborted) setData({ status: "unavailable" });
      } finally { clearTimeout(timeout); }
    }
    if (timeout !== undefined) void read();
    const hide = () => { controller.abort(); clearTimeout(timeout); clearTimeout(expiry); setData(null); };
    const onVisibilityChange = () => { if (document.visibilityState === "visible") setVisit(value => value + 1); else hide(); };
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) setVisit(value => value + 1); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    addEventListener("pagehide", hide);
    addEventListener("pageshow", onPageShow);
    return () => {
      controller.abort(); clearTimeout(timeout); clearTimeout(expiry);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      removeEventListener("pagehide", hide);
      removeEventListener("pageshow", onPageShow);
    };
  }, [query, visit]);
  const generation = data?.status === "current" ? data.generation : undefined;
  const selection = new URLSearchParams(query);
  const continuation = new URLSearchParams(selection);
  if (data?.status === "current" && data.next) {
    continuation.set("after", data.next);
    continuation.set("generation", String(data.generation));
  }
  return <section className="panel" aria-labelledby="activation-rehearsal" data-activation-projection>
    <h2 id="activation-rehearsal">Fictional activation rehearsal</h2>
    <p>These dispositions come from the disposable catch-up database. The rehearsal records no genuine credit.</p>
    <button className="btn" type="button" onClick={() => { setData(null); setVisit(value => value + 1); }}>Check current rehearsal cut</button>
    <p role="status">{data ? data.status === "current" ? `Candidate generation ${data.generation}` : messages[data.status] : "Checking the rehearsal projection…"}</p>
    {data?.status === "current" && <>
      <details className="recognition-source">
        <summary>Exact rehearsal cut</summary>
        <dl className="recognition-facts">
          <dt>Epoch</dt><dd><code>{data.epoch}</code></dd>
          <dt>Manifest commitment</dt><dd><code>{data.manifest}</code></dd>
          <dt>This read expires</dt><dd><time dateTime={data.expires}>{data.expires.replace("T", " ").replace("Z", " UTC")}</time></dd>
        </dl>
      </details>
      {Object.keys(data.summary).length > 0 && <dl className="recognition-facts">
        {Object.entries(data.summary).map(([name, count]) => <div key={name}><dt>{name[0].toUpperCase() + name.slice(1)}</dt><dd>{count.toLocaleString("en-GB")}</dd></div>)}
      </dl>}
      {data.records.length > 0 && <ul className="recognition-list">{data.records.map(row => <li key={row.item}>
        <code>{row.item}</code> · {row.disposition} · {row.person ?? "Participant unresolved"} · {row.problem}
      </li>)}</ul>}
      {!!data.reconciliation?.length && <CreditReconciliation rows={data.reconciliation} />}
      {!!data.reconciliation?.length && <nav className="section-links" aria-label="Same-cut rehearsal views">
        <a href={`/points/review?scope=profile&key=fixture%3Apriority-alpha&generation=${data.generation}#activation-rehearsal`}>Alpha’s rehearsal records</a>
        <a href={`/points/review?scope=profile&key=fixture%3Apriority-beta&generation=${data.generation}#activation-rehearsal`}>Beta’s rehearsal records</a>
        <a href={`/points/review?scope=problem&key=fixture%3Aproblem-erdos165.erdos_165&generation=${data.generation}#activation-rehearsal`}>The rehearsal problem</a>
      </nav>}
      {data.next && <a className="btn" href={`/points/review?${continuation}#activation-rehearsal`}>Next rehearsal records</a>}
    </>}
    <form className="history-selection" action="/points/review#activation-rehearsal">
      <label>Rehearsal view <select className="select" name="scope" defaultValue={selection.get("scope") === "problem" ? "problem" : "profile"}><option value="profile">Contributor</option><option value="problem">Problem</option></select></label>
      <label>Fictional key <input className="input" name="key" required maxLength={104} defaultValue={selection.get("key") ?? ""} placeholder="fixture:priority-alpha" /></label>
      {generation !== undefined && <input type="hidden" name="generation" value={generation} />}
      <button className="btn" type="submit">Read rehearsal records</button>
      <a className="btn" href="/points/review#activation-rehearsal">Read aggregate at current cut</a>
    </form>
  </section>;
}
