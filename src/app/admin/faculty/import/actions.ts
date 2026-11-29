"use server";

import { db } from "@/prisma/db";
import { logChange } from "@/lib/history";
import { extractFacultyPdf, type FacultyPdfDraft } from "@/lib/facultyPdf";

type ActionResult<T> = { ok: true; value: T } | { ok: false; error: string };

const FACULTY_RANKS = [
  "FULL",
  "ASSOCIATE",
  "ASSISTANT",
  "INSTRUCTIONAL_FULL",
  "INSTRUCTIONAL_ASSOCIATE",
  "INSTRUCTIONAL_ASSISTANT",
  "SENIOR_LECTURER",
  "LECTURER_INSTRUCTOR",
  "VISITING_INSTRUCTIONAL_ASSISTANT",
  "VISITING_LECTURER",
  "VISITING_ASSISTANT",
] as const;

const TENURE_STATUSES = ["TENURED", "TENURE_TRACK", "FIXED_TERM"] as const;
const MAX_FILE_SIZE = 4 * 1024 * 1024;

export async function previewFacultyPdf(
  formData: FormData,
): Promise<ActionResult<FacultyPdfDraft>> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Choose a PDF file first." };
  }
  if (!file.name.toLowerCase().endsWith(".pdf")) {
    return { ok: false, error: "Only PDF files are supported." };
  }
  if (file.size > MAX_FILE_SIZE) {
    return { ok: false, error: "The PDF must be 4 MB or smaller." };
  }

  try {
    const data = await file.arrayBuffer();
    if (new TextDecoder().decode(data.slice(0, 5)) !== "%PDF-") {
      return { ok: false, error: "The selected file is not a valid PDF." };
    }

    const departments = await db.orm.public.Department.all();
    const value = await extractFacultyPdf(data, departments);
    return { ok: true, value };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not read the PDF.",
    };
  }
}

export async function createFacultyFromPdf(
  formData: FormData,
): Promise<ActionResult<null>> {
  const firstName = String(formData.get("firstName") ?? "").trim();
  const lastName = String(formData.get("lastName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const departmentId = Number(formData.get("departmentId"));
  const facultyRank = String(formData.get("facultyRank") ?? "");
  const tenureStatus = String(formData.get("tenureStatus") ?? "");
  const otherNotes = String(formData.get("otherNotes") ?? "").trim();

  if (!firstName || !lastName) {
    return { ok: false, error: "First and last name are required." };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Enter a valid email address." };
  }
  if (!FACULTY_RANKS.includes(facultyRank as (typeof FACULTY_RANKS)[number])) {
    return { ok: false, error: "Select a faculty rank." };
  }
  if (!TENURE_STATUSES.includes(tenureStatus as (typeof TENURE_STATUSES)[number])) {
    return { ok: false, error: "Select a tenure status." };
  }

  try {
    const departments = await db.orm.public.Department.all();
    if (!departments.some((department) => department.id === departmentId)) {
      return { ok: false, error: "Select a valid department." };
    }

    const member = await db.orm.public.Faculty.create({
      firstName,
      lastName,
      email: email || null,
      departmentId,
      facultyRank: facultyRank as (typeof FACULTY_RANKS)[number],
      tenureStatus: tenureStatus as (typeof TENURE_STATUSES)[number],
      otherNotes: otherNotes || null,
    });

    await logChange({
      action: "Imported faculty from PDF",
      entity: "Faculty",
      entityId: member.id,
      details: `${firstName} ${lastName}`,
    });

    return { ok: true, value: null };
  } catch {
    return {
      ok: false,
      error: "Could not create this faculty profile. The email may already be in use.",
    };
  }
}