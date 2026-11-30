/**
 * Building floor plan maps (PDF).
 *
 * One PDF per building, saved in the project's floorplans/ folder as
 * <CODE>.pdf (e.g. floorplans/PLG.pdf). The app serves them from
 * /maps/<CODE> to signed-in users. Administrators upload or replace them
 * from the Offices page or the Buildings page.
 */

import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { normalizeBuildingCode } from "@/lib/buildings";

const FOLDER = path.join(process.cwd(), "floorplans");
export const MAX_MAP_SIZE = 15 * 1024 * 1024; // 15 MB

function fileFor(code: string): string | null {
  const safe = normalizeBuildingCode(code); // letters and digits only
  return safe ? path.join(FOLDER, `${safe}.pdf`) : null;
}

/** Is there a map for this building? */
export async function hasMap(code: string): Promise<boolean> {
  const file = fileFor(code);
  if (!file) return false;
  try {
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
}

/** Codes of every building that has a map. */
export async function buildingsWithMaps(codes: string[]): Promise<Set<string>> {
  const results = await Promise.all(codes.map(async (code) => [code, await hasMap(code)] as const));
  return new Set(results.filter(([, has]) => has).map(([code]) => code));
}

export async function readMap(code: string): Promise<Buffer | null> {
  const file = fileFor(code);
  if (!file) return null;
  try {
    return await readFile(file);
  } catch {
    return null;
  }
}

/** Save (or replace) a building's map. Returns an error message, or null when saved. */
export async function saveMap(code: string, data: ArrayBuffer): Promise<string | null> {
  const file = fileFor(code);
  if (!file) return "Unknown building.";
  if (data.byteLength === 0) return "Choose a PDF file.";
  if (data.byteLength > MAX_MAP_SIZE) return "The map must be 15 MB or smaller.";
  if (new TextDecoder().decode(data.slice(0, 5)) !== "%PDF-") return "The file is not a valid PDF.";

  await mkdir(FOLDER, { recursive: true });
  await writeFile(file, Buffer.from(data));
  return null;
}

export async function deleteMap(code: string) {
  const file = fileFor(code);
  if (file) await unlink(file).catch(() => undefined);
}

/** URL the browser uses to show the map. */
export function mapUrl(code: string) {
  return `/maps/${normalizeBuildingCode(code)}`;
}
