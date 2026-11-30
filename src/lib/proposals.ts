/**
 * Office proposals, in Ms. Cremar's spreadsheet format
 * ("COAS Approved Faculty Office Spaces").
 *
 * The sheet has three sections, each with the same 9 columns:
 *   Department | Title | Proposed Occupant | Tenure/ Non-Tenure Track |
 *   Proposed Office | Office Type | Previous Occupant | Status | Other Notes
 *
 * Approved rows are highlighted yellow (as in the original sheet).
 */

import ExcelJS from "exceljs";
import { Temporal } from "temporal-polyfill";
import { db } from "@/prisma/db";
import { RANK_LABELS } from "@/lib/labels";

export const SECTIONS = ["NEW_HIRE", "PROMOTION_TRANSFER", "ONGOING_SEARCH"] as const;
export type Section = (typeof SECTIONS)[number];

/** Section titles exactly as they appear in the client's spreadsheet. */
export const SECTION_TITLES: Record<Section, string> = {
  NEW_HIRE: "New Faculty Hires",
  PROMOTION_TRANSFER: "Proposed Offices for Existing Faculty (Promotions / Transfers)",
  ONGOING_SEARCH: "Proposed Offices for Ongoing Faculty Searches",
};

/** Short names for buttons and tabs. */
export const SECTION_SHORT: Record<Section, string> = {
  NEW_HIRE: "New Faculty Hires",
  PROMOTION_TRANSFER: "Promotions / Transfers",
  ONGOING_SEARCH: "Ongoing Faculty Searches",
};

export const COLUMNS = [
  "Department",
  "Title",
  "Proposed Occupant",
  "Tenure/ Non-Tenure Track",
  "Proposed Office",
  "Office Type",
  "Previous Occupant",
  "Status",
  "Other Notes",
] as const;

export const TENURE_TRACK_OPTIONS = ["Tenure Track", "Non-Tenure Track", "Tenured", "Staff"];
export const OFFICE_TYPE_OPTIONS = ["Window", "No Window", "Cubicle"];

// ---------------------------------------------------------------------------
// Helpers to fill a row in from the database
// ---------------------------------------------------------------------------

/** TENURE_TRACK -> "Tenure Track", FIXED_TERM -> "Non-Tenure Track" */
export function tenureText(tenure: string | null | undefined): string {
  if (tenure === "TENURED") return "Tenured";
  if (tenure === "TENURE_TRACK") return "Tenure Track";
  if (tenure === "FIXED_TERM") return "Non-Tenure Track";
  return "";
}

/** Rank code -> "Assistant Professor" (the Title column; add "of ..." by hand). */
export function titleText(rank: string | null | undefined): string {
  return rank ? (RANK_LABELS[rank] ?? rank).replace("Lecturer / Instructor", "Lecturer") : "";
}

/** Office -> "Window" / "No Window" / "Cubicle" */
export function officeTypeText(office: { spaceType: string; hasWindow: boolean }): string {
  if (office.spaceType === "CUBICLE") return "Cubicle";
  return office.hasWindow ? "Window" : "No Window";
}

/** "AIC" + "319" -> "AIC 319" */
export function officeLabel(office: { building: string; roomNumber: string }): string {
  return `${office.building} ${office.roomNumber}`;
}

/** { firstName: "Brian", lastName: "Mercado" } -> "Mercado, Brian" */
export function sheetName(person: { firstName: string; lastName: string }): string {
  return `${person.lastName}, ${person.firstName}`;
}

/**
 * Previous occupant and Status columns for an office, from who is in it
 * right now (ignoring the person who is moving in).
 */
export function occupancyText(
  occupants: { firstName: string; lastName: string }[]
): { previousOccupant: string; occupancyStatus: string } {
  if (occupants.length === 0) {
    return { previousOccupant: "Vacant / Unknown Previous Occ", occupancyStatus: "Currently Empty" };
  }
  const names = occupants.map(sheetName).join(" / ");
  const owners = occupants.map((o) => `${o.firstName} ${o.lastName}`).join(" and ");
  return {
    previousOccupant: names,
    occupancyStatus: `Currently ${owners}'s Office`,
  };
}

// ---------------------------------------------------------------------------
// Export in the client's format
// ---------------------------------------------------------------------------

const MAROON = "FF800000";
const YELLOW = "FFFFFF00";
const WIDTHS = [21, 60, 34, 25, 18, 17, 36, 44, 60];

export async function exportProposals(): Promise<ArrayBuffer> {
  const items = await db.orm.public.ProposalItem.orderBy((p) => p.id.asc()).all();

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Sheet1", {
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  WIDTHS.forEach((width, index) => (sheet.getColumn(index + 1).width = width));

  const font = { name: "Times New Roman", size: 15 };
  const thin = { style: "thin" as const };
  const medium = { style: "medium" as const };

  for (const [index, section] of SECTIONS.entries()) {
    if (index > 0) {
      // Blank rows between sections, like the original.
      sheet.addRow([]);
      sheet.addRow([]);
    }

    // Section title, merged across the 9 columns.
    const titleRow = sheet.addRow([` ${SECTION_TITLES[section]}`]);
    sheet.mergeCells(titleRow.number, 1, titleRow.number, COLUMNS.length);
    titleRow.height = 22;
    const titleCell = titleRow.getCell(1);
    titleCell.font = { ...font, bold: true, color: { argb: "FFFFFFFF" } };
    titleCell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: MAROON } };
    titleCell.border = { top: medium, left: medium, bottom: medium, right: medium };

    // Column headers.
    const header = sheet.addRow([...COLUMNS]);
    header.height = 39;
    header.eachCell((cell) => {
      cell.font = { ...font, bold: true, color: { argb: "FFFFFFFF" } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: MAROON } };
      cell.border = { top: medium, left: medium, bottom: medium, right: medium };
    });

    // Rows: pending first, then the approved (yellow) ones underneath.
    const rows = items
      .filter((item) => item.section === section)
      .sort((a, b) => (a.status === b.status ? 0 : a.status === "PENDING" ? -1 : 1));

    for (const item of rows) {
      const row = sheet.addRow([
        item.department,
        item.title,
        item.occupantName,
        item.tenureTrack,
        item.proposedOffice,
        item.officeType,
        item.previousOccupant,
        item.occupancyStatus,
        item.otherNotes ?? "",
      ]);
      for (let col = 1; col <= COLUMNS.length; col++) {
        const cell = row.getCell(col);
        cell.font = font;
        cell.alignment = { vertical: "middle", wrapText: true };
        cell.border = { top: thin, left: thin, bottom: thin, right: thin };
        if (item.status === "APPROVED") {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: YELLOW } };
        }
      }
    }
  }

  // Footer so an old copy is never mistaken for the current one.
  sheet.addRow([]);
  const approved = items.filter((i) => i.status === "APPROVED").length;
  const note = sheet.addRow([
    `Generated ${new Date().toLocaleString("en-US", { timeZone: "America/Chicago" })} · ${items.length} rows · ${approved} approved (highlighted in yellow)`,
  ]);
  note.getCell(1).font = { ...font, size: 11, italic: true };

  return (await workbook.xlsx.writeBuffer()) as ArrayBuffer;
}

// ---------------------------------------------------------------------------
// Import: read a proposal spreadsheet back (two-way)
// ---------------------------------------------------------------------------

export type SheetRow = {
  section: Section;
  approved: boolean; // the row is highlighted yellow
  department: string;
  title: string;
  occupantName: string;
  tenureTrack: string;
  proposedOffice: string;
  officeType: string;
  previousOccupant: string;
  occupancyStatus: string;
  otherNotes: string;
};

const cellText = (value: ExcelJS.CellValue): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "object" && "richText" in value) return value.richText.map((r) => r.text).join("").trim();
  if (typeof value === "object" && "result" in value) return String(value.result ?? "").trim();
  return String(value).trim();
};

const squash = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();

/** A yellow fill (FFFF00, or close to it) marks an approved row. */
function isYellow(cell: ExcelJS.Cell): boolean {
  const fill = cell.fill;
  if (!fill || fill.type !== "pattern" || fill.pattern !== "solid") return false;
  const argb = (fill.fgColor?.argb ?? "").toUpperCase();
  if (!argb) return false;
  const [r, g, b] = [argb.slice(-6, -4), argb.slice(-4, -2), argb.slice(-2)].map((h) => parseInt(h, 16));
  return r > 200 && g > 200 && b < 120;
}

/** Read a sheet in the "Approved Faculty Office Spaces" format. */
export async function parseProposalSheet(data: ArrayBuffer): Promise<SheetRow[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(data);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("The file has no sheets.");

  const titles = SECTIONS.map((s) => [s, squash(SECTION_TITLES[s])] as const);
  const rows: SheetRow[] = [];
  let section: Section | null = null;
  let sawHeader = false;

  sheet.eachRow((row) => {
    const values = Array.from({ length: COLUMNS.length }, (_, i) => cellText(row.getCell(i + 1).value));
    const first = squash(values[0]);
    if (!values.some(Boolean)) return;

    // Section title row, e.g. " New Faculty Hires"
    const title = titles.find(([, t]) => first === t || (first.length > 10 && t.startsWith(first)) || first.startsWith(t));
    // (merged title cells repeat the same text in every column, so ignore those)
    if (title && values.slice(1).every((v) => !v || v === values[0])) {
      section = title[0];
      return;
    }
    // Column header row
    if (first === "department" && squash(values[2]).startsWith("proposed occupant")) {
      sawHeader = true;
      return;
    }
    if (!section || first.startsWith("generated ")) return;

    rows.push({
      section,
      approved: isYellow(row.getCell(1)) || isYellow(row.getCell(3)),
      department: values[0],
      title: values[1],
      occupantName: values[2],
      tenureTrack: values[3],
      proposedOffice: values[4],
      officeType: values[5],
      previousOccupant: values[6],
      occupancyStatus: values[7],
      otherNotes: values[8],
    });
  });

  if (!sawHeader) {
    throw new Error(
      `This doesn't look like a proposal spreadsheet. It needs the section titles (e.g. "${SECTION_TITLES.NEW_HIRE}") and the column headers ${COLUMNS.join(", ")}.`
    );
  }
  return rows;
}

const rowKey = (r: { section: string; occupantName: string; proposedOffice: string }) =>
  `${r.section}|${squash(r.occupantName)}|${squash(r.proposedOffice).replace(/[-\s]+/g, " ")}`;

export type ProposalImportReport = {
  applied: boolean;
  inFile: number;
  toAdd: string[];
  toUpdate: string[];
  toRemove: string[];
  removed: boolean;
};

/**
 * Make the proposals match the file: add rows that are new, update rows
 * that changed (including approved = yellow), and - only when
 * removeMissing is set - delete rows that are no longer in the file.
 * A row is the same row when section + occupant + office match.
 */
export async function importProposalSheet(
  rows: SheetRow[],
  { apply, removeMissing, actor }: { apply: boolean; removeMissing: boolean; actor: string }
): Promise<ProposalImportReport> {
  const [existing, faculty, offices] = await Promise.all([
    db.orm.public.ProposalItem.all(),
    db.orm.public.Faculty.all(),
    db.orm.public.Office.all(),
  ]);
  // Rows can repeat (e.g. two "In Progress" searches for the same office),
  // so each key keeps a list and every file row takes the next unused one.
  const byKey = new Map<string, typeof existing>();
  for (const item of existing) byKey.set(rowKey(item), [...(byKey.get(rowKey(item)) ?? []), item]);
  const seen = new Set<number>();
  const report: ProposalImportReport = {
    applied: apply,
    inFile: rows.length,
    toAdd: [],
    toUpdate: [],
    toRemove: [],
    removed: false,
  };

  const findFaculty = (name: string) =>
    faculty.find((f) => squash(`${f.lastName}, ${f.firstName}`) === squash(name))?.id ?? null;
  const findOffice = (label: string) => {
    const key = squash(label).replace(/[-\s]+/g, " ");
    return offices.find((o) => squash(`${o.building} ${o.roomNumber}`) === key)?.id ?? null;
  };
  const describe = (r: SheetRow) => `${SECTION_SHORT[r.section]}: ${r.occupantName || "(no name)"} → ${r.proposedOffice || "(no office)"}`;

  for (const row of rows) {
    const match = (byKey.get(rowKey(row)) ?? []).find((item) => !seen.has(item.id));
    const data = {
      section: row.section,
      department: row.department,
      title: row.title,
      occupantName: row.occupantName,
      tenureTrack: row.tenureTrack,
      proposedOffice: row.proposedOffice,
      officeType: row.officeType,
      previousOccupant: row.previousOccupant,
      occupancyStatus: row.occupancyStatus,
      otherNotes: row.otherNotes || null,
    };

    if (!match) {
      report.toAdd.push(`${describe(row)}${row.approved ? " (approved)" : ""}`);
      if (apply) {
        await db.orm.public.ProposalItem.create({
          ...data,
          status: row.approved ? "APPROVED" : "PENDING",
          approvedAt: row.approved ? Temporal.Now.plainDateTimeISO() : null,
          approvedBy: row.approved ? `${actor} (from spreadsheet)` : null,
          facultyId: findFaculty(row.occupantName),
          officeId: findOffice(row.proposedOffice),
          createdBy: `${actor} (from spreadsheet)`,
        });
      }
      continue;
    }

    seen.add(match.id);
    const changes: string[] = [];
    for (const [field, label] of [
      ["department", "Department"],
      ["title", "Title"],
      ["tenureTrack", "Tenure"],
      ["officeType", "Office Type"],
      ["previousOccupant", "Previous Occupant"],
      ["occupancyStatus", "Status"],
      ["otherNotes", "Other Notes"],
    ] as const) {
      if ((match[field] ?? "") !== (data[field] ?? "")) changes.push(label);
    }
    const nowApproved = row.approved && match.status !== "APPROVED";
    const nowPending = !row.approved && match.status === "APPROVED";
    if (nowApproved) changes.push("now approved");
    if (nowPending) changes.push("no longer approved");

    if (changes.length > 0) {
      report.toUpdate.push(`${describe(row)} — ${changes.join(", ")}`);
      if (apply) {
        await db.orm.public.ProposalItem.where({ id: match.id }).update({
          ...data,
          ...(nowApproved
            ? { status: "APPROVED", approvedAt: Temporal.Now.plainDateTimeISO(), approvedBy: `${actor} (from spreadsheet)` }
            : {}),
          ...(nowPending ? { status: "PENDING", approvedAt: null, approvedBy: null } : {}),
        });
      }
    }
  }

  const missing = existing.filter((item) => !seen.has(item.id));
  for (const item of missing) {
    report.toRemove.push(`${SECTION_SHORT[item.section as Section]}: ${item.occupantName} → ${item.proposedOffice}`);
  }
  if (apply && removeMissing && missing.length > 0) {
    for (const item of missing) await db.orm.public.ProposalItem.where({ id: item.id }).delete();
    report.removed = true;
  }

  return report;
}
