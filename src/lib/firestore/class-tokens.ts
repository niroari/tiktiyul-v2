import { authedFetch } from "@/lib/authed-fetch";
import type { ClassLink, ClassLinkKind } from "@/lib/types";

// Teacher links that propose changes. Created and listed through the server only:
// the token collections are closed to clients.

export async function createClassLink(tripId: string, kind: ClassLinkKind, className: string): Promise<void> {
  await authedFetch(`/api/trips/${tripId}/class-links`, { kind, class: className });
}

/** Newest first, so a regenerated link replaces the previous one in the UI. */
export async function listClassLinks(tripId: string, kind: ClassLinkKind): Promise<ClassLink[]> {
  const { links } = await authedFetch<{ links: ClassLink[] }>(`/api/trips/${tripId}/class-links?kind=${kind}`);
  return links;
}
