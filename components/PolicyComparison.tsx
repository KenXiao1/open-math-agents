import { formatAmount } from "@/lib/native-recognition/contract";
import { readFictionalPolicy } from "@/lib/native-recognition/rc2-policy-preview.mjs";
import styles from "./PointsGuide.module.css";

type ProposedValue = {
  id: string;
  label: string;
  before: string | null;
  after: string | null;
  delta: string | null;
  referenceAnchor: string;
  partition?: { first: string; second: string; total: string };
  allocation?: { person: string; share: string; amount: string }[];
};

export default function PolicyComparison({ example, rules }: { example: string; rules?: "current" | "illustrative" }) {
  let result: ReturnType<typeof readFictionalPolicy> | null;
  try { result = readFictionalPolicy(example, rules); } catch { result = null; }
  if (result?.status !== "fictional-reference" || result.posting !== false || result.officialPoints !== null) {
    return <p className="callout" role="status">The policy comparison is unavailable.</p>;
  }
  const policies: ProposedValue[] = result.policies;
  return <div className={styles.comparison}>
    <dl className="recognition-facts">
      <dt>Distinct cases in the example</dt><dd>{result.measures.before} before, {result.measures.after} after</dd>
      <dt>Proposed first-case anchor</dt><dd>{formatAmount(policies[0].referenceAnchor)} reference units for one case under either rule</dd>
    </dl>
    <div className="tablewrap comparison-table" tabIndex={0} role="region" aria-label="Proposed policy comparison">
      <table className="t">
        <caption>Exact reference units in the fictional example</caption>
        <thead><tr><th scope="col">Policy</th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Change</th></tr></thead>
        <tbody>{policies.map((policy) => <tr key={policy.id}>
          <th scope="row">{policy.label}</th><td>{formatAmount(policy.before)}</td><td>{formatAmount(policy.after)}</td><td>{policy.delta === null ? "Held" : formatAmount(policy.delta)}</td>
        </tr>)}</tbody>
      </table>
    </div>

    {example === "partition" && <div className="tablewrap comparison-table" tabIndex={0} role="region" aria-label="One filing compared with two">
      <table className="t">
        <caption>Same two exact effects, filed together or separately</caption>
        <thead><tr><th scope="col">Policy</th><th scope="col">One filing</th><th scope="col">First filing</th><th scope="col">Second filing</th><th scope="col">Two filings, total</th></tr></thead>
        <tbody>{policies.map(({ id, label, after, partition }) => partition && <tr key={id}>
          <th scope="row">{label}</th><td>{formatAmount(after)}</td><td>{formatAmount(partition.first)}</td>
          <td>{formatAmount(partition.second)}</td><td>{formatAmount(partition.total)}</td>
        </tr>)}</tbody>
      </table>
    </div>}

    {example === "collaboration" && <div className="tablewrap comparison-table" tabIndex={0} role="region" aria-label="Exact fictional shares">
      <table className="t">
        <caption>Shares of the proposed change, before any rounding</caption>
        <thead><tr><th scope="col">Policy</th><th scope="col">Formalizer (2/3)</th><th scope="col">Reviewer (1/3)</th><th scope="col">Total</th></tr></thead>
        <tbody>{policies.map(({ id, label, delta, allocation }) => <tr key={id}>
          <th scope="row">{label}</th><td>{formatAmount(allocation?.find(({ person }) => person === "fixture:formalizer")?.amount ?? null)}</td>
          <td>{formatAmount(allocation?.find(({ person }) => person === "fixture:reviewer")?.amount ?? null)}</td><td>{formatAmount(delta)}</td>
        </tr>)}</tbody>
      </table>
    </div>}

    {result.heldRange && <p><strong>Earlier pricing range held at 13 cases.</strong> The scorer also evaluated the same evidence against the earlier category rules with their 12-unit reference range. Both withheld a number. The verified cases can retain recognition while the numerical continuation is unresolved.</p>}

    <details className="recognition-source"><summary>Checked example evidence</summary>
      <ul>{result.effects.map((effect: { label: string; support: string[] }) => <li key={effect.label}><strong>{effect.label}</strong>
        <ul>{effect.support.map((item) => <li key={item}>{item}</li>)}</ul>
      </li>)}</ul>
    </details>
    <details className="recognition-source"><summary>Policy versions</summary>
      <ul>{policies.map(({ id, label }) => <li key={id}>{label} <code>{id}</code></li>)}</ul>
    </details>
  </div>;
}
