/**
 * Buildings  (/admin/buildings)
 *
 * The list of campus buildings that can hold offices, with how many
 * offices each has and how many are free. Administrators add new
 * buildings (spaces) here, rename them, or delete one that has no offices.
 */

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { db } from "@/prisma/db";
import { requireAdmin } from "@/lib/auth/dal";
import { logChange } from "@/lib/history";
import { getBuildings, normalizeBuildingCode } from "@/lib/buildings";
import { buildingsWithMaps } from "@/lib/buildingMaps";
import { Badge, Button, ButtonLink, Card, Field, inputClass } from "@/components/ui";
import { PageShell } from "@/components/layout";

export const metadata: Metadata = { title: "Buildings" };

async function addBuilding(formData: FormData) {
  "use server";
  await requireAdmin();

  const code = normalizeBuildingCode(String(formData.get("code") ?? ""));
  const name = String(formData.get("name") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();

  if (!code || code.length > 8) redirect("/admin/buildings?error=code");
  if (!name) redirect("/admin/buildings?error=name");
  if (await db.orm.public.Building.where({ code }).first()) redirect("/admin/buildings?error=taken");

  await db.orm.public.Building.create({ code, name, notes: notes || null });
  await logChange({ action: "Added building", entity: "Office", details: `${code} — ${name}` });
  redirect(`/admin/buildings?added=${code}`);
}

async function renameBuilding(formData: FormData) {
  "use server";
  await requireAdmin();

  const id = Number(formData.get("id"));
  const name = String(formData.get("name") ?? "").trim();
  const building = await db.orm.public.Building.where({ id }).first();
  if (!building || !name || name === building.name) redirect("/admin/buildings");

  await db.orm.public.Building.where({ id }).update({ name });
  await logChange({
    action: "Renamed building",
    entity: "Office",
    details: `${building.code}: ${building.name} → ${name}`,
  });
  redirect("/admin/buildings");
}

async function deleteBuilding(formData: FormData) {
  "use server";
  await requireAdmin();

  const id = Number(formData.get("id"));
  const building = await db.orm.public.Building.where({ id }).first();
  if (!building) redirect("/admin/buildings");

  // Only empty buildings can be deleted, so no office is left without one.
  const offices = await db.orm.public.Office.all();
  if (offices.some((o) => normalizeBuildingCode(o.building) === building.code)) {
    redirect("/admin/buildings?error=inuse");
  }

  await db.orm.public.Building.where({ id }).delete();
  await logChange({ action: "Deleted building", entity: "Office", details: `${building.code} — ${building.name}` });
  redirect("/admin/buildings");
}

const ERRORS: Record<string, string> = {
  code: "Enter a short building code (letters and numbers, up to 8), e.g. WHT.",
  name: "Enter the building's full name.",
  taken: "A building with that code already exists.",
  inuse: "That building still has offices. Move or delete its offices first.",
};

export default async function BuildingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; added?: string }>;
}) {
  await requireAdmin();
  const params = await searchParams;

  const buildings = await getBuildings();
  const offices = await db.orm.public.Office.all();
  const active = await db.orm.public.Allocation.where({ endedAt: null }).all();
  const withMaps = await buildingsWithMaps(buildings.map((b) => b.code));

  const stats = (code: string) => {
    const list = offices.filter((o) => normalizeBuildingCode(o.building) === code);
    const free = list.filter(
      (o) => o.status === "AVAILABLE" && active.filter((a) => a.officeId === o.id).length < o.capacity
    ).length;
    return { offices: list.length, free, windows: list.filter((o) => o.hasWindow).length };
  };

  return (
    <PageShell
      eyebrow="Admin · Offices"
      title="Buildings"
      description="Campus buildings that can hold faculty offices. Add a new space here, then add its offices."
      actions={
        <ButtonLink href="/admin/offices" variant="secondary">
          Back to Offices
        </ButtonLink>
      }
    >
      <div className="grid gap-8 lg:grid-cols-3">
        <Card className="h-fit p-7 lg:order-2">
          <h2 className="text-base/7 font-medium text-gray-950">Add a building</h2>
          <form action={addBuilding} className="mt-5 space-y-5">
            <Field label="Code" htmlFor="code" hint="Short code used in office numbers, e.g. WHT.">
              <input id="code" name="code" required maxLength={8} className={`${inputClass} uppercase`} />
            </Field>
            <Field label="Full name" htmlFor="name">
              <input id="name" name="name" required className={inputClass} />
            </Field>
            <Field label="Notes" htmlFor="notes" hint="Optional, e.g. overflow space.">
              <input id="notes" name="notes" className={inputClass} />
            </Field>
            {params.error && (
              <p role="alert" className="rounded-lg bg-maroon-50 px-3 py-2 text-sm/5 font-medium text-maroon ring-1 ring-maroon/15">
                {ERRORS[params.error] ?? "Something went wrong."}
              </p>
            )}
            {params.added && (
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm/5 text-emerald-700 ring-1 ring-emerald-600/20">
                Added {params.added}. You can now pick it when adding an office.
              </p>
            )}
            <Button type="submit" className="w-full">
              Add building
            </Button>
          </form>
        </Card>

        <Card className="overflow-hidden lg:order-1 lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm/6">
              <thead className="bg-gray-50 font-mono text-xs/5 font-semibold tracking-widest text-gray-500 uppercase">
                <tr>
                  <th className="px-6 py-3">Building</th>
                  <th className="px-6 py-3 text-right">Offices</th>
                  <th className="px-6 py-3 text-right">Free</th>
                  <th className="px-6 py-3">Map</th>
                  <th className="px-6 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5 [&>tr:nth-child(even)]:bg-gray-50/80">
                {buildings.map((b) => {
                  const s = stats(b.code);
                  return (
                    <tr key={b.id} className="align-top">
                      <td className="px-6 py-4">
                        <p className="font-medium text-gray-950">{b.code}</p>
                        <form action={renameBuilding} className="mt-1 flex gap-2">
                          <input type="hidden" name="id" value={b.id} />
                          <input
                            name="name"
                            defaultValue={b.name}
                            aria-label={`Name of ${b.code}`}
                            className={`${inputClass} py-1 text-sm`}
                          />
                          <Button type="submit" variant="outline">
                            Save
                          </Button>
                        </form>
                        {b.notes && <p className="mt-1 text-xs/5 text-gray-500">{b.notes}</p>}
                      </td>
                      <td className="px-6 py-4 text-right text-gray-950">{s.offices}</td>
                      <td className="px-6 py-4 text-right">
                        {s.offices > 0 ? (
                          <a href={`/admin/offices?building=${b.code}&space=free`} className="hover:underline">
                            <Badge tone={s.free > 0 ? "green" : "gray"}>{s.free} free</Badge>
                          </a>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <a href={`/admin/offices?building=${b.code}`} className="text-sm/6 font-medium text-maroon hover:underline">
                          {withMaps.has(b.code) ? "View map" : "Upload map"}
                        </a>
                      </td>
                      <td className="px-6 py-4 text-right">
                        {s.offices === 0 && (
                          <form action={deleteBuilding}>
                            <input type="hidden" name="id" value={b.id} />
                            <Button type="submit" variant="outline">
                              Delete
                            </Button>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </PageShell>
  );
}
