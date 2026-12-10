import "server-only";
import { env } from "cloudflare:workers";

export function contributionPointsPreviewEnabled() {
  return (env as unknown as { CONTRIBUTION_POINTS_PREVIEW?: string }).CONTRIBUTION_POINTS_PREVIEW === "1";
}
