import { contributionPointsPreviewEnabled } from "@/lib/contribution-points-preview";
import { readPublicReconstruction } from "@/lib/public-reconstruction";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control":"private, no-store", "X-Robots-Tag":"noindex" };
export async function GET(request: Request) {
  if (!contributionPointsPreviewEnabled()) return new Response(null,{status:404,headers});
  const data = await readPublicReconstruction(new URL(request.url).search);
  if (data === "invalid") return new Response(null,{status:400,headers});
  if (!data) return Response.json({status:"unavailable"},{status:503,headers});
  return Response.json(data,{headers});
}
