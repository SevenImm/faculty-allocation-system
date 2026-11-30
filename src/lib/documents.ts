/**
 * Reading COAS documents (PDF) and turning them into actions.
 *
 * Supported documents (text-based PDFs, not scans):
 *   - Offer letter (new hire, tenure-track or non-tenure-track)
 *       -> add the new faculty member, if they are not in the system yet
 *   - Promotion letter (e.g. "promotion to the rank of Associate Professor
 *     with tenure")
 *       -> change that faculty member's rank / tenure
 *   - Notice of resignation
 *       -> remove that faculty member from the system
 *
 * The PDF text reading and the name / rank / tenure helpers started from
 * Arturo's "Get information from PDFs" work (PDF-information-extraction).
 * Nothing here changes the database: it only reads and suggests.
 */

import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { RANK_LABELS } from "@/lib/labels";

import { DOCUMENT_LABELS, type DocumentType } from "@/lib/documents.shared";

export { DOCUMENT_LABELS, type DocumentType };

export type ExtractedDocument = {
  type: DocumentType;
  firstName: string;
  lastName: string;
  departmentId: string; // "" if not found
  departmentText: string; // as written in the document
  facultyRank: string; // new rank for offers and promotions, current rank for resignations
  tenureStatus: string;
  title: string; // e.g. "Assistant Professor of Civil Engineering (Water Resources)"
  effectiveDate: string; // start date, promotion date or last day, as written
  details: string[]; // extra lines worth showing
};

const MAX_PAGES = 50;

// ---------------------------------------------------------------------------
// 1. PDF -> lines of text
// ---------------------------------------------------------------------------

export async function readPdfLines(data: ArrayBuffer): Promise<string[]> {
  const loadingTask = getDocument({ data: new Uint8Array(data), verbosity: 0 });
  const pdf = await loadingTask.promise;
  try {
    if (pdf.numPages > MAX_PAGES) throw new Error(`PDFs must have ${MAX_PAGES} pages or fewer.`);

    const lines: string[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      let currentLine = "";
      let previousY: number | null = null;

      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const y = item.transform[5];
        if (currentLine && previousY !== null && Math.abs(previousY - y) > 2) {
          lines.push(currentLine.replace(/\s+/g, " ").trim());
          currentLine = "";
        }
        currentLine += `${item.str} `;
        previousY = y;
      }
      if (currentLine.trim()) lines.push(currentLine.replace(/\s+/g, " ").trim());
    }

    if (!lines.join("").trim()) {
      throw new Error("This PDF has no selectable text. Scanned PDFs need OCR, which is not supported yet.");
    }
    return lines;
  } finally {
    await loadingTask.destroy();
  }
}

// ---------------------------------------------------------------------------
// 2. Helpers
// ---------------------------------------------------------------------------

function normalize(value: string) {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

const SMALL_WORDS = new Set(["of", "and", "the", "in", "for", "a", "an"]);

/** "assistant professor of civil engineering (water resources)" -> Title Case */
function titleCase(value: string) {
  return value
    .trim()
    .split(/\s+/)
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index > 0 && SMALL_WORDS.has(lower)) return lower;
      return word.replace(/^(\(?)(\p{L})/u, (_, open, first) => open + first.toUpperCase());
    })
    .join(" ");
}

function cleanName(value: string) {
  return value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "")
    .replace(/^\s*dear\s+/i, "")
    .replace(/^(?:dr|prof|professor|mr|ms|mrs)\.?\s+/i, "")
    .replace(/,?\s*(?:ph\.?d\.?|ed\.?d\.?|m\.?d\.?)\s*$/i, "")
    .replace(/[:;,]\s*$/, "")
    .trim();
}

/** "Alshorman, Ahmad M" or "Melissa Rack" -> { firstName, lastName } */
function splitName(value: string) {
  const cleaned = cleanName(value);
  if (cleaned.includes(",")) {
    const [lastName, firstName] = cleaned.split(",", 2).map((part) => part.trim());
    if (firstName && lastName) return { firstName, lastName };
  }
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length < 2) return { firstName: "", lastName: "" };
  return { firstName: parts.slice(0, -1).join(" "), lastName: parts.at(-1) ?? "" };
}

/** The value after "Label:" on a line. */
function labeled(lines: string[], label: string) {
  const pattern = new RegExp(`^\\s*${label}\\s*:\\s*(.+)$`, "i");
  for (const line of lines) {
    const match = line.match(pattern);
    if (match) return match[1].trim();
  }
  return "";
}

/** The first short line that looks like a person's name (letter header). */
function headerName(lines: string[]) {
  const greeting = lines.findIndex((line) => /^\s*dear\b/i.test(line));
  const header = greeting >= 0 ? lines.slice(0, greeting) : lines.slice(0, 15);
  const candidate = header.find((line) => {
    const cleaned = cleanName(line);
    const words = cleaned.split(/\s+/);
    return (
      words.length >= 2 &&
      words.length <= 5 &&
      /^[\p{L}'’. -]+$/u.test(cleaned) &&
      !/\b(office|university|department|school|college|faculty|provost|president|dean|chair|director|campus|professor|lecturer|street|drive|avenue|road|boulevard|lane|apt|suite)\b/i.test(cleaned)
    );
  });
  return candidate ? splitName(candidate) : { firstName: "", lastName: "" };
}

type DepartmentOption = { id: number; name: string };

function findDepartment(text: string, departments: DepartmentOption[]) {
  const t = normalize(text);
  const match = departments
    .flatMap((d) =>
      [d.name, d.name.replace(/^(department|school) of\s+/i, "")]
        .filter((name) => normalize(name).length > 3 && t.includes(normalize(name)))
        .map((name) => ({ id: d.id, length: name.length }))
    )
    .sort((a, b) => b.length - a.length)[0];
  return match ? String(match.id) : "";
}

/** The longest rank label found in the text, e.g. "Instructional Associate Professor". */
function findRank(text: string) {
  const t = normalize(text);
  const match = Object.entries(RANK_LABELS)
    .map(([value, label]) => ({ value, label: normalize(label) }))
    .filter(({ label }) => t.includes(label))
    .sort((a, b) => b.label.length - a.label.length)[0];
  return match?.value ?? "";
}

function findTenure(text: string) {
  if (/\bnon[- ]tenure[- ]track\b|\bfixed[- ]term\b/i.test(text)) return "FIXED_TERM";
  if (/\bwith tenure\b|\btenured\b/i.test(text)) return "TENURED";
  if (/\btenure[- ]track\b/i.test(text)) return "TENURE_TRACK";
  return "";
}

// ---------------------------------------------------------------------------
// 3. Recognize the document and pull out the fields
// ---------------------------------------------------------------------------

export function detectType(text: string): DocumentType {
  if (/notice of resignation|resigning employee|voluntarily resigning/i.test(text)) return "RESIGNATION";
  if (/promotion to the rank of|approved your promotion/i.test(text)) return "PROMOTION";
  if (/faculty appointment as|offer you a full-time faculty position/i.test(text)) return "OFFER";
  return "UNKNOWN";
}

export function analyzeDocument(lines: string[], departments: DepartmentOption[]): ExtractedDocument {
  const text = lines.join("\n");
  const flat = lines.join(" ");
  const type = detectType(text);

  const base: ExtractedDocument = {
    type,
    firstName: "",
    lastName: "",
    departmentId: "",
    departmentText: "",
    facultyRank: "",
    tenureStatus: "",
    title: "",
    effectiveDate: "",
    details: [],
  };

  if (type === "RESIGNATION") {
    const department = labeled(lines, "Department");
    const position = labeled(lines, "Position");
    const lastDay = flat.match(/last day of employment will be:?\s*([0-9/.-]+)/i)?.[1] ?? "";
    const reasons = flat.match(/for the following reason\(s\):\s*\[([^\]]*)\]/i)?.[1] ?? "";
    return {
      ...base,
      ...splitName(labeled(lines, "Name").replace(/\s+UIN:.*$/i, "")),
      departmentText: department,
      departmentId: findDepartment(department, departments),
      facultyRank: findRank(position),
      title: position,
      effectiveDate: lastDay,
      details: [
        ...(position ? [`Position: ${position}`] : []),
        ...(lastDay ? [`Last day of employment: ${lastDay}`] : []),
        ...(reasons ? [`Reason: ${reasons.replace(/"/g, "").replace(/,/g, ", ")}`] : []),
      ],
    };
  }

  if (type === "PROMOTION") {
    const sentence = flat.match(/promotion to the rank of\s+(.+?)(?:,?\s+effective\s+([A-Z][a-z]+ \d{1,2}, \d{4}))/i);
    const newRankText = sentence?.[1] ?? flat.match(/promotion to the rank of\s+([^,.]+)/i)?.[1] ?? "";
    const effective = sentence?.[2] ?? "";
    const name = headerName(lines);
    // The line right after the name is usually the current rank.
    const nameIndex = lines.findIndex((line) => line.includes(name.lastName) && name.lastName);
    const currentRankText = nameIndex >= 0 ? (lines[nameIndex + 1] ?? "") : "";
    return {
      ...base,
      ...name,
      departmentId: findDepartment(flat, departments),
      facultyRank: findRank(newRankText.replace(/\bwith tenure\b/i, "")),
      tenureStatus: findTenure(newRankText),
      title: titleCase(newRankText.replace(/\s*with tenure\s*/i, "")),
      effectiveDate: effective,
      details: [
        ...(currentRankText && findRank(currentRankText) ? [`Current rank in the letter: ${currentRankText}`] : []),
        `New rank: ${newRankText.trim()}`,
        ...(effective ? [`Effective: ${effective}`] : []),
      ],
    };
  }

  if (type === "OFFER") {
    const appointment =
      flat.match(/faculty appointment as an?\s+(.+?)\s+commencing\b/i)?.[1] ??
      flat.match(/faculty appointment as an?\s+([^.;]+)/i)?.[1] ??
      "";
    // "non-tenure track instructional associate professor of English in the Department of Humanities"
    const [rolePart, unitPart = ""] = appointment.split(/\s+in the\s+/i);
    const role = rolePart.replace(/^(?:non[- ]tenure[- ]track|tenure[- ]track)\s+/i, "");
    const start = flat.match(/commencing\s+([A-Z][a-z]+ \d{1,2})/i)?.[1] ?? "";
    const semester = flat.match(/beginning of the\s+((?:Fall|Spring|Summer) \d{4})/i)?.[1] ?? "";
    return {
      ...base,
      ...headerName(lines),
      departmentText: unitPart,
      departmentId: findDepartment(unitPart, departments) || findDepartment(flat, departments),
      facultyRank: findRank(role),
      tenureStatus: findTenure(rolePart) || findTenure(flat),
      title: titleCase(role),
      effectiveDate: [start, semester && `(${semester})`].filter(Boolean).join(" "),
      details: [
        ...(appointment ? [`Appointment: ${appointment}`] : []),
        ...(start ? [`Starts: ${start}${semester ? `, ${semester}` : ""}`] : []),
      ],
    };
  }

  // Unknown: still try to find a name so the person can be looked up.
  return { ...base, ...headerName(lines), departmentId: findDepartment(flat, departments) };
}

// ---------------------------------------------------------------------------
// 4. Find the person in the system
// ---------------------------------------------------------------------------

function nameKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type NameMatch = "exact" | "likely";

/**
 * Faculty whose name matches. "exact" = same first and last name;
 * "likely" = same last name and the first names start the same way
 * (e.g. "Ahmad M" vs "Ahmad", "Melissa" vs "Melissa Joy").
 */
export function matchFaculty<T extends { firstName: string; lastName: string }>(
  people: T[],
  firstName: string,
  lastName: string
): { person: T; match: NameMatch }[] {
  const first = nameKey(firstName);
  const last = nameKey(lastName);
  if (!last) return [];
  const firstToken = first.split(" ")[0] ?? "";

  return people
    .map((person) => {
      const pFirst = nameKey(person.firstName);
      const pLast = nameKey(person.lastName);
      if (pLast !== last && !pLast.split(" ").includes(last) && !last.split(" ").includes(pLast)) return null;
      if (pFirst === first && pLast === last) return { person, match: "exact" as const };
      const pToken = pFirst.split(" ")[0] ?? "";
      if (firstToken && pToken && (pToken === firstToken || pFirst.startsWith(first) || first.startsWith(pFirst))) {
        return { person, match: "likely" as const };
      }
      return null;
    })
    .filter((m) => m !== null)
    .sort((a, b) => (a.match === b.match ? 0 : a.match === "exact" ? -1 : 1));
}
