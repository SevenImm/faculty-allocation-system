/**
 * Add a proposal row  (/admin/proposals/new)
 *
 * Can be opened prefilled from other pages, e.g.
 *   ?section=NEW_HIRE&facultyId=12&officeId=40   (from Recommendations)
 *   ?section=ONGOING_SEARCH&rank=ASSISTANT&departmentId=3
 *   ?section=PROMOTION_TRANSFER&facultyId=10&notes=Promoted...   (from a PDF)
 */

import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/dal";
import { DEPARTMENT_CODES, departmentCode } from "@/lib/departments";
import { SECTIONS, tenureText, titleText, type Section } from "@/lib/proposals";
import { Card } from "@/components/ui";
import { PageShell } from "@/components/layout";
import { ProposalForm } from "../ProposalForm";
import { loadFormOptions } from "../formOptions";

export const metadata: Metadata = { title: "Add proposal row" };

export default async function NewProposalPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireAdmin();
  const q = await searchParams;
  const { facultyOptions, officeOptions, departments } = await loadFormOptions();

  const section: Section = SECTIONS.includes(q.section as Section) ? (q.section as Section) : "NEW_HIRE";
  const person = facultyOptions.find((f) => String(f.id) === q.facultyId);
  const office = officeOptions.find((o) => String(o.id) === q.officeId);
  const department = departments.find((d) => String(d.id) === q.departmentId);

  const others = office ? office.occupants.filter((o) => o.facultyId !== person?.id) : [];

  const initial = {
    section,
    facultyId: person ? String(person.id) : "",
    occupantName: person?.occupantName ?? q.occupant ?? (section === "ONGOING_SEARCH" ? "In Progress" : ""),
    department: person?.department ?? (department ? departmentCode(department.name) : ""),
    title: q.title ?? person?.title ?? titleText(q.rank),
    tenureTrack: person?.tenureTrack ?? tenureText(q.tenure),
    officeId: office ? String(office.id) : "",
    proposedOffice: office?.label ?? "",
    officeType: office?.officeType ?? "",
    previousOccupant: office
      ? others.length
        ? others.map((o) => `${o.lastName}, ${o.firstName}`).join(" / ")
        : "Vacant / Unknown Previous Occ"
      : "",
    occupancyStatus: office
      ? others.length
        ? `Currently ${others.map((o) => `${o.firstName} ${o.lastName}`).join(" and ")}'s Office`
        : "Currently Empty"
      : "",
    otherNotes: q.notes ?? "",
  };

  return (
    <PageShell
      eyebrow="Admin · Proposals"
      title="Add a proposal row"
      description="One row of the proposal spreadsheet. Pick (or type) the person and the office to fill it in, then adjust the wording if needed."
    >
      <Card className="p-6 sm:p-8">
        <ProposalForm
          initial={initial}
          faculty={facultyOptions}
          offices={officeOptions}
          departmentCodes={DEPARTMENT_CODES}
        />
      </Card>
    </PageShell>
  );
}
