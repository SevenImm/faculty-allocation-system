/**
 * GET /maps/PLG -> the PLG floor plan PDF, shown inside the browser
 * (it opens in the browser's PDF viewer, so it can be zoomed).
 * Signed-in users only.
 */

import { requireUser } from "@/lib/auth/dal";
import { readMap } from "@/lib/buildingMaps";

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  await requireUser();
  const { code } = await params;

  const file = await readMap(code);
  if (!file) return new Response("No map for this building yet.", { status: 404 });

  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${code.toUpperCase()}_Offices.pdf"`,
      "Cache-Control": "private, no-cache",
    },
  });
}
