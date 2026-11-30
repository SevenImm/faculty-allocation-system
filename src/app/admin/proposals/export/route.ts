/**
 * GET /admin/proposals/export downloads the proposal spreadsheet in the
 * client's "COAS Approved Faculty Office Spaces" format. It is built from
 * the current rows every time, so it is always up to date.
 */

import { exportProposals } from "@/lib/proposals";
import { requireAdmin } from "@/lib/auth/dal";

export async function GET() {
  await requireAdmin();

  const file = await exportProposals();
  const date = new Date().toISOString().slice(0, 10);

  return new Response(file, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="COAS_Proposed_Faculty_Office_Spaces_${date}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
