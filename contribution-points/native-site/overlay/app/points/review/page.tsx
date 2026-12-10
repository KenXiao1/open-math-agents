import { contributionPointsPreviewEnabled } from "@/lib/contribution-points-preview";
import { notFound } from "next/navigation";
import ActivationProjection from "@/components/ActivationProjection";
import Link from "@/components/Link";
import ReviewCoverageManifest from "@/components/ReviewCoverageManifest";

export const dynamic = "force-dynamic";

export function generateMetadata() {
  if (!contributionPointsPreviewEnabled()) return {};
  return { title: "Contribution Points review coverage", robots: { index: false, follow: false } };
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ReviewCoveragePage({ searchParams }: Props) {
  if (!contributionPointsPreviewEnabled()) notFound();
  const raw = await searchParams;
  const selection = new URLSearchParams();
  for (const key of ["scope", "key", "generation", "after"]) {
    for (const value of [raw[key] ?? []].flat()) selection.append(key, value.slice(0, 110));
  }
  const query = selection.toString();
  return <main className="wrap prose recognition-page">
    <p className="crumbs"><Link href="/points">Points Guide</Link></p>
    <h1>Review coverage</h1>
    <p><Link href="/points/reconstruction">Browse reconstructed public history</Link></p>
    <p>Inspect the retained historical evidence and walk through a fictional correction. A current genuine review requires verified source coverage for the same population.</p>
    <nav className="section-links" aria-label="Review walkthrough">
      <a href="#review-source-register">Source coverage</a>
      <a href="#activation-rehearsal">Fictional correction</a>
      <Link href="/points/history">Historical replay</Link>
      <Link href="/points/simulator">Compare proposed policies</Link>
    </nav>
    <ReviewCoverageManifest />
    <ActivationProjection key={query} query={query} />
    <h2>Open reconciliation items</h2>
    <ul>
      <li>Complete original receipts, exact submissions and checked attempts, independent source coverage, and the opening mathematical frontier.</li>
      <li>Authorized participant and legacy obligation records, independent original-priority decisions, approved corrections, scoring and accounting cuts.</li>
      <li>The selected replay’s PR #6 requires its original receipt, checked member and attempt, the original 971 incumbent and the executed metric version.</li>
    </ul>
    <p><Link href="/points/history">Open the retrospective and strict historical views</Link></p>
  </main>;
}
