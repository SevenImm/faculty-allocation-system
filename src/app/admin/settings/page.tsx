/**
 * Settings  (/admin/settings)
 *
 * On/off switches for features the client has not decided on yet.
 * Right now: the Faculty Portal (off by default).
 */

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/dal";
import { logChange } from "@/lib/history";
import { isFacultyPortalEnabled, setFlag } from "@/lib/settings";
import { Badge, Button, Card } from "@/components/ui";
import { PageShell } from "@/components/layout";

export const metadata: Metadata = { title: "Settings" };

async function saveSettings(formData: FormData) {
  "use server";
  await requireAdmin();

  const enabled = formData.get("facultyPortalEnabled") === "on";
  const before = await isFacultyPortalEnabled();
  if (enabled !== before) {
    await setFlag("facultyPortalEnabled", enabled);
    await logChange({
      action: enabled ? "Turned Faculty Portal on" : "Turned Faculty Portal off",
      entity: "User",
      details: "Settings",
    });
  }
  redirect("/admin/settings?saved=1");
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  await requireAdmin();
  const { saved } = await searchParams;
  const portal = await isFacultyPortalEnabled();

  return (
    <PageShell eyebrow="Admin" title="Settings" description="Turn features on or off for everyone.">
      <Card className="mx-auto max-w-3xl p-7 sm:p-10">
        <form action={saveSettings} className="space-y-6">
          <label className="flex cursor-pointer items-start gap-4">
            <input
              type="checkbox"
              name="facultyPortalEnabled"
              defaultChecked={portal}
              className="mt-1 size-5 shrink-0 accent-maroon"
            />
            <span>
              <span className="flex flex-wrap items-center gap-2 text-base/7 font-medium text-gray-950">
                Faculty Portal
                <Badge tone={portal ? "green" : "gray"}>{portal ? "On" : "Off"}</Badge>
              </span>
              <span className="mt-1 block text-sm/6 text-gray-600">
                Lets faculty members log in to see their own office, report corrections or office problems, and
                activate their account with a code. Ms. Cremar has not confirmed yet whether faculty will use the
                system, so it is off by default.
              </span>
              <span className="mt-2 block text-sm/6 text-gray-600">
                While it is off: faculty accounts can&apos;t see anything, /activate is closed, and Faculty Requests,
                Faculty Accounts and Faculty Portal are hidden from the admin menu. Nothing is deleted, so turning it
                back on restores everything.
              </span>
            </span>
          </label>

          {saved && (
            <p className="rounded-lg bg-emerald-50 px-4 py-3 text-sm/6 text-emerald-700 ring-1 ring-emerald-600/20">
              Settings saved.
            </p>
          )}

          <div className="flex justify-end">
            <Button type="submit">Save settings</Button>
          </div>
        </form>
      </Card>
    </PageShell>
  );
}
