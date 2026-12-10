import { contributionPointsPreviewEnabled } from "@/lib/contribution-points-preview";
import ReviewSnapshot from "@/components/ReviewSnapshot";
import { notFound } from "next/navigation";
import Link from "@/components/Link";
import RecognitionView from "@/components/RecognitionView";
import { scopeKey } from "@/lib/native-recognition/contract";

export const dynamic = "force-dynamic";

export function generateMetadata() {
  if (!contributionPointsPreviewEnabled()) return {};
  return { title: "Contribution receipt", robots: { index: false, follow: false } };
}

export default async function ContributionPage({ params }: { params: Promise<{ record: string }> }) {
  if (!contributionPointsPreviewEnabled()) notFound();
  const { record } = await params;
  if (!scopeKey.receipt.test(record)) notFound();
  return <main className="wrap prose recognition-page">
    <p className="crumbs"><Link href="/contributors">Contributors</Link> / <Link href="/points">Points Guide</Link></p>
    <h1>Contribution receipt</h1>
    <ReviewSnapshot />
    <RecognitionView key={record} scope="receipt" subject={record} />
  </main>;
}
