import "server-only";
import { env } from "cloudflare:workers";
import { boundedJSON } from "@/lib/native-recognition/bounded-json";

export type RecordView = "receipts" | "versions" | "batches" | "outcomes" | "comparisons" | "credits" | "branches";
type Fields = Record<string, string | number | null>;
export type EvidencePage = {
  profile: string; revision: string; nonposting: boolean; view: RecordView; page: number; q: string; hasNext: boolean;
  counts: Record<string, number>;
  creditSummary: {count?:number|null;latest_merge?:string|null;live_updated?:string|null};
  receiptKinds: Record<string, number>; gitKinds: Record<string, number>;
  receiptCut: { sequence:number; hash:string; lastReceivedAt:string; observedAt?:string };
  gitCut: { commit?:string; tree?:string; committerTime?:string; observedAt?:string };
  records: Fields[];
};

export async function readPublicReconstruction(query: string): Promise<EvidencePage | "invalid" | null> {
  if (query.length > 420) return "invalid";
  try {
    const binding = (env as unknown as { NATIVE_HISTORICAL_READ?: { fetch: typeof fetch } }).NATIVE_HISTORICAL_READ;
    if (!binding) return null;
    const response = await binding.fetch("https://history.internal/v1/reconstruction"+query,{
      method:"GET", cache:"no-store", redirect:"manual", signal:AbortSignal.timeout(3500),
    });
    if (response.status === 400) return "invalid";
    if (!response.ok) return null;
    const view = await boundedJSON(response,65536) as EvidencePage;
    if (view.profile !== "lts-public-reconstruction/1" || view.nonposting !== true || !Array.isArray(view.records) || view.records.length>25) {
      return null;
    }
    return view;
  } catch {
    return null;
  }
}
