import { contributionPointsPreviewEnabled } from "@/lib/contribution-points-preview";
import { notFound } from "next/navigation";
import ReviewSnapshot from "@/components/ReviewSnapshot";
import Link from "@/components/Link";
import CategoryFinder, { type GuideParams } from "@/components/CategoryFinder";
import PolicyComparison from "@/components/PolicyComparison";
import styles from "@/components/PointsGuide.module.css";

export const dynamic = "force-dynamic";

export function generateMetadata() {
  if (!contributionPointsPreviewEnabled()) return {};
  return { title: "Points Guide", description: "How Left to Solve records Solution Points and evaluates proposed Contribution Points." };
}

const examples = [
  { id: "additional", label: "Independent new result", explanation: "Two proofs support the first case. A proof of a different case adds a distinct benefit while the broader problem stays open." },
  { id: "current-category", label: "Current category proposal", explanation: "Compare how the current proposed category rules value two distinct special cases within one mathematical scope." },
  { id: "repeat", label: "Repeat support", explanation: "A second proof supports the same registered result. The additional measured value is zero." },
  { id: "outside-window", label: "Unresolved receipt window", explanation: "The admissible receipt interval has not been established. Both policies hold the comparison." },
] as const;

export default async function PointsGuide({ searchParams }: { searchParams: Promise<GuideParams> }) {
  if (!contributionPointsPreviewEnabled()) notFound();
  const params = await searchParams;
  const choice = examples.find(({ id }) => id === params.example) ?? examples[0];
  const comparisonLink = (id: string) => {
    const next = new URLSearchParams({ example: id });
    if (typeof params.q === "string" && params.q) next.set("q", params.q.slice(0, 100));
    if (typeof params.family === "string" && /^[A-F]$/.test(params.family)) next.set("family", params.family);
    if (typeof params.category === "string" && /^[A-F][0-9]{2}$/.test(params.category)) next.set("category", params.category);
    return `/points?${next}#comparison`;
  };
  return <main className="wrap prose recognition-page">
    <h1>Points Guide</h1>
    <p>Left to Solve records official Solution Points for qualifying checked work. The proposed Contribution Points system would also recognize independently useful work that helps others make progress, including reductions, faithful formalizations, reusable lemmas, reviews and corrections.</p>
    <nav className="section-links" aria-label="Points Guide sections">
      <a className="btn" href="#categories">Ways to contribute</a>
      <a className="btn" href="#solution-points">Existing and proposed credit</a>
      <a className="btn" href="#recognition-policy">How work qualifies</a>
      <a className="btn" href="#comparison">Policy comparison</a>
      <Link className="btn" href="/points/simulator">Policy simulator</Link>
      <Link className="btn" href="/points/history">Historical replay</Link>
    </nav>

    <CategoryFinder params={params} />

    <section id="solution-points" className={styles.anchor} aria-labelledby="solution-points-title">
      <h2 id="solution-points-title">Existing and proposed credit</h2>
      <div className={styles.policySummary}>
        <div>
          <h3>Official Solution Points</h3>
          <p>Existing rules use the target’s raw difficulty estimate for qualifying checked work. Profiles show recorded credit and distinguish points on hold. The leaderboard covers accounts returned for its selected time window.</p>
        </div>
        <div>
          <h3>Proposed Contribution Points</h3>
          <p>Reviewers identify the useful result each contribution establishes, then measure any distinct gain over eligible earlier work. An official amount requires a supported comparison and an adopted policy. Official rates are undecided.</p>
        </div>
      </div>
      <p>The proposal preserves existing Solution Points and earned or owed credit. One open problem can support distinct benefits over time, including a partial theorem, a checked reduction and a reusable tool. Its original Solution Points number sets no cap on their combined proposed value. Comparisons still require supported units and ranges.</p>
      <p><Link href="/contributors">Solution Points leaderboard</Link> · <Link href="/solved">Proofs and certificates</Link></p>
    </section>

    <section className={`panel ${styles.anchor}`} id="recognition-policy">
      <h2>How work qualifies</h2>
      <p>Submit the exact work, its assumptions and sources, and explain which result or workflow it helps. Reviewers check the submitted version, its dependencies and the benefit the evidence establishes.</p>
      <ol className={styles.outcomes}>
        <li><strong>Verify the result.</strong> Determine the exact statement, method or task that was checked and what remains open. A pending statement review does not change what the Lean checker established.</li>
        <li><strong>Identify the additional benefit.</strong> Compare with eligible prior work. Two independent proofs can both be acknowledged while supporting one measured effect. A reusable capability from a second proof can have separate value when verified.</li>
        <li><strong>Record what is known about value.</strong> A verified repeat can have zero additional measured benefit. Useful work stays unpriced when there is no supported comparison or rule. Unresolved evidence stays pending or held.</li>
        <li><strong>Review roles and shares.</strong> Evidence can identify authors, formalizers, adaptors and reviewers. Allocating an exact share to an eligible beneficiary requires a separate approved decision.</li>
        <li><strong>Keep the decision history.</strong> Only posted awards count as earned Contribution Points. Authorized views show what can be published at their evidence cutoff. A correction can update roles, shares, support or value while preserving the original record and independent surviving work.</li>
      </ol>
      <p>Eligible contribution priority follows independently authenticated original submission evidence. Delayed verification or a later merge can leave the earlier eligible submission first in line. <Link href="/points/review">Follow a fictional priority correction</Link>.</p>
    </section>

    <section className={`panel ${styles.anchor}`} id="comparison">
      <h2>Compare proposed scoring rules</h2>
      <p>The additive proposal gives equal increments to equally measured independent effects in one comparison. The nonlinear challenger gives larger increments to later equal gains. These checked examples use fictional reference units.</p>
      <nav className="section-links" aria-label="Fictional comparison examples">
        {examples.map(({ id, label }) => <Link className="btn" key={id} href={comparisonLink(id)} aria-current={choice.id === id ? "true" : undefined}>{label}</Link>)}
      </nav>
      <p>{choice.explanation}</p>
      <PolicyComparison example={choice.id} />
      <p>Exceptional work can retain recognition outside a supported pricing range. A numerical proposal requires a justified continuation and additional review.</p>
      <p><Link href="/points/simulator">Explore assumptions and more cases in the policy simulator</Link></p>
    </section>
    <ReviewSnapshot />
  </main>;
}
