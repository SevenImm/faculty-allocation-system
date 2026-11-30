/** Edit a proposal row  (/admin/proposals/[id]/edit) */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/prisma/db";
import { requireAdmin } from "@/lib/auth/dal";
import { DEPARTMENT_CODES } from "@/lib/departments";
import { Card } from "@/components/ui";
import { PageShell } from "@/components/layout";
import { ProposalForm } from "../../ProposalForm";
import { loadFormOptions } from "../../formOptions";

export const metadata: Metadata = { title: "Edit proposal row" };

export default async function EditProposalPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const id = Number((await params).id);
  const row = await db.orm.public.ProposalItem.where({ id }).first();
  if (!row) notFound();

  const { facultyOptions, officeOptions } = await loadFormOptions();

  return (
    <PageShell
      eyebrow="Admin · Proposals"
      title="Edit proposal row"
      description={
        row.status === "APPROVED"
          ? "This row is already approved. Changes keep it approved; undo the approval first if it has to be reviewed again."
          : "Change any column of this row."
      }
    >
      <Card className="p-6 sm:p-8">
        <ProposalForm
          id={row.id}
          initial={{
            section: row.section,
            department: row.department,
            title: row.title,
            occupantName: row.occupantName,
            tenureTrack: row.tenureTrack,
            proposedOffice: row.proposedOffice,
            officeType: row.officeType,
            previousOccupant: row.previousOccupant,
            occupancyStatus: row.occupancyStatus,
            otherNotes: row.otherNotes ?? "",
            facultyId: row.facultyId ? String(row.facultyId) : "",
            officeId: row.officeId ? String(row.officeId) : "",
          }}
          faculty={facultyOptions}
          offices={officeOptions}
          departmentCodes={DEPARTMENT_CODES}
        />
      </Card>
    </PageShell>
  );
}
