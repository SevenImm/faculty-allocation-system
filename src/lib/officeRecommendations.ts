/**
 * Office recommendations.
 *
 * Hard rules (an office that breaks one is never recommended):
 *   - the office status is AVAILABLE (not reserved / unavailable)
 *   - it still has free capacity
 *
 * Soft rules (they add points; more points = better match):
 *   1. Faculty rank: Full and Associate (tenured) get first priority for
 *      window offices, then tenure-track Assistant, then fixed-term ranks.
 *      Visiting faculty fit PLG cubicles / overflow space.
 *   2. Windows: window offices score high for senior ranks only, so they
 *      are kept for the people with the right to them.
 *   3. Building: the buildings this department normally uses come first
 *      (see lib/departments.ts), and being near colleagues of the same
 *      department adds a little more.
 *   4. A private office beats sharing one; sharing is the last resort.
 *
 * Results are grouped by building (never mixed), preferred buildings first.
 */

import { departmentBuildings } from "@/lib/departments";
import { normalizeBuildingCode } from "@/lib/buildings";

// Lower number = higher priority. From the client's ranking order.
const RANK_PRIORITY: Record<string, number> = {
  FULL: 1,
  ASSOCIATE: 2,
  ASSISTANT: 3,
  INSTRUCTIONAL_FULL: 4,
  INSTRUCTIONAL_ASSOCIATE: 5,
  INSTRUCTIONAL_ASSISTANT: 6,
  SENIOR_LECTURER: 7,
  LECTURER_INSTRUCTOR: 8,
  VISITING_INSTRUCTIONAL_ASSISTANT: 9,
  VISITING_ASSISTANT: 9,
  VISITING_LECTURER: 10,
};

export type Tier = "senior" | "tenureTrack" | "fixedTerm" | "visiting";

export const TIER_LABELS: Record<Tier, string> = {
  senior: "Senior faculty: first priority for window offices",
  tenureTrack: "Tenure-track: private office, window when one is free",
  fixedTerm: "Fixed-term: private office; windows go to senior ranks first",
  visiting: "Visiting: PLG cubicles and overflow space fit well",
};

export function rankPriority(rank: string): number {
  return RANK_PRIORITY[rank] ?? 11;
}

export function rankTier(rank: string, tenure: string): Tier {
  const priority = rankPriority(rank);
  if (priority <= 2 && tenure === "TENURED") return "senior";
  if (priority <= 2) return "tenureTrack"; // Full/Associate not yet tenured
  if (priority === 3) return "tenureTrack";
  if (priority <= 8) return "fixedTerm";
  return "visiting";
}

type OfficeInput = {
  id: number;
  building: string;
  roomNumber: string;
  floor: number;
  status: string;
  capacity: number;
  spaceType: string;
  hasWindow: boolean;
  notes: string | null;
};

type OccupantInput = { officeId: number; name: string; departmentId: number };

export type Reason = { good: boolean; text: string };

export type Candidate = {
  office: OfficeInput;
  occupants: string[];
  free: number;
  score: number; // 0-100
  reasons: Reason[];
};

export type BuildingGroup = {
  code: string;
  preferred: boolean;
  candidates: Candidate[];
};

export type Recommendation = {
  priority: number;
  tier: Tier;
  preferredBuildings: string[];
  totalAvailable: number;
  groups: BuildingGroup[];
};

const MAX_POINTS = 100;

export function recommendOffices(
  person: {
    facultyRank: string;
    tenureStatus: string;
    departmentId: number | null;
    departmentName: string | null;
    currentOfficeId?: number | null;
  },
  offices: OfficeInput[],
  occupants: OccupantInput[],
  options: { building?: string } = {}
): Recommendation {
  const tier = rankTier(person.facultyRank, person.tenureStatus);
  const preferredBuildings = departmentBuildings(person.departmentName);

  // Hard rules: available, has room, and not the office they already have.
  const open = offices.filter((office) => {
    if (office.status !== "AVAILABLE") return false;
    if (office.id === person.currentOfficeId) return false;
    const taken = occupants.filter((o) => o.officeId === office.id).length;
    return taken < office.capacity;
  });

  const candidates = open.map((office): Candidate => {
    const code = normalizeBuildingCode(office.building);
    const here = occupants.filter((o) => o.officeId === office.id);
    const free = office.capacity - here.length;
    const isCubicle = office.spaceType === "CUBICLE";
    const isPLG = code === "PLG";
    const reasons: Reason[] = [];
    let points = 0;

    // 1 + 2. Rank and windows
    if (tier === "senior") {
      if (office.hasWindow) {
        points += 35;
        reasons.push({ good: true, text: "Window office: senior faculty have first priority" });
      } else {
        reasons.push({ good: false, text: "No window (senior faculty have window priority)" });
      }
      if (!isCubicle) points += 15;
    } else if (tier === "tenureTrack") {
      if (office.hasWindow) {
        points += 20;
        reasons.push({ good: true, text: "Window office" });
      }
      if (!isCubicle) points += 15;
    } else if (tier === "fixedTerm") {
      if (office.hasWindow) {
        points += 5;
        reasons.push({ good: false, text: "Window office: usually kept for senior ranks" });
      }
      if (!isCubicle) points += 20;
    } else {
      // visiting
      if (isCubicle || isPLG) {
        points += 25;
        reasons.push({ good: true, text: "Overflow space that fits visiting faculty" });
      }
      if (office.hasWindow) {
        points -= 5;
        reasons.push({ good: false, text: "Window office: usually kept for senior ranks" });
      } else {
        points += 10;
      }
    }

    if (isCubicle && tier !== "visiting") {
      reasons.push({ good: false, text: "Cubicle, not a private office" });
    }

    // 3. Building and colleagues
    const buildingRank = preferredBuildings.indexOf(code);
    if (buildingRank === 0) {
      points += 30;
      reasons.push({ good: true, text: `${code} is this department's main building` });
    } else if (buildingRank > 0) {
      points += 15;
      reasons.push({ good: true, text: `${code} is also used by this department` });
    } else if (preferredBuildings.length > 0) {
      reasons.push({ good: false, text: `${code} is not one of this department's buildings` });
    }

    if (person.departmentId !== null) {
      const colleagues = new Set(
        occupants
          .filter((o) => o.departmentId === person.departmentId)
          .filter((o) => {
            const theirOffice = offices.find((x) => x.id === o.officeId);
            return theirOffice && normalizeBuildingCode(theirOffice.building) === code;
          })
          .map((o) => o.name)
      ).size;
      if (colleagues > 0) {
        points += Math.min(10, colleagues * 2);
        reasons.push({
          good: true,
          text: `Near ${colleagues} colleague${colleagues === 1 ? "" : "s"} from the same department`,
        });
      }
    }

    // 4. Private vs shared
    if (here.length === 0) {
      points += 10;
      reasons.push({ good: true, text: "Empty office" });
    } else {
      points -= 10;
      reasons.push({ good: false, text: `Shared with ${here.map((o) => o.name).join(", ")}` });
    }

    return {
      office,
      occupants: here.map((o) => o.name),
      free,
      score: Math.max(0, Math.min(100, Math.round((points / MAX_POINTS) * 100))),
      reasons,
    };
  });

  // Group by building: preferred buildings first (in order), then the rest A-Z.
  const filtered = options.building
    ? candidates.filter((c) => normalizeBuildingCode(c.office.building) === options.building)
    : candidates;

  const codes = [...new Set(filtered.map((c) => normalizeBuildingCode(c.office.building)))];
  codes.sort((a, b) => {
    const ia = preferredBuildings.indexOf(a);
    const ib = preferredBuildings.indexOf(b);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return a.localeCompare(b);
  });

  const groups = codes.map((code) => ({
    code,
    preferred: preferredBuildings.includes(code),
    candidates: filtered
      .filter((c) => normalizeBuildingCode(c.office.building) === code)
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.office.roomNumber.localeCompare(b.office.roomNumber, undefined, { numeric: true })
      ),
  }));

  return {
    priority: rankPriority(person.facultyRank),
    tier,
    preferredBuildings,
    totalAvailable: candidates.length,
    groups,
  };
}
