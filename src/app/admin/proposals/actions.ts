"use server";

/**
 * Server Actions for the Proposals pages.
 * Every action checks that an administrator is signed in.
 */

import { redirect } from "next/navigation";
import { Temporal } from "temporal-polyfill";
import { db } from "@/prisma/db";
import { requireAdmin } from "@/lib/auth/dal";
import { logChange } from "@/lib/history";
import { SECTIONS, SECTION_SHORT, type Section } from "@/lib/proposals";

export type ProposalFormState = { error?: string } | undefined;

const REQUIRED = [
  ["department", "Department"],
  ["title", "Title"],
  ["occupantName", "Proposed Occupant"],
  ["tenureTrack", "Tenure/ Non-Tenure Track"],
  ["proposedOffice", "Proposed Office"],
  ["officeType", "Office Type"],
] as const;

/** Create (no id) or update (with id) one proposal row. */
export async function saveProposal(
  _prev: ProposalFormState,
  formData: FormData
): Promise<ProposalFormState> {
  await requireAdmin();

  const text = (name: string) => String(formData.get(name) ?? "").trim();
  const optionalId = (name: string) => {
    const value = Number(formData.get(name));
    return Number.isInteger(value) && value > 0 ? value : null;
  };

  const section = text("section") as Section;
  if (!SECTIONS.includes(section)) return { error: "Choose a section." };

  for (const [field, label] of REQUIRED) {
    if (!text(field)) return { error: `${label} is required.` };
  }

  const data = {
    section,
    department: text("department"),
    title: text("title"),
    occupantName: text("occupantName"),
    tenureTrack: text("tenureTrack"),
    proposedOffice: text("proposedOffice"),
    officeType: text("officeType"),
    previousOccupant: text("previousOccupant") || "Vacant / Unknown Previous Occ",
    occupancyStatus: text("occupancyStatus") || "Currently Empty",
    otherNotes: text("otherNotes") || null,
    facultyId: optionalId("facultyId"),
    officeId: optionalId("officeId"),
  };

  const id = optionalId("id");
  let rowId: number;

  if (id) {
    const existing = await db.orm.public.ProposalItem.where({ id }).first();
    if (!existing) return { error: "This row no longer exists." };
    await db.orm.public.ProposalItem.where({ id }).update(data);
    rowId = id;
    await logChange({
      action: "Edited proposal row",
      entity: "Allocation",
      entityId: id,
      details: `${SECTION_SHORT[section]}: ${data.occupantName} → ${data.proposedOffice}`,
    });
  } else {
    const me = await requireAdmin();
    const row = await db.orm.public.ProposalItem.create({ ...data, createdBy: me.name });
    rowId = row.id;
    await logChange({
      action: "Added proposal row",
      entity: "Allocation",
      entityId: row.id,
      details: `${SECTION_SHORT[section]}: ${data.occupantName} → ${data.proposedOffice}`,
    });
  }

  redirect(`/admin/proposals?saved=${rowId}#row-${rowId}`);
}

/** The Dean approved this row: mark it (it turns yellow in the spreadsheet). */
export async function approveProposal(formData: FormData) {
  const me = await requireAdmin();
  const id = Number(formData.get("id"));
  const row = await db.orm.public.ProposalItem.where({ id }).first();
  if (!row) redirect("/admin/proposals");

  await db.orm.public.ProposalItem.where({ id }).update({
    status: "APPROVED",
    approvedAt: Temporal.Now.plainDateTimeISO(),
    approvedBy: me.name,
  });
  await logChange({
    action: "Proposal approved",
    entity: "Allocation",
    entityId: id,
    details: `${row.occupantName} → ${row.proposedOffice} (${SECTION_SHORT[row.section as Section]})`,
  });

  redirect(`/admin/proposals?approved=${id}#row-${id}`);
}

/** Undo a mistaken approval. */
export async function unapproveProposal(formData: FormData) {
  await requireAdmin();
  const id = Number(formData.get("id"));
  const row = await db.orm.public.ProposalItem.where({ id }).first();
  if (!row) redirect("/admin/proposals");

  await db.orm.public.ProposalItem.where({ id }).update({
    status: "PENDING",
    approvedAt: null,
    approvedBy: null,
  });
  await logChange({
    action: "Undid proposal approval",
    entity: "Allocation",
    entityId: id,
    details: `${row.occupantName} → ${row.proposedOffice}`,
  });

  redirect(`/admin/proposals#row-${id}`);
}

export async function deleteProposal(formData: FormData) {
  await requireAdmin();
  const id = Number(formData.get("id"));
  const row = await db.orm.public.ProposalItem.where({ id }).first();
  if (!row) redirect("/admin/proposals");

  await db.orm.public.ProposalItem.where({ id }).delete();
  await logChange({
    action: "Deleted proposal row",
    entity: "Allocation",
    entityId: id,
    details: `${row.occupantName} → ${row.proposedOffice} (${SECTION_SHORT[row.section as Section]})`,
  });

  redirect("/admin/proposals");
}

/**
 * Make an approved row real: move the faculty member into the proposed
 * office (ending their current assignment, if any).
 */
export async function applyProposal(formData: FormData) {
  await requireAdmin();
  const id = Number(formData.get("id"));
  const row = await db.orm.public.ProposalItem.where({ id }).first();
  if (!row || row.status !== "APPROVED" || !row.facultyId || !row.officeId) {
    redirect(`/admin/proposals#row-${id}`);
  }

  const member = await db.orm.public.Faculty.where({ id: row.facultyId }).first();
  const office = await db.orm.public.Office.where({ id: row.officeId }).first();
  if (!member || !office) redirect(`/admin/proposals?error=missing#row-${id}`);

  const current = await db.orm.public.Allocation.where({ facultyId: member.id, endedAt: null }).first();
  if (current?.officeId === office.id) {
    await db.orm.public.ProposalItem.where({ id }).update({ appliedAt: Temporal.Now.plainDateTimeISO() });
    redirect(`/admin/proposals#row-${id}`);
  }

  // The office must have room: the previous occupant has to be moved out first.
  const inOffice = await db.orm.public.Allocation.where({ officeId: office.id, endedAt: null }).all();
  if (inOffice.length >= office.capacity) {
    redirect(`/admin/proposals?error=full&row=${id}#row-${id}`);
  }

  const now = Temporal.Now.plainDateTimeISO();
  if (current) {
    await db.orm.public.Allocation.where({ id: current.id }).update({ endedAt: now });
  }
  await db.orm.public.Allocation.create({ facultyId: member.id, officeId: office.id });
  await db.orm.public.ProposalItem.where({ id }).update({ appliedAt: now });

  await logChange({
    action: current ? "Moved office (approved proposal)" : "Assigned office (approved proposal)",
    entity: "Allocation",
    entityId: member.id,
    details: `${member.firstName} ${member.lastName} → ${office.building}-${office.roomNumber}`,
  });

  redirect(`/admin/proposals?applied=${id}#row-${id}`);
}
