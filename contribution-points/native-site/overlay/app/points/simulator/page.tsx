import { contributionPointsPreviewEnabled } from "@/lib/contribution-points-preview";
import { notFound } from "next/navigation";
import ReviewSnapshot from "@/components/ReviewSnapshot";
import Link from "@/components/Link";
import PolicyComparison from "@/components/PolicyComparison";
import styles from "@/components/PointsGuide.module.css";

export const dynamic = "force-dynamic";

export function generateMetadata() {
  if (!contributionPointsPreviewEnabled()) return {};
  return { title: "Proposed-policy simulator", robots: { index: false, follow: false } };
}

const scenarios = [
  { id: "additional", label: "Add an independent result", explanation: "The second checked result establishes a different special case. It adds a distinct measured effect while the larger question stays open." },
  { id: "repeat", label: "Another proof, same result", explanation: "Both proofs can support the result. The measured effect stays the same, so the proposed change is zero." },
  { id: "outside-window", label: "Unresolved receipt window", explanation: "The applicable rule depends on an independently authenticated original receipt interval. Both calculations are held until it is established." },
  { id: "partition", label: "File two effects together or separately", explanation: "The same two exact effects reach the same final value for each rule. Under the nonlinear challenger, the second filing carries a larger share of that total." },
  { id: "collaboration", label: "Allocate an exact share", explanation: "The second case adds a distinct benefit. The example uses a fixed fictional allocation of two thirds to the formalizer and one third to the reviewer. The exact shares add to the proposed change. Real shares require their own evidence and approval." },
  { id: "exceptional", label: "Thirteen independently verified cases", explanation: "Each checked case adds one measured unit in the enrolled domain. The proposal has no problem-wide cap. Both rules still need a supported reference range." },
] as const;

export default async function PolicySimulator({ searchParams }: {
  searchParams: Promise<{ example?: string | string[]; rules?: string | string[] }>;
}) {
  if (!contributionPointsPreviewEnabled()) notFound();
  const { example, rules } = await searchParams;
  const selected = scenarios.find(({ id }) => id === example);
  const invalid = (example !== undefined && !selected) || (rules !== undefined && rules !== "current" && rules !== "illustrative");
  const scenario = selected ?? scenarios[0];
  const policy = rules === "illustrative" ? "illustrative" : "current";
  return <main className="wrap prose recognition-page">
    <p className="crumbs"><Link href="/points">Points Guide</Link></p>
    <h1>Policy simulator</h1>
    <p>Run the additive proposal and nonlinear challenger on the same checked fictional evidence. The scoring engine returns exact reference units. The simulator creates no awards or balances.</p>
    <nav className="section-links" aria-label="Policy simulator sections">
      <a className="btn" href="#comparison">Proposed values</a>
      <a className="btn" href="#assumptions">Policy assumptions</a>
      <a className="btn" href="#corrections">Correction examples</a>
    </nav>
    <form className={`panel ${styles.choices}`} method="get" action="/points/simulator#comparison">
      <label>Evidence change
        <select className="select" name="example" defaultValue={scenario.id}>
          {scenarios.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
        </select>
      </label>
      <label>Rule set
        <select className="select" name="rules" defaultValue={policy}>
          <option value="current">Current category proposal</option>
          <option value="illustrative">Earlier illustration</option>
        </select>
      </label>
      <button className="btn primary" type="submit">Run comparison</button>
    </form>
    <section className={`panel ${styles.anchor}`} id="comparison" aria-labelledby="comparison-title">
      <h2 id="comparison-title">Proposed values</h2>
      {invalid ? <p className="callout" role="status">Choose an available rule set and evidence change to run a comparison.</p> : <>
        <h3>{scenario.label}</h3>
        <p>{scenario.explanation}</p>
        <PolicyComparison example={scenario.id} rules={policy} />
      </>}
    </section>
    <section className={styles.anchor} id="assumptions">
      <h2>Policy assumptions</h2>
      <p>The evidence establishes which cases are supported and which are additional. A proposed pricing rule chooses what that measured improvement is worth in its own frame. Neither anchor is an official rate or evidence of usefulness across categories.</p>
      <div className={styles.policySummary}>
        <div><h3>Additive marginal</h3><p>Multiply the additional measured units by the first-case anchor. Equal gains have equal value within the same frame.</p></div>
        <div><h3>Nonlinear challenger</h3><p>The first unit uses the same anchor. An equally sized improvement earns a larger increment later in the verified order. Participant shares across successive gains depend on that order.</p></div>
      </div>
      <details className="recognition-source"><summary>Exact formulas</summary>
        <p>Let <var>x</var> be the number of independently supported cases at a given cut and <var>r</var> the first-case anchor. The additive cumulative value is <code>F(x) = r × x</code>. The nonlinear cumulative value is <code>F(x) = r × (x + x²) / 2</code>. Each change is the after value minus the before value.</p>
        <p>The fixed fictional evidence uses the special-case category A06. The selected rule set uses an anchor of {policy === "current" ? "5/3" : "7/3"}. A different anchor changes proposed values without changing the checked mathematics.</p>
      </details>
    </section>
    <section className={`panel ${styles.anchor}`} id="corrections">
      <h2>Recorded fictional correction examples</h2>
      <p>In the integrated rehearsal a later equivalent submission was credited first. Independently authenticated original submission evidence established the earlier eligible contributor’s priority.</p>
      <dl className="recognition-facts">
        <dt>Ownership correction</dt><dd>Reallocate the original 7/3 exactly. Total value stays 7/3.</dd>
        <dt>Entitlement replacement</dt><dd>Reverse the original 7/3 and establish an independently qualified replacement of 13/5.</dd>
        <dt>Distinct later work</dt><dd>Retain the separately verified 5/7 residual in both cases. The original book and later correction remain in the history.</dd>
      </dl>
      <p><Link href="/points/review#activation-rehearsal">Inspect the fictional rehearsal and its current review cut</Link></p>
    </section>
    <ReviewSnapshot />
  </main>;
}
