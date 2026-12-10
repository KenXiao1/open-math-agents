import { contributionPointsPreviewEnabled } from "@/lib/contribution-points-preview";
import { scopeKey, cursorShape, type Scope } from "@/lib/native-recognition/contract";
import { readPublicRecognition } from "@/lib/native-recognition/public-view";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex" };

export async function GET(request: Request) {
  if (!contributionPointsPreviewEnabled()) return new Response(null, { status: 404, headers });
  const { searchParams } = new URL(request.url);
  const scope = searchParams.get("scope") as Scope | null;
  const key = searchParams.get("key") ?? "";
  const cursor = searchParams.get("cursor");
  if (!scope || !Object.hasOwn(scopeKey, scope) || !scopeKey[scope].test(key) ||
    (cursor !== null && !cursorShape.test(cursor)) ||
    [...searchParams.keys()].some((name) => !["scope", "key", "cursor"].includes(name) || searchParams.getAll(name).length !== 1)) {
    return Response.json({ status: "unavailable" }, { status: 400, headers });
  }
  return Response.json(await readPublicRecognition(scope, key, cursor), { headers });
}
