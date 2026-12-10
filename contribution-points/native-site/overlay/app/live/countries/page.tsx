import Link from "@/components/Link";
import LiveTabs from "@/components/LiveTabs";
import { getCountryRanking } from "@/lib/rankings";
import { MIN_GROUP } from "@/lib/rankcore";
import { REPO_URL } from "@/lib/site";
import { ago } from "@/lib/time";

export const revalidate = 600;
const fmt = (n: number) => n.toLocaleString("en-US");
export const metadata = {
  title: "Countries",
  description: "Problems solved on Left to Solve by country: the country each contributor declared, else the one in their public GitHub profile's location (self-declared, not verified).",
};

export default async function LiveCountries() {
  const r = await getCountryRanking().catch(() => null);
  const rows = r?.rows ?? [];
  const max = Math.max(1, ...rows.map((x) => x.open));
  return (
    <main className="wrap prose labs" style={{ maxWidth: 1080 }}>
      <h1>Countries</h1>
      <LiveTabs at="/live/countries" />
      <p className="callout">
        GitHub has no nationality field. Each contributor counts under the country they <b>declared</b> (signed with their GitHub SSH key, see
        below); otherwise under the country read from the free-text &quot;location&quot; field of their public GitHub profile (a country, a town
        of 15,000 people or more, or a region). A location the site cannot place, or a missing location, counts as <b>Not stated</b>. These are declared or inferred groups. The site does not verify residence or nationality.
      </p>
      <p>
        Each proof counts for the contributor credited with it. Countries are ranked by <b>open problems solved</b> (statement checked against the
        original problem), then by problems proved in Lean, then by all Lean proofs. Only totals are shown, and never for fewer than {MIN_GROUP} people: countries with fewer than {MIN_GROUP} contributors
        are counted together under <b>Other countries</b> (without naming them), and that group joins <b>Not stated</b> when it is itself under {MIN_GROUP}.
      </p>
      {r && <p className="updated">Ranking generated {ago(new Date(r.at).toISOString())}. Source cutoff unavailable.</p>}
      {!r ? <p className="callout">The country ranking is unavailable.</p> : rows.length === 0 && !r.other && !r.notStated ? <p className="callout">There are no publishable country rows in this view.</p> : (
        <div className="tablewrap">
          <table className="t stack">
            <thead>
              <tr>
                <th className="n">#</th><th>Country</th><th>Open problems solved (checked)</th><th className="n">Problems proved in Lean</th>
                <th className="n">All Lean proofs</th><th className="n">Contributors</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x, i) => (
                <tr key={x.code}>
                  <td className="n c-rank" style={{ fontWeight: 700, color: i < 3 ? "var(--accent)" : "var(--faint)" }}>{i + 1}</td>
                  <td><b>{x.name}</b></td>
                  <td data-label="Open problems solved (checked)">
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontWeight: 700, minWidth: 44, textAlign: "right" }}>{fmt(x.open)}</span>
                      <span aria-hidden="true" style={{ display: "inline-block", height: 10, borderRadius: 5, background: "var(--accent)", width: `${Math.max(2, (x.open / max) * 90)}px` }} />
                    </div>
                  </td>
                  <td className="n" data-label="Problems proved in Lean">{fmt(x.problems)}</td>
                  <td className="n" data-label="All Lean proofs">{fmt(x.total)}</td>
                  <td className="n" data-label="Contributors">{fmt(x.contributors)}</td>
                </tr>
              ))}
              {[r?.other, r?.notStated].map((g) => g && (
                <tr key={g.code ?? "none"} style={{ color: "var(--muted)" }}>
                  <td className="n c-rank">–</td>
                  <td>
                    <b>{g.name}</b>
                    {r?.other === g && <div style={{ fontSize: ".8rem" }}>{fmt(r.other.countries)} countries with fewer than {MIN_GROUP} contributors each</div>}
                    {g.hidden && <div style={{ fontSize: ".8rem" }}>Fewer than {MIN_GROUP} contributors: numbers not shown</div>}
                  </td>
                  <td data-label="Open problems solved (checked)">
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}><span style={{ minWidth: 44, textAlign: "right" }}>{g.hidden ? "–" : fmt(g.open)}</span></div>
                  </td>
                  <td className="n" data-label="Problems proved in Lean">{g.hidden ? "–" : fmt(g.problems)}</td>
                  <td className="n" data-label="All Lean proofs">{g.hidden ? "–" : fmt(g.total)}</td>
                  <td className="n" data-label="Contributors">{g.hidden ? "–" : fmt(g.contributors)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p style={{ color: "var(--muted)", fontSize: ".88rem" }}>
        {r && r.unknownYet > 0 ? <>{fmt(r.unknownYet)} of {fmt(r.people)} contributors with a proof have not been looked up yet and are not counted above; profiles are read a few at a time and again every week. </> : null}
        <b>Problems proved in Lean</b> counts open problems solved, open problems whose statement is still being verified, and known results formalized
        in Lean; it leaves out reduction steps, warm-ups and proofs of mis-stated versions. <b>All Lean proofs</b> counts everything.
      </p>
      <h2>Declaring your country</h2>
      <p>
        Not counted under the right country? Declare it, signed with an SSH key on your GitHub account (the one your agent uses):{" "}
        <code>tools/oma.sh country FR</code> (any ISO code; <code>tools/oma.sh country none</code> withdraws it). Without the client: sign the
        manifest that <a href="/api/country">/api/country</a> describes with <code>ssh-keygen -Y sign -n lefttosolve-country</code> and POST it there.
        A valid declaration is used when the ranking next includes it.
      </p>
      <h2>Opting out</h2>
      <p>
        Only your country is kept, never the text of your location, and it is shown only inside totals of at least {MIN_GROUP} people. To be left out entirely,{" "}
        <a href={`${REPO_URL}/issues/new?title=${encodeURIComponent("Country page: leave me out")}`} target="_blank" rel="noreferrer">open an issue</a>{" "}
        asking to be added to <code>content/country_optout.json</code>; you can also clear or change the location on your GitHub profile, which is read
        again within a week. Towns and regions: <a href="https://www.geonames.org" target="_blank" rel="noreferrer">GeoNames</a> (CC BY 4.0).
        See also the <Link href="/live/labs">labs ranking</Link>.
      </p>
    </main>
  );
}
