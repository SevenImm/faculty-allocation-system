/**
 * Master Spreadsheet: import and export.
 *
 * Shared by:
 *   - the Import Spreadsheet page (/admin/import)
 *   - the Export Spreadsheet download (/admin/export)
 *   - the command-line script (scripts/import-spreadsheet.ts)
 *
 * The spreadsheet format is the client's "Current Faculty Office Spaces":
 * one row per occupant (or per vacant office) with these columns:
 *   Department | Faculty Rank | Faculty Name | Tenure Description |
 *   Office Location | Office Description | Other Notes
 *
 * Import only ADDS what is missing. Existing offices, faculty and active
 * allocations are reused, so uploading an updated spreadsheet never
 * creates duplicates.
 */

import ExcelJS from "exceljs";
import { db } from "@/prisma/db";

// ---------------------------------------------------------------------------
// Mappings between spreadsheet text and database values
// ---------------------------------------------------------------------------

// Short names used in the spreadsheet -> official COAS names (from seed.ts).
const DEPARTMENTS: Record<string, string> = {
  "Biology&Chemistry": "Department of Biology and Chemistry",
  "Fine&Performing Arts": "Department of Fine and Performing Arts",
  "Humanities": "Department of Humanities",
  "Mathematics & Physics": "Department of Mathematics and Physics",
  "Psychology & Communication": "Department of Psychology and Communication",
  "Social Sciences": "Department of Social Sciences",
  "Engineering": "School of Engineering",
  "School of First Yr Experiences": "School of First Year Experiences",
};

type Rank =
  | "FULL"
  | "ASSOCIATE"
  | "ASSISTANT"
  | "INSTRUCTIONAL_FULL"
  | "INSTRUCTIONAL_ASSOCIATE"
  | "INSTRUCTIONAL_ASSISTANT"
  | "SENIOR_LECTURER"
  | "LECTURER_INSTRUCTOR"
  | "VISITING_INSTRUCTIONAL_ASSISTANT"
  | "VISITING_LECTURER"
  | "VISITING_ASSISTANT";

const RANKS: Record<string, Rank> = {
  "Professor": "FULL",
  "Associate Professor": "ASSOCIATE",
  "Assistant Professor": "ASSISTANT",
  "Instructional Professor": "INSTRUCTIONAL_FULL",
  "Instructional Associate": "INSTRUCTIONAL_ASSOCIATE",
  "Instructional Assistant": "INSTRUCTIONAL_ASSISTANT",
  "Senior Lecturer": "SENIOR_LECTURER",
  "Lecturer": "LECTURER_INSTRUCTOR",
  "Visiting Instr. Assist. Prof.": "VISITING_INSTRUCTIONAL_ASSISTANT",
  "Visiting Lecturer": "VISITING_LECTURER",
  // Not in the client's ranking list yet; stored as-is so no one is lost.
  "Visiting Assistant Professor": "VISITING_ASSISTANT",
};

type Tenure = "TENURED" | "TENURE_TRACK" | "FIXED_TERM";

const TENURES: Record<string, Tenure> = {
  "Tenured": "TENURED",
  "On Tenure Track": "TENURE_TRACK",
  // Assumption: non-tenured faculty in this sheet are fixed-term
  // (instructional, lecturer and visiting ranks). Pending confirmation.
  "Not Tenured": "FIXED_TERM",
};

type SpaceType = "OFFICE" | "CUBICLE";

// "Office Description" column -> space type + window.
const DESCRIPTIONS: Record<string, { spaceType: SpaceType; hasWindow: boolean }> = {
  "Window": { spaceType: "OFFICE", hasWindow: true },
  "No Window": { spaceType: "OFFICE", hasWindow: false },
  "Cubicle": { spaceType: "CUBICLE", hasWindow: false },
  "Windowed Cubicle": { spaceType: "CUBICLE", hasWindow: true },
};

type Status = "AVAILABLE" | "RESERVED" | "UNAVAILABLE";

// Derive office status from the "Other Notes" column.
function statusFromNotes(notes: string): Status {
  const n = notes.toLowerCase();
  if (n.includes("do not assign")) return "UNAVAILABLE";
  if (n.includes("chair office") || n.includes("director office") || n.includes("office for the")) {
    return "RESERVED";
  }
  return "AVAILABLE";
}

// Look a cell up in one of the maps above, ignoring capitals and extra spaces.
function lookup<T>(map: Record<string, T>, value: string): T | undefined {
  if (value in map) return map[value];
  const key = headerKey(value);
  const found = Object.keys(map).find((k) => headerKey(k) === key);
  return found === undefined ? undefined : map[found];
}

// Reverse a mapping (database value -> spreadsheet text) for the export.
function reverse<T extends string>(map: Record<string, T>): Record<string, string> {
  return Object.fromEntries(Object.entries(map).map(([text, value]) => [value, text]));
}

const COLUMNS = [
  "Department", "Faculty Rank", "Faculty Name", "Tenure Description",
  "Office Location", "Office Description", "Other Notes",
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Read a cell as clean text ("-" and empty cells become "").
function text(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object" && "richText" in value) {
    return value.richText.map((part) => part.text).join("").trim();
  }
  const s = String(value).trim();
  return s === "-" ? "" : s;
}

// Header text -> the column name we use. Compared ignoring case and spaces.
const HEADER_ALIASES: Record<string, (typeof COLUMNS)[number]> = {
  department: "Department",
  "faculty rank": "Faculty Rank",
  rank: "Faculty Rank",
  "faculty name": "Faculty Name",
  name: "Faculty Name",
  "tenure description": "Tenure Description",
  tenure: "Tenure Description",
  "office location": "Office Location",
  office: "Office Location",
  "office description": "Office Description",
  "other notes": "Other Notes",
  notes: "Other Notes",
  "office notes": "Other Notes",
};

const headerKey = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();

/** Look in the first 10 rows for the one that has the column headers. */
function findHeaders(sheet: ExcelJS.Worksheet) {
  let best = { headers: {} as Record<string, number>, headerRow: 1 };
  for (let rowNumber = 1; rowNumber <= Math.min(10, sheet.rowCount); rowNumber++) {
    const headers: Record<string, number> = {};
    sheet.getRow(rowNumber).eachCell((cell, col) => {
      const name = HEADER_ALIASES[headerKey(text(cell.value))];
      if (name && !(name in headers)) headers[name] = col;
    });
    if (Object.keys(headers).length > Object.keys(best.headers).length) {
      best = { headers, headerRow: rowNumber };
    }
    if (Object.keys(headers).length === COLUMNS.length) break;
  }
  return best;
}

// "AIC-312" -> { building: "AIC", roomNumber: "312", floor: 3 }
function parseLocation(raw: string, warn: (msg: string) => void) {
  let value = raw;

  // "ACB2-332 (RELLIS Campus)" -> keep the room, report the campus note.
  const extra = value.match(/\(([^)]+)\)/);
  if (extra) {
    warn(`location "${raw}" includes "${extra[1]}", review manually`);
    value = value.replace(/\([^)]*\)/, "").trim();
  }

  value = value.toUpperCase().replace(/\s*-\s*/, "-").replace(/^([A-Z]+\d*?)\s+(\d)/, "$1-$2");
  const match = value.match(/^([A-Z]+\d*?)-?(\d+[A-Z]?)$/);
  if (!match) return null;

  const [, building, roomNumber] = match;
  if (!value.includes("-") && !/\s/.test(raw.trim())) {
    warn(`location "${raw}" has no dash, read as ${building}-${roomNumber}`);
  }

  // The first digit of the room number is the floor (312 -> 3).
  return { building, roomNumber, floor: Number(roomNumber[0]) };
}

// "Hood, Brittany J" -> { lastName: "Hood", firstName: "Brittany J" }
function parseName(raw: string) {
  const [lastName, firstName] = raw.split(",").map((part) => part.trim());
  if (!lastName || !firstName) return null;
  return { lastName, firstName };
}

// ---------------------------------------------------------------------------
// 1. Read the spreadsheet (nothing is saved yet)
// ---------------------------------------------------------------------------

type OfficeRow = {
  building: string;
  roomNumber: string;
  floor: number;
  spaceType: SpaceType;
  hasWindow: boolean;
  status: Status;
  notes: string | null;
  occupants: number;
  described: boolean; // false if the Office Description cell was empty/unknown
};

type FacultyRow = {
  firstName: string;
  lastName: string;
  departmentName: string;
  facultyRank: Rank;
  tenureStatus: Tenure;
  officeKey: string;
};

export type ParsedSpreadsheet = {
  offices: Map<string, OfficeRow>;
  faculty: FacultyRow[];
  warnings: string[];
};

export async function parseSpreadsheet(data: ArrayBuffer): Promise<ParsedSpreadsheet> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(data);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("The file has no worksheets.");

  // Find each column by its header text, so the columns can be in any
  // order, have extra spaces or different capitals, or start a few rows
  // down (e.g. under a title row).
  const { headers, headerRow } = findHeaders(sheet);
  const missing = COLUMNS.filter((h) => !(h in headers));
  if (missing.length > 0) {
    throw new Error(
      `Missing columns in spreadsheet: ${missing.join(", ")}. The first row of the table must have these headers (in any order): ${COLUMNS.join(", ")}.`
    );
  }

  const offices = new Map<string, OfficeRow>();
  const faculty: FacultyRow[] = [];
  const warnings: string[] = [];

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRow) return;
    const get = (header: string) => text(row.getCell(headers[header]).value);
    const warn = (msg: string) => warnings.push(`Row ${rowNumber}: ${msg}`);

    const locationRaw = get("Office Location");
    if (!locationRaw) return; // empty row

    // ---- Office ----
    const location = parseLocation(locationRaw, warn);
    if (!location) {
      warn(`could not read office location "${locationRaw}", row skipped`);
      return;
    }
    const key = `${location.building}-${location.roomNumber}`;

    // The same office can appear on several rows (shared office).
    // Occupants are counted below, only for rows with a valid faculty member.
    if (!offices.has(key)) {
      const description = get("Office Description");
      let features = lookup(DESCRIPTIONS, description);
      const described = Boolean(features);
      if (!features) {
        warn(`office ${key} has no usable description ("${description || "-"}"), saved as OFFICE without window`);
        features = { spaceType: "OFFICE", hasWindow: false };
      }

      const notes = get("Other Notes");
      offices.set(key, {
        ...location,
        ...features,
        status: statusFromNotes(notes),
        notes: notes || null,
        occupants: 0,
        described,
      });
    }

    // ---- Faculty ----
    const nameRaw = get("Faculty Name");
    if (!nameRaw) return; // vacant office, no faculty on this row

    const name = parseName(nameRaw);
    const departmentName = lookup(DEPARTMENTS, get("Department"));
    const facultyRank = lookup(RANKS, get("Faculty Rank"));
    const tenureStatus = lookup(TENURES, get("Tenure Description"));

    if (!name) return warn(`could not read name "${nameRaw}", faculty skipped`);
    if (!departmentName) return warn(`unknown department "${get("Department")}", faculty skipped`);
    if (!facultyRank) return warn(`rank "${get("Faculty Rank")}" is not in the ranking list, faculty skipped (office still imported)`);
    if (!tenureStatus) return warn(`unknown tenure "${get("Tenure Description")}", faculty skipped`);

    offices.get(key)!.occupants += 1;
    faculty.push({ ...name, departmentName, facultyRank, tenureStatus, officeKey: key });
  });

  return { offices, faculty, warnings };
}

// ---------------------------------------------------------------------------
// 2. Compare with the database (preview) and optionally save (apply)
// ---------------------------------------------------------------------------

export type ImportReport = {
  applied: boolean;
  inFile: { offices: number; faculty: number };
  toAdd: { offices: number; faculty: number; allocations: number };
  /** Existing records whose details are different in the file, e.g. "AIC-312 office notes: … → …". */
  toUpdate: string[];
  /** Differences that are NOT changed automatically (e.g. someone in another office). */
  notChanged: string[];
  /** Faculty in the system who are not in the file (removed only if asked). */
  toRemove: string[];
  removed: boolean;
  sharedOffices: string[];
  warnings: string[];
};

export async function importSpreadsheet(
  parsed: ParsedSpreadsheet,
  { apply, removeMissing = false }: { apply: boolean; removeMissing?: boolean }
): Promise<ImportReport> {
  const departments = await db.orm.public.Department.all();
  const departmentId = new Map(departments.map((d) => [d.name, d.id]));
  const missingDepartments = [...new Set(parsed.faculty.map((f) => f.departmentName))]
    .filter((name) => !departmentId.has(name));
  if (missingDepartments.length > 0) {
    throw new Error(`Run "npx tsx seed.ts" first. Missing departments: ${missingDepartments.join(", ")}`);
  }

  const toAdd = { offices: 0, faculty: 0, allocations: 0 };
  const toUpdate: string[] = [];
  const notChanged: string[] = [];
  const officeId = new Map<string, number | undefined>();
  const show = (v: string | null) => (v ? `"${v}"` : "(empty)");

  // ---- Offices: reuse if building + room already exists ----
  for (const [key, o] of parsed.offices) {
    let office = await db.orm.public.Office
      .where({ building: o.building, roomNumber: o.roomNumber })
      .first();

    if (!office) {
      toAdd.offices++;
      if (apply) {
        office = await db.orm.public.Office.create({
          building: o.building,
          roomNumber: o.roomNumber,
          floor: o.floor,
          hasWindow: o.hasWindow,
          spaceType: o.spaceType,
          status: o.status,
          capacity: Math.max(1, o.occupants),
          notes: o.notes,
        });
      }
    }
    else {
      // The office exists: update the details that the spreadsheet owns
      // (the office notes = "Other Notes" column, and the description).
      const changes: Record<string, unknown> = {};
      const labels: string[] = [];
      if ((office.notes ?? null) !== (o.notes ?? null)) {
        changes.notes = o.notes;
        labels.push(`office notes ${show(office.notes)} → ${show(o.notes)}`);
      }
      if (o.described && (office.hasWindow !== o.hasWindow || office.spaceType !== o.spaceType)) {
        changes.hasWindow = o.hasWindow;
        changes.spaceType = o.spaceType;
        labels.push(
          `type ${office.spaceType === "CUBICLE" ? "Cubicle" : office.hasWindow ? "Window" : "No Window"} → ${o.spaceType === "CUBICLE" ? "Cubicle" : o.hasWindow ? "Window" : "No Window"}`
        );
      }
      if (o.occupants > office.capacity) {
        changes.capacity = o.occupants;
        labels.push(`capacity ${office.capacity} → ${o.occupants} (shared in the file)`);
      }
      if (labels.length > 0) {
        toUpdate.push(`${key}: ${labels.join("; ")}`);
        if (apply) await db.orm.public.Office.where({ id: office.id }).update(changes);
      }
    }
    officeId.set(key, office?.id);
  }

  // ---- Faculty + their current office ----
  for (const f of parsed.faculty) {
    const deptId = departmentId.get(f.departmentName)!;
    let member = await db.orm.public.Faculty
      .where({ firstName: f.firstName, lastName: f.lastName, departmentId: deptId })
      .first();

    if (!member) {
      toAdd.faculty++;
      if (apply) {
        member = await db.orm.public.Faculty.create({
          firstName: f.firstName,
          lastName: f.lastName,
          email: null, // not provided by the spreadsheet
          tenureStatus: f.tenureStatus,
          facultyRank: f.facultyRank,
          departmentId: deptId,
        });
      }
    }

    else if (member.facultyRank !== f.facultyRank || member.tenureStatus !== f.tenureStatus) {
      // Same person, new rank or tenure in the file (e.g. a promotion).
      toUpdate.push(
        `${f.firstName} ${f.lastName}: ${member.facultyRank}/${member.tenureStatus} → ${f.facultyRank}/${f.tenureStatus}`
      );
      if (apply) {
        await db.orm.public.Faculty.where({ id: member.id }).update({
          facultyRank: f.facultyRank,
          tenureStatus: f.tenureStatus,
        });
      }
    }

    // A new faculty member has no allocation yet; an existing one only
    // gets one if they don't already have an active office.
    const active = member
      ? await db.orm.public.Allocation.where({ facultyId: member.id, endedAt: null }).first()
      : null;

    if (active && officeId.get(f.officeKey) && active.officeId !== officeId.get(f.officeKey)) {
      // Moves go through Proposals, so they are only reported.
      const inSystem = await db.orm.public.Office.where({ id: active.officeId }).first();
      notChanged.push(
        `${f.firstName} ${f.lastName} is in ${f.officeKey} in the file but in ${inSystem ? `${inSystem.building}-${inSystem.roomNumber}` : "another office"} in the system (use Proposals or Allocations to move them)`
      );
    }

    if (!active) {
      toAdd.allocations++;
      const targetOffice = officeId.get(f.officeKey);
      if (apply && member && targetOffice) {
        await db.orm.public.Allocation.create({ facultyId: member.id, officeId: targetOffice });
      }
    }
  }

  // ---- Faculty in the system who are no longer in the file ----
  const inFile = new Set(parsed.faculty.map((f) => `${f.firstName}|${f.lastName}`.toLowerCase()));
  // The spreadsheet lists offices, so only people who HAVE an office can be
  // in it. Faculty without an office (e.g. a new hire) are never removed.
  const everyone = await db.orm.public.Faculty.all();
  const withOffice = new Set(
    (await db.orm.public.Allocation.where({ endedAt: null }).all()).map((a) => a.facultyId)
  );
  const toRemove = everyone.filter(
    (m) => withOffice.has(m.id) && !inFile.has(`${m.firstName}|${m.lastName}`.toLowerCase())
  );
  if (apply && removeMissing) {
    for (const member of toRemove) {
      await db.orm.public.Allocation.where({ facultyId: member.id }).deleteAndCount();
      await db.orm.public.Faculty.where({ id: member.id }).delete();
    }
  }

  return {
    applied: apply,
    inFile: { offices: parsed.offices.size, faculty: parsed.faculty.length },
    toAdd,
    toUpdate,
    notChanged,
    toRemove: toRemove.map((m) => `${m.firstName} ${m.lastName}`),
    removed: apply && removeMissing && toRemove.length > 0,
    sharedOffices: [...parsed.offices.entries()]
      .filter(([, o]) => o.occupants > 1)
      .map(([key, o]) => `${key} (${o.occupants} occupants)`),
    warnings: parsed.warnings,
  };
}

// ---------------------------------------------------------------------------
// 3. Export the current database in the same spreadsheet format
// ---------------------------------------------------------------------------

export async function exportSpreadsheet(): Promise<ArrayBuffer> {
  const [offices, faculty, allocations, departments] = await Promise.all([
    db.orm.public.Office.all(),
    db.orm.public.Faculty.all(),
    db.orm.public.Allocation.all(),
    db.orm.public.Department.all(),
  ]);

  const departmentText = reverse(DEPARTMENTS);
  const rankText = reverse(RANKS);
  const tenureText = reverse(TENURES);
  const departmentName = new Map(departments.map((d) => [d.id, d.name]));
  const active = allocations.filter((a) => a.endedAt === null);

  const describe = (o: { spaceType: SpaceType; hasWindow: boolean }) =>
    Object.entries(DESCRIPTIONS).find(
      ([, d]) => d.spaceType === o.spaceType && d.hasWindow === o.hasWindow
    )?.[0] ?? "-";

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Alpha order");
  const header = sheet.addRow(COLUMNS);
  header.font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  const sorted = [...offices].sort((a, b) =>
    `${a.building}-${a.roomNumber}`.localeCompare(`${b.building}-${b.roomNumber}`)
  );

  for (const office of sorted) {
    const location = `${office.building}-${office.roomNumber}`;
    const occupants = active
      .filter((a) => a.officeId === office.id)
      .map((a) => faculty.find((f) => f.id === a.facultyId))
      .filter((f) => f !== undefined);

    if (occupants.length === 0) {
      // Vacant office: one row with "-" for the faculty columns.
      sheet.addRow(["-", "-", "-", "-", location, describe(office), office.notes ?? ""]);
      continue;
    }

    for (const member of occupants) {
      const dept = departmentName.get(member.departmentId) ?? "";
      sheet.addRow([
        departmentText[dept] ?? dept,
        rankText[member.facultyRank] ?? member.facultyRank,
        `${member.lastName}, ${member.firstName}`,
        tenureText[member.tenureStatus] ?? member.tenureStatus,
        location,
        describe(office),
        office.notes ?? "",
      ]);
    }
  }

  sheet.columns.forEach((column) => (column.width = 28));
  return (await workbook.xlsx.writeBuffer()) as ArrayBuffer;
}
