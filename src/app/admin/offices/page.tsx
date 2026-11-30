/**
 * Office Management Page
 *
 * Displays every physical office/cubicle currently stored in PostgreSQL
 * and provides navigation to the Add Office page.
 *
 * Office availability is NOT stored as a Boolean on Office.
 * Availability is determined from active Allocation records elsewhere
 * in the system.
 */

import { buildingName, getBuildings, normalizeBuildingCode } from "@/lib/buildings";
import { deleteMap, hasMap, mapUrl, saveMap } from "@/lib/buildingMaps";
import { MapSplit } from "./MapSplit";
import Link from "next/link";
import { db } from "@/prisma/db";
import { requireAdmin } from "@/lib/auth/dal";
import { redirect } from "next/navigation";
import { logChange } from "@/lib/history";
import ConfirmDeleteButton from "@/components/ConfirmDeleteButton";
import { SPACE_LABELS, STATUS_LABELS } from "@/lib/labels";
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  inputClass,
  SectionHeading,
  selectClass,
} from "@/components/ui";
import { PageShell } from "@/components/layout";

const statusTone = {
  AVAILABLE: "green",
  RESERVED: "gold",
  UNAVAILABLE: "maroon",
} as const;

export default async function OfficesPage({
  searchParams,
}: {
  searchParams: Promise<{
    building?: string;
    capacity?: string;
    windows?: string;
    status?: string;
    space?: string;
    mapError?: string;
  }>;
}) {
    // Read the search filters from the URL.
  const filters = await searchParams;
  // Retrieve all physical spaces from PostgreSQL.
  const [offices, buildings, active, people] = await Promise.all([
    db.orm.public.Office.all(),
    getBuildings(),
    db.orm.public.Allocation.where({ endedAt: null }).all(),
    db.orm.public.Faculty.all(),
  ]);

  // A single building is selected -> show its floor plan map.
  const selectedBuilding = filters.building ? normalizeBuildingCode(filters.building) : "";
  const selectedHasMap = selectedBuilding ? await hasMap(selectedBuilding) : false;

  async function uploadBuildingMap(formData: FormData) {
    "use server";
    await requireAdmin();
    const code = normalizeBuildingCode(String(formData.get("code") ?? ""));
    const file = formData.get("map");
    const error = file instanceof File ? await saveMap(code, await file.arrayBuffer()) : "Choose a PDF file.";
    if (!error) {
      await logChange({ action: "Uploaded building map", entity: "Office", details: `${code} floor plan` });
    }
    redirect(`/admin/offices?building=${code}${error ? `&mapError=${encodeURIComponent(error)}` : ""}`);
  }

  async function removeBuildingMap(formData: FormData) {
    "use server";
    await requireAdmin();
    const code = normalizeBuildingCode(String(formData.get("code") ?? ""));
    await deleteMap(code);
    await logChange({ action: "Removed building map", entity: "Office", details: `${code} floor plan` });
    redirect(`/admin/offices?building=${code}`);
  }
  const names = Object.fromEntries(buildings.map((b) => [b.code, b.name]));

  // Who is in each office right now (built once, then looked up per office).
  const nameById = new Map(people.map((f) => [f.id, `${f.firstName} ${f.lastName}`]));
  const occupantsByOffice = new Map<number, string[]>();
  for (const a of active) {
    const name = nameById.get(a.facultyId);
    if (name) occupantsByOffice.set(a.officeId, [...(occupantsByOffice.get(a.officeId) ?? []), name]);
  }
  const occupantsOf = (officeId: number) => occupantsByOffice.get(officeId) ?? [];

  // "Free" = available status and still room for someone.
  const hasSpace = (office: (typeof offices)[number]) =>
    office.status === "AVAILABLE" && occupantsOf(office.id).length < office.capacity;

  // Per-building availability summary (the chips at the top).
  const summary = buildings
    .map((b) => {
      const inBuilding = offices.filter((o) => normalizeBuildingCode(o.building) === b.code);
      return { code: b.code, total: inBuilding.length, free: inBuilding.filter(hasSpace).length };
    })
    .filter((b) => b.total > 0);
    // Filter offices based on the user's search criteria.
  const visible = offices.filter((office) => {

    // Filter by building (the dropdown sends the code, e.g. "PLG").
    if (filters.building && normalizeBuildingCode(office.building) !== normalizeBuildingCode(filters.building)) {
      return false;
    }

    // Filter by free space.
    if (filters.space === "free" && !hasSpace(office)) return false;
    if (filters.space === "full" && hasSpace(office)) return false;

    // Search by minimum office capacity.
    if (filters.capacity) {
      const capacity = Number(filters.capacity);

      if (!Number.isFinite(capacity) || office.capacity < capacity) {
        return false;
      }
    }

    // Search by whether the office has windows.
    if (filters.windows === "yes" && !office.hasWindow) {
      return false;
    }

    if (filters.windows === "no" && office.hasWindow) {
      return false;
    }

    // Search by office status.
    if (filters.status && office.status !== filters.status) {
      return false;
    }

    return true;
  });

  async function updateOfficeStatus(formData: FormData) {
  "use server";
  await requireAdmin();

  const officeId = Number(formData.get("officeId"));

  const status = formData.get("status") as
    | "AVAILABLE"
    | "RESERVED"
    | "UNAVAILABLE";

  const before = await db.orm.public.Office.where({ id: officeId }).first();

  await db.orm.public.Office
    .where({ id: officeId })
    .update({
      status,
    });

  if (before && before.status !== status) {
    await logChange({
      action: "Changed office status",
      entity: "Office",
      entityId: officeId,
      details: `${before.building}-${before.roomNumber}: ${before.status} → ${status}`,
    });
  }

  redirect("/admin/offices");
}

  // Runs on the server when a "Delete Office" button is pressed.
  async function deleteOffice(formData: FormData) {
    "use server";
    await requireAdmin();

    const officeId = Number(formData.get("officeId"));
    const office = await db.orm.public.Office.where({ id: officeId }).first();
    if (!office) redirect("/admin/offices");

    // An office can't be deleted while allocations point to it,
    // so remove its allocations (current and past) first.
    const allocations = await db.orm.public.Allocation.where({ officeId }).all();
    const occupied = allocations.filter((a) => a.endedAt === null).length;

    await db.orm.public.Allocation.where({ officeId }).deleteAndCount();
    await db.orm.public.Office.where({ id: officeId }).delete();

    await logChange({
      action: "Deleted office",
      entity: "Office",
      entityId: officeId,
      details:
        `${office.building}-${office.roomNumber}` +
        (occupied > 0 ? ` (${occupied} faculty left without an office)` : ""),
    });

    redirect("/admin/offices");
  }

  return (
    <PageShell
      eyebrow="Admin"
      title="Office Management"
      description="Every office and cubicle, with its details, capacity and status."
      actions={
        <>
          <ButtonLink href="/admin/offices/add">+ Add Office</ButtonLink>
          <ButtonLink href="/admin/buildings" variant="secondary">
            + Add / remove building
          </ButtonLink>
        </>
      }
    >
      {/* What is free in each building - click to filter */}
      <div className="mb-10">
        <h2 className="text-sm/6 font-medium text-gray-950">Available offices by building</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {summary.map((b) => {
            const selected = normalizeBuildingCode(filters.building ?? "") === b.code && filters.space === "free";
            return (
              <Link
                key={b.code}
                href={`/admin/offices?building=${b.code}&space=free`}
                title={names[b.code]}
                className={`rounded-xl px-4 py-2 text-left ring-1 transition ${
                  selected ? "bg-maroon text-white ring-maroon" : "bg-white ring-black/10 hover:bg-gray-50"
                }`}
              >
                <span className="block text-sm/5 font-semibold">{b.code}</span>
                <span className={`block text-xs/5 ${selected ? "text-white/80" : "text-gray-600"}`}>
                  {b.free} free of {b.total}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      <SectionHeading
        title="Offices"
        description={`Showing ${visible.length} of ${offices.length} offices`}
      />

      {/* Office search and filtering form */}
      <Card className="mt-6 p-4">
        <form method="get" className="grid gap-3 md:grid-cols-3 xl:grid-cols-[1.5fr_1fr_1fr_1fr_1fr_auto]">
          {/* Filter offices by building */}
          <select
            name="building"
            defaultValue={normalizeBuildingCode(filters.building ?? "")}
            aria-label="Building"
            className={selectClass}
          >
            <option value="">All buildings</option>
            {buildings.map((b) => (
              <option key={b.code} value={b.code}>
                {b.code}
                {b.name !== b.code ? ` — ${b.name}` : ""}
              </option>
            ))}
          </select>

          {/* Filter by free space */}
          <select name="space" defaultValue={filters.space ?? ""} aria-label="Free space" className={selectClass}>
            <option value="">Any occupancy</option>
            <option value="free">Has free space</option>
            <option value="full">Full / not available</option>
          </select>

          {/* Search offices by minimum capacity */}
          <input
            type="number"
            name="capacity"
            min="1"
            defaultValue={filters.capacity ?? ""}
            placeholder="Minimum capacity"
            aria-label="Minimum capacity"
            className={inputClass}
          />

          {/* Filter offices by windows */}
          <select
            name="windows"
            defaultValue={filters.windows ?? ""}
            aria-label="Windows"
            className={selectClass}
          >
            <option value="">Any windows</option>
            <option value="yes">Has windows</option>
            <option value="no">No windows</option>
          </select>

          {/* Filter offices by status */}
          <select
            name="status"
            defaultValue={filters.status ?? ""}
            aria-label="Status"
            className={selectClass}
          >
            <option value="">All statuses</option>
            <option value="AVAILABLE">Available</option>
            <option value="RESERVED">Reserved</option>
            <option value="UNAVAILABLE">Unavailable</option>
          </select>

          {/* Submit the search / reset all filters */}
          <div className="flex gap-2">
            <Button type="submit">Search</Button>
            <ButtonLink href="/admin/offices" variant="outline">
              Clear
            </ButtonLink>
          </div>
        </form>
      </Card>

      {filters.mapError && (
        <p role="alert" className="mt-6 rounded-lg bg-maroon-50 px-4 py-3 text-sm/6 font-medium text-maroon ring-1 ring-maroon/15">
          Map not saved: {filters.mapError}
        </p>
      )}

      {(() => {
        const list = (
          <>
      {visible.length === 0 ? (
        <div>
          <EmptyState
            title={
              offices.length === 0
                ? "No offices have been added yet."
                : "No offices match your search."
            }
            action={
              offices.length === 0 ? (
                <ButtonLink href="/admin/offices/add">+ Add Office</ButtonLink>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="grid gap-6 @xl:grid-cols-2 @5xl:grid-cols-3">
          {visible.map((office) => (
            <Card key={office.id} className="flex flex-col p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xl font-medium tracking-tight text-gray-950">
                    {office.building} {office.roomNumber}
                  </p>
                  {buildingName(office.building, names) && (
                    <p className="text-sm/5 text-gray-700">{buildingName(office.building, names)}</p>
                  )}
                  <p className="text-sm/6 text-gray-500">
                    {SPACE_LABELS[office.spaceType] ?? office.spaceType}
                  </p>
                </div>
                <Badge tone={statusTone[office.status as keyof typeof statusTone] ?? "gray"}>
                  {STATUS_LABELS[office.status] ?? office.status}
                </Badge>
              </div>

              <dl className="mt-5 grid grid-cols-3 gap-4 text-sm/6">
                <div>
                  <dt className="text-gray-500">Floor</dt>
                  <dd className="font-medium text-gray-950">{office.floor}</dd>
                </div>
                <div>
                  <dt className="text-gray-500">Window</dt>
                  <dd className="font-medium text-gray-950">
                    {office.hasWindow ? "Yes" : "No"}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">In use</dt>
                  <dd className="font-medium text-gray-950">
                    {occupantsOf(office.id).length} of {office.capacity}
                  </dd>
                </div>
              </dl>

              <p className="mt-3 text-sm/6 text-gray-600">
                {occupantsOf(office.id).length > 0 ? occupantsOf(office.id).join(", ") : "Nobody assigned"}
              </p>

              {office.notes && (
                <p className="mt-4 rounded-lg bg-gold-50 px-3 py-2 text-sm/6 text-gray-700 ring-1 ring-gold-200">
                  <span className="font-medium text-gray-950">Office notes: </span>
                  {office.notes}
                </p>
              )}

              <div className="mt-auto border-t border-black/5 pt-5">
                <form action={updateOfficeStatus} className="mt-1 flex gap-2">
                  <input type="hidden" name="officeId" value={office.id} />

                  <select
                    name="status"
                    defaultValue={office.status}
                    aria-label="Office status"
                    className={selectClass}
                  >
                    <option value="AVAILABLE">Available</option>
                    <option value="RESERVED">Reserved</option>
                    <option value="UNAVAILABLE">Unavailable</option>
                  </select>

                  <Button type="submit" variant="outline">
                    Update
                  </Button>
                </form>

                <form action={deleteOffice} className="mt-3 flex gap-2">
                  <ButtonLink href={`/admin/offices/${office.id}/edit`} variant="outline">
                    Edit
                  </ButtonLink>

                  <input type="hidden" name="officeId" value={office.id} />
                  <ConfirmDeleteButton
                    name={`${office.building}-${office.roomNumber}`}
                    label="Delete Office"
                    warning="Anyone assigned to it will be left without an office, and its assignment history is removed."
                  />
                </form>
              </div>
            </Card>
          ))}
        </div>
      )}
          </>
        );
        // One building selected: show its map next to the offices.
        return selectedBuilding ? (
          <MapSplit
            code={selectedBuilding}
            name={names[selectedBuilding] ?? ""}
            url={mapUrl(selectedBuilding)}
            hasMap={selectedHasMap}
            uploadMap={uploadBuildingMap}
            removeMap={removeBuildingMap}
          >
            {list}
          </MapSplit>
        ) : (
          <div className="@container mt-6">{list}</div>
        );
      })()}
    </PageShell>
  );
}
