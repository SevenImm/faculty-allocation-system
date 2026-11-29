import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { RANK_LABELS } from "@/lib/labels";

export type FacultyPdfDraft = {
  firstName: string;
  lastName: string;
  email: string;
  departmentId: string;
  facultyRank: string;
  tenureStatus: string;
  otherNotes: string;
};

type DepartmentOption = {
  id: number;
  name: string;
};

const MAX_PAGES = 50;

function normalize(value: string) {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

function namedValue(text: string, label: string) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = text.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*[:\\-]\\s*([^\\n]+)`, "i"));
  return match?.[1]?.trim() ?? "";
}

function cleanName(value: string) {
  return value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "")
    .replace(/^\s*dear\s+/i, "")
    .replace(/^(?:dr|prof|professor)\.?\s+/i, "")
    .replace(/,?\s*(?:ph\.?d\.?|ed\.?d\.?|m\.?d\.?)\s*$/i, "")
    .replace(/[:;,]\s*$/, "")
    .trim();
}

function splitName(value: string) {
  const cleaned = cleanName(value);
  if (cleaned.includes(",")) {
    const [lastName, firstName] = cleaned.split(",", 2).map((part) => part.trim());
    if (firstName && lastName) return { firstName, lastName };
  }

  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length < 2) return { firstName: "", lastName: "" };

  return {
    firstName: parts.slice(0, -1).join(" "),
    lastName: parts.at(-1) ?? "",
  };
}

function extractName(text: string, lines: string[]) {
  const labeledFirst = namedValue(text, "first name");
  const labeledLast = namedValue(text, "last name");
  if (labeledFirst && labeledLast) {
    return { firstName: cleanName(labeledFirst), lastName: cleanName(labeledLast) };
  }

  const labeledFull = namedValue(text, "full name") || namedValue(text, "name");
  if (labeledFull) return splitName(labeledFull);

  const greetingIndex = lines.findIndex((line) => /^\s*dear\b/i.test(line));
  const headerLines = greetingIndex >= 0 ? lines.slice(0, greetingIndex + 1) : lines.slice(0, 20);
  const candidate = headerLines.find((line) => {
    const cleaned = cleanName(line);
    const words = cleaned.split(/\s+/);
    return (
      words.length >= 2 &&
      words.length <= 5 &&
      /^[\p{L}'’. -]+$/u.test(cleaned) &&
      !/\b(?:office|university|department|school|college|faculty|provost|president|dean|chair|director|dear|street|drive|avenue|road|boulevard|lane|apt|suite)\b/i.test(cleaned) &&
      !/^(curriculum vitae|vitae|resume|résumé|faculty profile|biography)$/i.test(cleaned)
    );
  });

  return candidate ? splitName(candidate) : { firstName: "", lastName: "" };
}

function extractDepartmentId(text: string, departments: DepartmentOption[]) {
  const normalizedText = normalize(text);
  const matching = departments
    .map((department) => ({
      id: department.id,
      names: [department.name, department.name.replace(/^(department|school) of\s+/i, "")],
    }))
    .flatMap((department) =>
      department.names
        .filter((name) => normalize(name).length > 3 && normalizedText.includes(normalize(name)))
        .map((name) => ({ id: department.id, length: normalize(name).length })),
    )
    .sort((left, right) => right.length - left.length);

  return matching[0]?.id.toString() ?? "";
}

function appointmentParagraph(lines: string[]) {
  const start = lines.findIndex((line) => /\bfaculty appointment as\b/i.test(line));
  if (start < 0) return "";

  const paragraph: string[] = [];
  for (const line of lines.slice(start)) {
    if (paragraph.length > 0 && /^(?:o\b|[•*-]\s|a salary\b)/i.test(line.trim())) break;
    paragraph.push(line);
    if (/[.!?]\s*$/.test(line.trim())) break;
  }

  return paragraph.join(" ");
}

function extractRank(text: string) {
  const normalizedText = normalize(text);
  const matching = Object.entries(RANK_LABELS)
    .map(([value, label]) => ({ value, label: normalize(label) }))
    .filter(({ label }) => normalizedText.includes(label))
    .sort((left, right) => right.label.length - left.label.length);

  return matching[0]?.value ?? "";
}

function extractTenureStatus(text: string) {
  const patterns = [
    { value: "FIXED_TERM", pattern: /\b(?:non[- ]tenure[- ]track|not tenured|fixed[- ]term|term faculty)\b/i },
    { value: "TENURE_TRACK", pattern: /\btenure[- ]track\b/i },
    { value: "TENURED", pattern: /\btenured\b/i },
  ];
  const matches = patterns
    .map(({ value, pattern }) => ({ value, index: text.search(pattern) }))
    .filter(({ index }) => index >= 0)
    .sort((left, right) => left.index - right.index);

  return matches[0]?.value ?? "";
}

export async function extractFacultyPdf(
  data: ArrayBuffer,
  departments: DepartmentOption[],
): Promise<FacultyPdfDraft> {
  const loadingTask = getDocument({ data: new Uint8Array(data) });
  const pdf = await loadingTask.promise;
  try {
    if (pdf.numPages > MAX_PAGES) {
      throw new Error(`PDFs must have ${MAX_PAGES} pages or fewer.`);
    }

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
          lines.push(currentLine.trim());
          currentLine = "";
        }
        currentLine += `${item.str} `;
        previousY = y;
      }

      if (currentLine.trim()) lines.push(currentLine.trim());
    }

    const text = lines.join("\n");
    if (!text.trim()) {
      throw new Error("This PDF has no selectable text. Scanned PDFs require OCR, which is not supported yet.");
    }

    const name = extractName(text, lines);
    const appointment = appointmentParagraph(lines);
    const detailsText = appointment || text;

    return {
      ...name,
      email: "",
      departmentId: extractDepartmentId(appointment, departments) || extractDepartmentId(text, departments),
      facultyRank: extractRank(detailsText),
      tenureStatus: extractTenureStatus(detailsText) || extractTenureStatus(text),
      otherNotes: "",
    };
  } finally {
    await loadingTask.destroy();
  }
}