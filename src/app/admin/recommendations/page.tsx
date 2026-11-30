/**
 * Office Recommendations  (/admin/recommendations)
 *
 * Pick an existing faculty member (or describe a new position) and see
 * the available offices that fit best, grouped by building, with the
 * reasons for each score. From a result the administrator can assign
 * the office right away or add it to the proposal spreadsheet.
 *
 * The scoring rules live in lib/officeRecommendations.ts.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Temporal } from "temporal-polyfill";
import { db } from "@/prisma/db";
import { requireAdmin } from "@/lib/auth/dal";
import { logChange } from "@/lib/history";
import { RANK_LABELS, TENURE_LABELS, SPACE_LABELS } from "@/lib/labels";
import { buildingName, getBuildingNames, normalizeBuildingCode } from "@/lib/buildings";
import { recommendOffices, TIER_LABELS, type Candidate } from "@/lib/officeRecommendations";
import { Badge, Button, ButtonLink, Card, EmptyState, selectClass } from "@/components/ui";
import { PageShell } from "@/components/layout";

export const metadata: Metadata = { title: "Office Recommendations" };

/** How many offices each building shows before "Show more". */
const TOP_PER_BUILDING = 4;

async function assignRecommended(formData: FormData) {
  "use server";
  await requireAdmin();

  const facultyId = Number(formData.get("facultyId"));
  const officeId = Number(formData.get("officeId"));
  const back = String(formData.get("back") ?? "");

  const member = await db.orm.public.Faculty.where({ id: facultyId }).first();
  const office = await db.orm.public.Office.where({ id: officeId }).first();
  if (!member || !office) redirect(`/admin/recommendations?${back}`);

  // Check again: the office may have been filled since the page loaded.
  const taken = await db.orm.public.Allocation.where({ officeId, endedAt: null }).all();
  if (office.status !== "AVAILABLE" || taken.length >= office.capacity) {
    redirect(`/admin/recommendations?${back}&error=full`);
  }

  // If they already have an office, this is a move: end the old assignment.
  const current = await db.orm.public.Allocation.where({ facultyId, endedAt: null }).first();
  let from = "";
  if (current) {
    const old = await db.orm.public.Office.where({ id: current.officeId }).first();
    from = old ? `${old.building}-${old.roomNumber} → ` : "";
    await db.orm.public.Allocation.where({ id: current.id }).update({
      endedAt: Temporal.Now.plainDateTimeISO(),
    });
  }

  await db.orm.public.Allocation.create({ facultyId, officeId });
  await logChange({
    action: current ? "Moved office" : "Assigned office",
    entity: "Allocation",
    entityId: facultyId,
    details: `${member.firstName} ${member.lastName}: ${from}${office.building}-${office.roomNumber} (from recommendations)`,
  });

  redirect(`/admin/recommendations?${back}&done=${officeId}`);
}

type Search = {
  facultyId?: string;
  rank?: string;
  tenure?: string;
  departmentId?: string;
  building?: string;
  done?: string;
  error?: string;
};

export default async function RecommendationsPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  await requireAdmin();
  const params = await searchParams;

  const [faculty, offices, allocations, departments, names] = await Promise.all([
    db.orm.public.Faculty.orderBy((f) => f.lastName.asc()).all(),
    db.orm.public.Office.all(),
    db.orm.public.Allocation.where({ endedAt: null }).all(),
    db.orm.public.Department.all(),
    getBuildingNames(),
  ]);

  // Who are we looking for an office for?
  const member = params.facultyId
    ? faculty.find((f) => f.id === Number(params.facultyId))
    : undefined;
  const isNewPosition = !member && Boolean(params.rank);
  const rank = member?.facultyRank ?? params.rank ?? "";
  const tenure = member?.tenureStatus ?? params.tenure ?? "TENURE_TRACK";
  const departmentId = member?.departmentId ?? (params.departmentId ? Number(params.departmentId) : null);
  const department = departments.find((d) => d.id === departmentId) ?? null;
  const currentAllocation = member ? allocations.find((a) => a.facultyId === member.id) : undefined;
  const currentOffice = currentAllocation
    ? offices.find((o) => o.id === currentAllocation.officeId)
    : undefined;

  const occupants = allocations.map((a) => {
    const f = faculty.find((x) => x.id === a.facultyId);
    return {
      officeId: a.officeId,
      name: f ? `${f.firstName} ${f.lastName}` : "Unknown",
      departmentId: f?.departmentId ?? -1,
    };
  });

  const result =
    member || isNewPosition
      ? recommendOffices(
          {
            facultyRank: rank,
            tenureStatus: tenure,
            departmentId,
            departmentName: department?.name ?? null,
            currentOfficeId: currentOffice?.id ?? null,
          },
          offices,
          occupants,
          { building: params.building || undefined }
        )
      : null;

  const buildingCodes = [...new Set(offices.map((o) => normalizeBuildingCode(o.building)))].sort();
  const back = new URLSearchParams(
    Object.entries({
      facultyId: params.facultyId,
      rank: params.rank,
      tenure: params.tenure,
      departmentId: params.departmentId,
      building: params.building,
    }).filter((e): e is [string, string] => Boolean(e[1]))
  ).toString();

  const doneOffice = params.done ? offices.find((o) => o.id === Number(params.done)) : undefined;

  // Link to add an office to the proposals, prefilled.
  const proposalHref = (officeId: number) => {
    const query = new URLSearchParams({ officeId: String(officeId) });
    if (member) {
      query.set("facultyId", String(member.id));
      query.set("section", currentOffice ? "PROMOTION_TRANSFER" : "NEW_HIRE");
    } else {
      query.set("section", "ONGOING_SEARCH");
      if (rank) query.set("rank", rank);
      if (tenure) query.set("tenure", tenure);
      if (departmentId) query.set("departmentId", String(departmentId));
    }
    return `/admin/proposals/new?${query.toString()}`;
  };

  return (
    <PageShell
      eyebrow="Admin · Allocations"
      title="Office Recommendations"
      description="Only available offices with free space are shown. They are scored by faculty rank, windows and building, and grouped by building."
    >
      {/* ---------- Who ---------- */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="text-base/7 font-medium text-gray-950">Existing faculty member</h2>
          <p className="text-sm/6 text-gray-600">New hire already in the system, or someone being promoted or moved.</p>
          <form method="get" className="mt-4 flex flex-col gap-3 sm:flex-row">
            <select name="facultyId" defaultValue={member?.id ?? ""} required className={`${selectClass} sm:flex-1`}>
              <option value="" disabled>
                Choose a faculty member…
              </option>
              {faculty.map((f) => {
                const has = allocations.some((a) => a.facultyId === f.id);
                return (
                  <option key={f.id} value={f.id}>
                    {f.lastName}, {f.firstName} — {RANK_LABELS[f.facultyRank] ?? f.facultyRank}
                    {has ? "" : " (no office)"}
                  </option>
                );
              })}
            </select>
            {params.building && <input type="hidden" name="building" value={params.building} />}
            <Button type="submit">Recommend</Button>
          </form>
        </Card>

        <Card className="p-6">
          <h2 className="text-base/7 font-medium text-gray-950">New position / ongoing search</h2>
          <p className="text-sm/6 text-gray-600">For someone not in the system yet.</p>
          <form method="get" className="mt-4 grid gap-3 sm:grid-cols-2">
            <select name="rank" defaultValue={isNewPosition ? rank : ""} required className={selectClass}>
              <option value="" disabled>
                Rank…
              </option>
              {Object.entries(RANK_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <select name="tenure" defaultValue={isNewPosition ? tenure : "TENURE_TRACK"} className={selectClass}>
              {Object.entries(TENURE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <select
              name="departmentId"
              defaultValue={isNewPosition ? (departmentId ?? "") : ""}
              required
              className={`${selectClass} sm:col-span-2`}
            >
              <option value="" disabled>
                Department…
              </option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <Button type="submit" className="sm:col-span-2 sm:justify-self-end">
              Recommend
            </Button>
          </form>
        </Card>
      </div>

      {params.error === "full" && (
        <p className="mt-6 rounded-lg bg-maroon-50 px-4 py-3 text-sm/6 font-medium text-maroon ring-1 ring-maroon/15">
          That office was just filled or is no longer available. Pick another one.
        </p>
      )}
      {doneOffice && member && (
        <p className="mt-6 rounded-lg bg-emerald-50 px-4 py-3 text-sm/6 text-emerald-700 ring-1 ring-emerald-600/20">
          {member.firstName} {member.lastName} is now assigned to {doneOffice.building} {doneOffice.roomNumber}.
        </p>
      )}

      {!result ? (
        <div className="mt-10">
          <EmptyState
            title="Choose who needs an office."
            description="Pick a faculty member, or describe a new position, to see the best available offices."
          />
        </div>
      ) : (
        <>
          {/* ---------- Profile ---------- */}
          <Card className="mt-8 overflow-hidden">
            <div className="grid gap-6 p-6 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="text-xs/5 font-medium text-gray-500">Looking for an office for</p>
                <p className="text-lg/7 font-medium text-gray-950">
                  {member ? `${member.firstName} ${member.lastName}` : "New position"}
                </p>
                <p className="text-sm/6 text-gray-600">
                  {RANK_LABELS[rank] ?? rank} · {TENURE_LABELS[tenure] ?? tenure}
                </p>
              </div>
              <div>
                <p className="text-xs/5 font-medium text-gray-500">Priority</p>
                <p className="text-lg/7 font-medium text-gray-950">#{result.priority} of 10</p>
                <p className="text-sm/6 text-gray-600">{TIER_LABELS[result.tier]}</p>
              </div>
              <div>
                <p className="text-xs/5 font-medium text-gray-500">Department buildings</p>
                <p className="text-lg/7 font-medium text-gray-950">
                  {result.preferredBuildings.join(", ") || "Not set"}
                </p>
                <p className="text-sm/6 text-gray-600">{department?.name ?? "No department"}</p>
              </div>
              <div>
                <p className="text-xs/5 font-medium text-gray-500">Current office</p>
                <p className="text-lg/7 font-medium text-gray-950">
                  {currentOffice ? `${currentOffice.building} ${currentOffice.roomNumber}` : "None"}
                </p>
                <p className="text-sm/6 text-gray-600">
                  {currentOffice
                    ? `${currentOffice.hasWindow ? "Window" : "No window"} · ${SPACE_LABELS[currentOffice.spaceType] ?? currentOffice.spaceType}`
                    : "Needs a workspace"}
                </p>
              </div>
            </div>
          </Card>

          {/* ---------- Building filter ---------- */}
          <div className="mt-8 flex flex-wrap items-center gap-2">
            <span className="mr-1 text-sm/6 text-gray-600">Building:</span>
            {["", ...buildingCodes].map((code) => {
              const query = new URLSearchParams(back);
              if (code) query.set("building", code);
              else query.delete("building");
              const active = (params.building ?? "") === code;
              return (
                <Link
                  key={code || "all"}
                  href={`/admin/recommendations?${query.toString()}`}
                  className={`rounded-full px-3 py-1 text-sm/6 font-medium ring-1 ${
                    active
                      ? "bg-maroon text-white ring-maroon"
                      : "bg-white text-gray-700 ring-black/10 hover:bg-gray-50"
                  }`}
                >
                  {code || "All buildings"}
                </Link>
              );
            })}
          </div>

          <p className="mt-4 text-sm/6 text-gray-600">
            {result.totalAvailable} available office{result.totalAvailable === 1 ? "" : "s"} with free space
            {params.building ? ` (showing ${params.building} only)` : ""}.
          </p>

          {result.groups.length === 0 ? (
            <div className="mt-6">
              <EmptyState
                title="No available offices match."
                description="Every office is full, reserved or unavailable. Try another building, or free up an office first."
              />
            </div>
          ) : (
            <div className="mt-6 space-y-12">
              {result.groups.map((group) => {
                const top = group.candidates.slice(0, TOP_PER_BUILDING);
                const rest = group.candidates.slice(TOP_PER_BUILDING);
                return (
                  <section key={group.code} aria-labelledby={`b-${group.code}`}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-black/10 pb-3">
                      <h2 id={`b-${group.code}`} className="text-2xl font-medium tracking-tight text-gray-950">
                        {group.code}
                        <span className="ml-3 text-base font-normal text-gray-600">
                          {buildingName(group.code, names) ?? ""}
                        </span>
                      </h2>
                      <div className="flex items-center gap-2">
                        {group.preferred && <Badge tone="green">Department building</Badge>}
                        <span className="text-sm/6 text-gray-500">
                          {group.candidates.length} available
                        </span>
                      </div>
                    </div>

                    <div className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
                      {top.map((candidate, index) => (
                        <OfficeCard
                          key={candidate.office.id}
                          candidate={candidate}
                          best={index === 0}
                          facultyId={member?.id}
                          back={back}
                          proposalHref={proposalHref(candidate.office.id)}
                          isMove={Boolean(currentOffice)}
                        />
                      ))}
                    </div>

                    {rest.length > 0 && (
                      <details className="group mt-5">
                        <summary className="cursor-pointer list-none text-sm/6 font-medium text-maroon hover:underline [&::-webkit-details-marker]:hidden">
                          <span className="group-open:hidden">Show {rest.length} more in {group.code}</span>
                          <span className="hidden group-open:inline">Show fewer</span>
                        </summary>
                        <div className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
                          {rest.map((candidate) => (
                            <OfficeCard
                              key={candidate.office.id}
                              candidate={candidate}
                              facultyId={member?.id}
                              back={back}
                              proposalHref={proposalHref(candidate.office.id)}
                              isMove={Boolean(currentOffice)}
                            />
                          ))}
                        </div>
                      </details>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
    </PageShell>
  );
}

function OfficeCard({
  candidate,
  best = false,
  facultyId,
  back,
  proposalHref,
  isMove,
}: {
  candidate: Candidate;
  best?: boolean;
  facultyId?: number;
  back: string;
  proposalHref: string;
  isMove: boolean;
}) {
  const { office, score, reasons, free } = candidate;
  const tone = score >= 70 ? "bg-emerald-500" : score >= 45 ? "bg-gold" : "bg-gray-400";

  return (
    <Card className={`flex flex-col p-5 ${best ? "ring-2 ring-gold" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-2xl font-medium tracking-tight text-gray-950">
            {office.building} {office.roomNumber}
          </p>
          <p className="text-sm/6 text-gray-500">Floor {office.floor}</p>
        </div>
        {best && <Badge tone="gold">Best in building</Badge>}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge tone={office.hasWindow ? "green" : "gray"}>{office.hasWindow ? "Window" : "No window"}</Badge>
        <Badge tone="gray">{SPACE_LABELS[office.spaceType] ?? office.spaceType}</Badge>
        <Badge tone="gray">
          {free} of {office.capacity} free
        </Badge>
      </div>

      <div className="mt-4">
        <div className="flex items-baseline justify-between text-sm/6">
          <span className="text-gray-600">Match</span>
          <span className="font-medium text-gray-950">{score}%</span>
        </div>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray-100">
          <div className={`h-full rounded-full ${tone}`} style={{ width: `${score}%` }} />
        </div>
      </div>

      <ul className="mt-4 flex-1 space-y-1 text-sm/6">
        {reasons.map((reason) => (
          <li key={reason.text} className="flex gap-2">
            <span aria-hidden className={reason.good ? "text-emerald-600" : "text-gold-700"}>
              {reason.good ? "✓" : "!"}
            </span>
            <span className="text-gray-700">{reason.text}</span>
          </li>
        ))}
      </ul>

      {office.notes && (
        <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-xs/5 text-gray-600 ring-1 ring-black/5">
          <span className="font-medium text-gray-950">Office notes: </span>
          {office.notes}
        </p>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        {facultyId && (
          <form action={assignRecommended}>
            <input type="hidden" name="facultyId" value={facultyId} />
            <input type="hidden" name="officeId" value={office.id} />
            <input type="hidden" name="back" value={back} />
            <Button type="submit">{isMove ? "Move here" : "Assign"}</Button>
          </form>
        )}
        <ButtonLink href={proposalHref} variant="outline">
          Add to proposal
        </ButtonLink>
      </div>
    </Card>
  );
}
