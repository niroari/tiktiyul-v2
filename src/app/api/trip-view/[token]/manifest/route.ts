import type { NextRequest } from "next/server";
import appManifest from "@/app/manifest";

/** Same app identity, but "add to home screen" opens the teacher's link instead of the login page. */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const url = `/teacher/${encodeURIComponent(token)}`;
  return Response.json(
    { ...appManifest(), name: "הטיול שלי", short_name: "הטיול שלי", id: url, start_url: url, scope: url },
    { headers: { "Content-Type": "application/manifest+json" } }
  );
}
