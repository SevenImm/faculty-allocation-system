/**
 * Short department codes used in the COAS proposal spreadsheet
 * ("DSS", "HUM", "SOEN"...) and the buildings each unit normally uses.
 *
 * The building lists come from the client meeting notes:
 *   LBV - Engineering, Biology & Chemistry, Mathematics & Physics (and CEES)
 *   AIC - Psychology & Communication, Social Sciences, Humanities, Dean's Office
 *   FPA - Fine and Performing Arts
 *   PLG - overflow (cubicles / open space), often visiting faculty
 * They are preferences, not hard rules.
 */

type DepartmentInfo = { code: string; buildings: string[] };

// Matched by a keyword in the department name, so "Department of
// Biology and Chemistry" and "Biology & Chemistry" both work.
const DEPARTMENTS: { match: RegExp; info: DepartmentInfo }[] = [
  { match: /biology|chemistry/i, info: { code: "DBCH", buildings: ["LBV", "PLG"] } },
  { match: /fine|performing/i, info: { code: "FPA", buildings: ["FPA", "PLG"] } },
  { match: /humanities/i, info: { code: "HUM", buildings: ["AIC", "PLG"] } },
  { match: /mathematics|physics/i, info: { code: "MPHY", buildings: ["LBV", "PLG"] } },
  { match: /psychology|communication/i, info: { code: "DPC", buildings: ["AIC", "PLG"] } },
  { match: /social sciences/i, info: { code: "DSS", buildings: ["AIC", "PLG"] } },
  { match: /engineering/i, info: { code: "SOEN", buildings: ["LBV", "PLG"] } },
  { match: /first year/i, info: { code: "SOFYE", buildings: ["PLG"] } },
];

export function departmentInfo(name: string | null | undefined): DepartmentInfo | null {
  if (!name) return null;
  return DEPARTMENTS.find((d) => d.match.test(name))?.info ?? null;
}

/** "Department of Social Sciences" -> "DSS" (or the name itself if unknown). */
export function departmentCode(name: string | null | undefined): string {
  return departmentInfo(name)?.code ?? name ?? "";
}

/** Buildings this department normally uses, most preferred first. */
export function departmentBuildings(name: string | null | undefined): string[] {
  return departmentInfo(name)?.buildings ?? [];
}

/** Codes offered as suggestions in the proposal form. */
export const DEPARTMENT_CODES = [
  "DBCH", "DPC", "DSS", "FPA", "HUM", "MPHY", "SOEN", "SOFYE", "COAS OD", "Planetarium",
];
