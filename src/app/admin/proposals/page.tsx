/**
 * Office Proposals  (/admin/proposals)
 *
 * The working copy of Ms. Cremar's "COAS Approved Faculty Office Spaces"
 * spreadsheet, in its three sections:
 *   1. New Faculty Hires
 *   2. Promotions / Transfers (existing faculty)
 *   3. Ongoing Faculty Searches
 *
 * Every row added here is written into the downloadable spreadsheet
 * right away. Pending rows are yellow on this page. When a row is
 * approved, the administrator presses "Approve" and confirms; the row turns
 * green here (yellow in the spreadsheet, as in the original) and moves
 * below the pending rows. An approved
 * row linked to a faculty member and an office can then be applied, which
 * makes the office change in the system.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/prisma/db";
import { requireAdmin } from "@/lib/auth/dal";
import { formatDate } from "@/lib/dates";
import { COLUMNS, SECTIONS, SECTION_SHORT, SECTION_TITLES } from "@/lib/proposals";
import { Badge, Button, ButtonLink, Card, StatCard } from "@/components/ui";
import ConfirmDeleteButton from "@/components/ConfirmDeleteButton";
import { PageShell } from "@/components/layout";
import { applyProposal, deleteProposal, unapproveProposal } from "./actions";

export const metadata: Metadata = { title: "Proposals" };

const VIEWS = [
  ["", "All rows"],
  ["pending", "Pending"],
  ["approved", "Approved"],
] as const;

export default async function ProposalsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; error?: string; row?: string; applied?: string; approved?: string; imported?: string }>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const view = params.view ?? "";

  const items = await db.orm.public.ProposalItem.orderBy((p) => p.id.asc()).all();
  const pending = items.filter((i) => i.status === "PENDING");
  const approved = items.filter((i) => i.status === "APPROVED");

  const errorRow = params.error === "full" ? items.find((i) => i.id === Number(params.row)) : undefined;

  return (
    <PageShell
      eyebrow="Admin · Proposals"
      title="Office Proposals"
      description="Every row here is written into the proposal spreadsheet right away, in Ms. Cremar's format. Pending rows are yellow; approved rows are green."
      actions={
        <>
          <ButtonLink href="/admin/proposals/new">+ Add row</ButtonLink>
          {/* A plain <a> so the browser downloads the file. */}
          <a
            href="/admin/proposals/export"
            className="inline-flex items-center justify-center rounded-full bg-white px-4 py-[calc(--spacing(2)-1px)] text-base font-medium whitespace-nowrap text-gray-950 shadow-md ring-1 ring-black/10 hover:bg-gray-50"
          >
            Download spreadsheet (.xlsx)
          </a>
          <ButtonLink href="/admin/proposals/import" variant="secondary">
            Import spreadsheet
          </ButtonLink>
        </>
      }
    >
      <div className="grid gap-6 sm:grid-cols-3">
        <StatCard label="Rows in the spreadsheet" value={items.length} />
        <StatCard label="Pending" value={pending.length} hint="Yellow rows" />
        <StatCard label="Approved" value={approved.length} hint="Green rows (yellow in the spreadsheet)" />
      </div>

      {errorRow && (
        <p className="mt-6 rounded-lg bg-maroon-50 px-4 py-3 text-sm/6 font-medium text-maroon ring-1 ring-maroon/15">
          {errorRow.proposedOffice} is still full. Apply the row of the person moving out of it first (or end
          their assignment in Allocations), then try again.
        </p>
      )}
      {params.imported && (
        <p className="mt-6 rounded-lg bg-emerald-50 px-4 py-3 text-sm/6 text-emerald-700 ring-1 ring-emerald-600/20">
          Spreadsheet imported: {params.imported}.
        </p>
      )}
      {params.applied && (
        <p className="mt-6 rounded-lg bg-emerald-50 px-4 py-3 text-sm/6 text-emerald-700 ring-1 ring-emerald-600/20">
          Done. The office change is now in the system.
        </p>
      )}

      {/* View filter */}
      <div className="mt-8 flex flex-wrap gap-2">
        {VIEWS.map(([value, label]) => (
          <Link
            key={value || "all"}
            href={value ? `/admin/proposals?view=${value}` : "/admin/proposals"}
            className={`rounded-full px-4 py-1.5 text-sm/6 font-medium ring-1 ${
              view === value ? "bg-maroon text-white ring-maroon" : "bg-white text-gray-700 ring-black/10 hover:bg-gray-50"
            }`}
          >
            {label}
          </Link>
        ))}
      </div>

      <div className="mt-8 space-y-12">
        {SECTIONS.map((section) => {
          const rows = items
            .filter((i) => i.section === section)
            .filter((i) => (view === "pending" ? i.status === "PENDING" : view === "approved" ? i.status === "APPROVED" : true))
            // Waiting rows first, approved (yellow) rows underneath.
            .sort((a, b) => (a.status === b.status ? a.id - b.id : a.status === "PENDING" ? -1 : 1));

          return (
            <section key={section} id={section}>
              <Card className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-maroon px-6 py-4">
                  <h2 className="text-lg/7 font-medium text-white">{SECTION_TITLES[section]}</h2>
                  <Link
                    href={`/admin/proposals/new?section=${section}`}
                    className="rounded-full bg-white/15 px-3 py-1 text-sm/6 font-medium text-white ring-1 ring-white/30 hover:bg-white/25"
                  >
                    + Add to {SECTION_SHORT[section]}
                  </Link>
                </div>

                {rows.length === 0 ? (
                  <p className="px-6 py-8 text-sm/6 text-gray-500">
                    {view ? "No rows match this view." : "No rows yet."}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-[1200px] text-left text-sm/6">
                      <thead className="bg-gray-50 text-xs/5 font-semibold text-gray-600">
                        <tr>
                          {COLUMNS.map((column) => (
                            <th key={column} className="px-4 py-3">
                              {column}
                            </th>
                          ))}
                          <th className="px-4 py-3">Approval</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/5">
                        {rows.map((row, index) => {
                          const isApproved = row.status === "APPROVED";
                          return (
                            <tr
                              key={row.id}
                              id={`row-${row.id}`}
                              className={`scroll-mt-24 align-top ${
                                isApproved
                                  ? index % 2 ? "bg-emerald-100/70" : "bg-emerald-50"
                                  : index % 2 ? "bg-amber-100/60" : "bg-amber-50/70"
                              }`}
                            >
                              <td className="px-4 py-3 font-medium text-gray-950">{row.department}</td>
                              <td className="px-4 py-3 text-gray-700">{row.title}</td>
                              <td className="px-4 py-3 font-medium text-gray-950">{row.occupantName}</td>
                              <td className="px-4 py-3 text-gray-700">{row.tenureTrack}</td>
                              <td className="px-4 py-3 font-medium whitespace-nowrap text-gray-950">{row.proposedOffice}</td>
                              <td className="px-4 py-3 whitespace-nowrap text-gray-700">{row.officeType}</td>
                              <td className="px-4 py-3 text-gray-700">{row.previousOccupant}</td>
                              <td className="px-4 py-3 text-gray-700">{row.occupancyStatus}</td>
                              <td className="px-4 py-3 text-gray-700">{row.otherNotes}</td>
                              <td className="w-60 px-4 py-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  {isApproved ? (
                                    <Badge tone="green">Approved</Badge>
                                  ) : (
                                    <>
                                      <Badge tone="yellow">Pending</Badge>
                                      <ButtonLink href={`/admin/proposals/${row.id}/approve`} className="whitespace-nowrap">
                                        Approve
                                      </ButtonLink>
                                    </>
                                  )}
                                </div>
                                {isApproved && (
                                  <p className="mt-1 text-xs/5 text-gray-600">
                                    {formatDate(row.approvedAt)}
                                    {row.approvedBy ? ` · ${row.approvedBy}` : ""}
                                  </p>
                                )}

                                {isApproved && row.facultyId && row.officeId && (
                                  <div className="mt-2">
                                    {row.appliedAt ? (
                                      <p className="text-xs/5 text-emerald-800">✓ Applied {formatDate(row.appliedAt)}</p>
                                    ) : (
                                      <form action={applyProposal}>
                                        <input type="hidden" name="id" value={row.id} />
                                        <Button type="submit" variant="outline" className="whitespace-nowrap">
                                          Apply office change
                                        </Button>
                                      </form>
                                    )}
                                  </div>
                                )}

                                <div className="mt-2 flex flex-wrap items-center gap-x-3">
                                  <Link href={`/admin/proposals/${row.id}/edit`} className="text-sm/6 font-medium text-maroon hover:underline">
                                    Edit
                                  </Link>
                                  {isApproved && (
                                    <form action={unapproveProposal}>
                                      <input type="hidden" name="id" value={row.id} />
                                      <button type="submit" className="text-sm/6 font-medium text-gray-500 hover:underline">
                                        Undo approval
                                      </button>
                                    </form>
                                  )}
                                  <form action={deleteProposal}>
                                    <input type="hidden" name="id" value={row.id} />
                                    <ConfirmDeleteButton
                                      asLink
                                      name={`the row for ${row.occupantName}`}
                                      label="Delete"
                                      warning="It will also disappear from the spreadsheet."
                                    />
                                  </form>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </section>
          );
        })}
      </div>
    </PageShell>
  );
}
