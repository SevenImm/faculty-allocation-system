/**
 * Campus buildings.
 *
 * Buildings live in the Building table so administrators can add new
 * spaces on /admin/buildings. The first time the table is read it is
 * filled with the official TAMIU buildings below, plus any building code
 * already used by an office.
 *
 * Source for the names: TAMIU campus map (tamiu.edu/map.shtml) and the
 * TAMIU style guide's list of approved building abbreviations.
 */

import { db } from "@/prisma/db";

export const BUILDING_NAMES: Record<string, string> = {
  AIC: "Academic Innovation Center",
  ANX: "Annex Building",
  BLK: "Bob Bullock Hall",
  CHS: "Clinical Health Sciences Center",
  CNS: "Dr. F.M. Canseco Hall",
  CWT: "Dr. Billy F. Cowart Hall",
  ECHS: "Hector J. Garcia Early College High School",
  FPA: "Center for the Fine and Performing Arts",
  KCB: "Kinesiology-Convocation Building",
  KLM: "Sue and Radcliffe Killam Library",
  LBV: "Lamar Bruni Vergara Science Center",
  PLA: "Lamar Bruni Vergara Planetarium",
  PLG: "Anthony J. and Georgia A. Pellegrino Hall",
  REC: "Kinesiology, Wellness and Recreation Center",
  STC: "Student Center",
  UPD: "University Police Department",
  WHT: "Western Hemispheric Trade Center",
  ZSC: "Senator Judith Zaffirini Student Success Center",
};

/** "plg " -> "PLG" */
export function normalizeBuildingCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * All buildings, sorted by code. Fills the table on first use, and adds
 * any building code that offices use but the table does not have yet.
 */
export async function getBuildings() {
  let buildings = await db.orm.public.Building.all();

  const known = new Set(buildings.map((b) => b.code));
  const offices = await db.orm.public.Office.all();
  const missing = new Set<string>();
  if (buildings.length === 0) Object.keys(BUILDING_NAMES).forEach((code) => missing.add(code));
  for (const office of offices) {
    const code = normalizeBuildingCode(office.building);
    if (code && !known.has(code)) missing.add(code);
  }

  if (missing.size > 0) {
    for (const code of missing) {
      if (known.has(code)) continue;
      await db.orm.public.Building.create({ code, name: BUILDING_NAMES[code] ?? code });
    }
    buildings = await db.orm.public.Building.all();
  }

  return buildings.sort((a, b) => a.code.localeCompare(b.code));
}

/** { PLG: "Anthony J. and Georgia A. Pellegrino Hall", ... } */
export async function getBuildingNames(): Promise<Record<string, string>> {
  const buildings = await getBuildings();
  return Object.fromEntries(buildings.map((b) => [b.code, b.name]));
}

/**
 * Full name of a building from a name map, or null if it only has a code
 * (a building whose name is just its code counts as "no name").
 */
export function buildingName(
  code: string | null | undefined,
  names: Record<string, string> = BUILDING_NAMES
): string | null {
  if (!code) return null;
  const key = normalizeBuildingCode(code);
  const name = names[key];
  return name && name !== key ? name : null;
}
