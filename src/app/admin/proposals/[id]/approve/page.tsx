/**
 * Confirm Dean approval  (/admin/proposals/[id]/approve)
 *
 * A separate confirmation step so a row is never marked approved by a
 * misclick. After confirming, the row turns yellow in the spreadsheet.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/prisma/db";
import { requireAdmin } from "@/lib/auth/dal";
import { COLUMNS, SECTION_TITLES, type Section } from "@/lib/proposals";
import { Button, ButtonLink, Card } from "@/components/ui";
import { PageShell } from "@/components/layout";
import { approveProposal } from "../../actions";

export const metadata: Metadata = { title: "Approve proposal?" };

export default async function ApproveProposalPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const id = Number((await params).id);
  const row = await db.orm.public.ProposalItem.where({ id }).first();
  if (!row) notFound();

  const values = [
    row.department,
    row.title,
    row.occupantName,
    row.tenureTrack,
    row.proposedOffice,
    row.officeType,
    row.previousOccupant,
    row.occupancyStatus,
    row.otherNotes ?? "",
  ];

  return (
    <PageShell
      eyebrow="Admin · Proposals"
      title="Mark as approved?"
      description="Confirm only if this proposal was approved. It turns green here and is highlighted in yellow in the spreadsheet."
    >
      <Card className="mx-auto max-w-3xl p-7 sm:p-10">
        <p className="text-sm/6 text-gray-500">{SECTION_TITLES[row.section as Section]}</p>
        <p className="mt-1 text-2xl font-medium tracking-tight text-gray-950">
          {row.occupantName} → {row.proposedOffice}
        </p>
        <dl className="mt-6 grid gap-x-6 gap-y-3 text-sm/6 sm:grid-cols-2">
          {COLUMNS.map((label, index) =>
            values[index] ? (
              <div key={label}>
                <dt className="text-gray-500">{label}</dt>
                <dd className="text-gray-950">{values[index]}</dd>
              </div>
            ) : null
          )}
        </dl>

        {row.status === "APPROVED" ? (
          <p className="mt-8 rounded-lg bg-emerald-50 px-4 py-3 text-sm/6 text-emerald-700 ring-1 ring-emerald-600/20">
            This row is already approved.
          </p>
        ) : (
          <form action={approveProposal} className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <input type="hidden" name="id" value={row.id} />
            <ButtonLink href={`/admin/proposals#row-${row.id}`} variant="outline">
              Cancel
            </ButtonLink>
            <Button type="submit">Yes, it was approved</Button>
          </form>
        )}
      </Card>
    </PageShell>
  );
}
