"use server";

/**
 * Server Actions for Upload Document (PDF).
 *
 * readDocument only reads; the other three change the database, and each
 * one is called only after the administrator confirmed on the page.
 */

import { db } from "@/prisma/db";
import { requireAdmin } from "@/lib/auth/dal";
import { logChange } from "@/lib/history";
import { RANK_LABELS, TENURE_LABELS } from "@/lib/labels";
import {
  analyzeDocument,
  matchFaculty,
  readPdfLines,
  type ExtractedDocument,
  type NameMatch,
} from "@/lib/documents";

const MAX_FILE_SIZE = 4 * 1024 * 1024;
const RANKS = Object.keys(RANK_LABELS);
const TENURES = Object.keys(TENURE_LABELS);

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export type PersonSummary = {
  id: number;
  name: string;
  rank: string;
  facultyRank: string;
  tenure: string;
  tenureStatus: string;
  department: string;
  office: string | null;
  match?: NameMatch;
};

export type ReadResult = {
  fileName: string;
  doc: ExtractedDocument;
  matches: PersonSummary[];
  everyone: { id: number; label: string }[];
};

async function summaries() {
  const [faculty, departments, allocations, offices] = await Promise.all([
    db.orm.public.Faculty.orderBy((f) => f.lastName.asc()).all(),
    db.orm.public.Department.all(),
    db.orm.public.Allocation.where({ endedAt: null }).all(),
    db.orm.public.Office.all(),
  ]);
  const summary = (f: (typeof faculty)[number]): PersonSummary => {
    const allocation = allocations.find((a) => a.facultyId === f.id);
    const office = allocation ? offices.find((o) => o.id === allocation.officeId) : undefined;
    return {
      id: f.id,
      name: `${f.firstName} ${f.lastName}`,
      rank: RANK_LABELS[f.facultyRank] ?? f.facultyRank,
      facultyRank: f.facultyRank,
      tenure: TENURE_LABELS[f.tenureStatus] ?? f.tenureStatus,
      tenureStatus: f.tenureStatus,
      department: departments.find((d) => d.id === f.departmentId)?.name ?? "",
      office: office ? `${office.building} ${office.roomNumber}` : null,
    };
  };
  return { faculty, summary };
}

/** Read the PDF, recognize it and look the person up. Saves nothing. */
export async function readDocument(formData: FormData): Promise<Result<ReadResult>> {
  await requireAdmin();

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a PDF file first." };
  if (!file.name.toLowerCase().endsWith(".pdf")) return { ok: false, error: "Only PDF files are supported." };
  if (file.size > MAX_FILE_SIZE) return { ok: false, error: "The PDF must be 4 MB or smaller." };

  try {
    const data = await file.arrayBuffer();
    if (new TextDecoder().decode(data.slice(0, 5)) !== "%PDF-") {
      return { ok: false, error: "The selected file is not a valid PDF." };
    }
    const departments = await db.orm.public.Department.all();
    const doc = analyzeDocument(await readPdfLines(data), departments);
    const { faculty, summary } = await summaries();

    return {
      ok: true,
      value: {
        fileName: file.name,
        doc,
        matches: matchFaculty(faculty, doc.firstName, doc.lastName).map(({ person, match }) => ({
          ...summary(person),
          match,
        })),
        everyone: faculty.map((f) => ({ id: f.id, label: `${f.lastName}, ${f.firstName}` })),
      },
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not read the PDF." };
  }
}

/** Look up one person (when the administrator picks someone by hand). */
export async function lookUpFaculty(facultyId: number): Promise<PersonSummary | null> {
  await requireAdmin();
  const { faculty, summary } = await summaries();
  const person = faculty.find((f) => f.id === facultyId);
  return person ? summary(person) : null;
}

/** Offer letter: add the new faculty member. */
export async function addFromOffer(formData: FormData): Promise<Result<{ id: number; name: string }>> {
  await requireAdmin();
  const text = (name: string) => String(formData.get(name) ?? "").trim();

  const firstName = text("firstName");
  const lastName = text("lastName");
  const email = text("email").toLowerCase();
  const departmentId = Number(formData.get("departmentId"));
  const facultyRank = text("facultyRank");
  const tenureStatus = text("tenureStatus");
  const otherNotes = text("otherNotes");

  if (!firstName || !lastName) return { ok: false, error: "First and last name are required." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Enter a valid email address." };
  if (!RANKS.includes(facultyRank)) return { ok: false, error: "Select a faculty rank." };
  if (!TENURES.includes(tenureStatus)) return { ok: false, error: "Select a tenure status." };
  if (!(await db.orm.public.Department.where({ id: departmentId }).first())) {
    return { ok: false, error: "Select a department." };
  }
  if (email && (await db.orm.public.Faculty.where({ email }).first())) {
    return { ok: false, error: "Another faculty member already uses this email." };
  }

  const member = await db.orm.public.Faculty.create({
    firstName,
    lastName,
    email: email || null,
    departmentId,
    facultyRank: facultyRank as never,
    tenureStatus: tenureStatus as never,
    otherNotes: otherNotes || null,
  });
  await logChange({
    action: "Added faculty from offer letter",
    entity: "Faculty",
    entityId: member.id,
    details: `${firstName} ${lastName} — ${RANK_LABELS[facultyRank]}, ${TENURE_LABELS[tenureStatus]}`,
  });

  return { ok: true, value: { id: member.id, name: `${firstName} ${lastName}` } };
}

/** Promotion letter: change rank (and tenure). */
export async function applyPromotion(formData: FormData): Promise<Result<{ from: string; to: string }>> {
  await requireAdmin();
  const facultyId = Number(formData.get("facultyId"));
  const facultyRank = String(formData.get("facultyRank") ?? "");
  const tenureStatus = String(formData.get("tenureStatus") ?? "");
  const effective = String(formData.get("effectiveDate") ?? "").trim();

  const member = await db.orm.public.Faculty.where({ id: facultyId }).first();
  if (!member) return { ok: false, error: "Choose the faculty member first." };
  if (!RANKS.includes(facultyRank)) return { ok: false, error: "Select the new rank." };
  if (!TENURES.includes(tenureStatus)) return { ok: false, error: "Select the tenure status." };

  const from = `${RANK_LABELS[member.facultyRank]} (${TENURE_LABELS[member.tenureStatus]})`;
  const to = `${RANK_LABELS[facultyRank]} (${TENURE_LABELS[tenureStatus]})`;

  await db.orm.public.Faculty.where({ id: facultyId }).update({
    facultyRank: facultyRank as never,
    tenureStatus: tenureStatus as never,
  });
  await logChange({
    action: "Promotion from letter",
    entity: "Faculty",
    entityId: facultyId,
    details: `${member.firstName} ${member.lastName}: ${from} → ${to}${effective ? `, effective ${effective}` : ""}`,
  });

  return { ok: true, value: { from, to } };
}

/** Resignation: remove the faculty member and free their office. */
export async function removeFromResignation(formData: FormData): Promise<Result<{ name: string; office: string | null }>> {
  await requireAdmin();
  const facultyId = Number(formData.get("facultyId"));
  const lastDay = String(formData.get("effectiveDate") ?? "").trim();

  const member = await db.orm.public.Faculty.where({ id: facultyId }).first();
  if (!member) return { ok: false, error: "Choose the faculty member first." };

  const active = await db.orm.public.Allocation.where({ facultyId, endedAt: null }).first();
  const office = active ? await db.orm.public.Office.where({ id: active.officeId }).first() : null;
  const officeLabel = office ? `${office.building} ${office.roomNumber}` : null;

  // Same as "Delete Faculty" on the dashboard: assignments first, then the person.
  await db.orm.public.Allocation.where({ facultyId }).deleteAndCount();
  await db.orm.public.Faculty.where({ id: facultyId }).delete();

  await logChange({
    action: "Removed faculty (resignation)",
    entity: "Faculty",
    entityId: facultyId,
    details: `${member.firstName} ${member.lastName}${lastDay ? `, last day ${lastDay}` : ""}${officeLabel ? `; ${officeLabel} is now free` : ""}`,
  });

  return { ok: true, value: { name: `${member.firstName} ${member.lastName}`, office: officeLabel } };
}
