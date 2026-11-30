"use client";

/**
 * Import a proposal spreadsheet (two-way sync).
 *
 * Preview first: it lists the rows that will be added, updated (including
 * rows that became yellow = approved) and the rows that are in the system
 * but not in the file. Those are only deleted if the box is checked.
 */

import { useRef, useState } from "react";
import { applyProposalImport, previewProposalImport, type ProposalImportResult } from "./actions";
import { Button, ButtonLink, Card } from "@/components/ui";

function List({ title, items, tone, note }: { title: string; items: string[]; tone: "green" | "gold" | "maroon"; note?: string }) {
  if (items.length === 0) return null;
  const color = { green: "text-emerald-700 marker:text-emerald-500", gold: "text-gray-800 marker:text-gold", maroon: "text-maroon marker:text-maroon" }[tone];
  return (
    <div className="mt-6">
      <h3 className={`text-sm/6 font-medium ${tone === "maroon" ? "text-maroon" : "text-gray-950"}`}>
        {title} ({items.length})
      </h3>
      {note && <p className="text-xs/5 text-gray-500">{note}</p>}
      <ul className={`mt-2 list-disc space-y-1 pl-6 text-sm/6 ${color}`}>
        {items.map((item, i) => (
          <li key={`${item}-${i}`}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

export function ProposalImportForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [result, setResult] = useState<ProposalImportResult | null>(null);
  const [busy, setBusy] = useState(false);

  async function handle(action: typeof previewProposalImport) {
    if (!formRef.current) return;
    setBusy(true);
    setResult(await action(new FormData(formRef.current)));
    setBusy(false);
  }

  const report = result?.ok ? result.report : null;
  const changes = report ? report.toAdd.length + report.toUpdate.length + report.toRemove.length : 0;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <Card>
        <form ref={formRef} onSubmit={(e) => e.preventDefault()} className="p-7 sm:p-10">
          <h2 className="text-base/6 font-medium text-gray-950">Proposal spreadsheet</h2>
          <p className="mt-1 text-sm/5 text-gray-600">
            The “Approved Faculty Office Spaces” file (.xlsx), for example after the Dean&apos;s office marked rows in
            yellow. Nothing changes until you press Import.
          </p>
          <label className="mt-6 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-gold-200 bg-gold-50 px-6 py-10 text-center hover:border-gold">
            <span className="text-sm/6 font-medium text-gray-950">Click to choose a file</span>
            <span className="text-xs/5 text-gray-500">Excel .xlsx only</span>
            <input
              type="file"
              name="file"
              accept=".xlsx"
              className="mt-4 block w-full max-w-xs text-sm text-gray-700 file:mr-3 file:rounded-full file:border-0 file:bg-maroon file:px-4 file:py-1.5 file:text-sm file:font-medium file:text-white"
              onChange={() => setResult(null)}
            />
          </label>

          {report && !report.applied && report.toRemove.length > 0 && (
            <label className="mt-6 flex items-start gap-3 rounded-xl bg-maroon-50 p-4 text-sm/6 text-gray-800 ring-1 ring-maroon/15">
              <input type="checkbox" name="removeMissing" className="mt-1 size-4 accent-maroon" />
              <span>
                <span className="font-medium text-maroon">
                  Also delete the {report.toRemove.length} row{report.toRemove.length === 1 ? "" : "s"} that{" "}
                  {report.toRemove.length === 1 ? "is" : "are"} not in this file.
                </span>{" "}
                Leave it unchecked to only add and update.
              </span>
            </label>
          )}

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant={report && !report.applied && changes > 0 ? "secondary" : "primary"}
              disabled={busy}
              onClick={() => handle(previewProposalImport)}
            >
              {busy ? "Working…" : "Preview"}
            </Button>
            {report && !report.applied && changes > 0 && (
              <Button type="button" disabled={busy} onClick={() => handle(applyProposalImport)}>
                Import
              </Button>
            )}
          </div>
        </form>
      </Card>

      {result && !result.ok && (
        <p role="alert" className="rounded-xl bg-maroon-50 px-5 py-4 text-sm/6 font-medium text-maroon ring-1 ring-maroon/15">
          {result.error}
        </p>
      )}

      {report && (
        <Card className="p-7 sm:p-10">
          <p className="text-sm/6 font-medium text-gray-950">
            {report.applied ? "Import complete." : "Preview — nothing saved yet."} {report.inFile} rows in the file.
          </p>
          {changes === 0 && <p className="mt-2 text-sm/6 text-gray-600">The proposals already match this file.</p>}
          <List title={report.applied ? "Added" : "Will add"} items={report.toAdd} tone="green" />
          <List title={report.applied ? "Updated" : "Will update"} items={report.toUpdate} tone="gold" />
          <List
            title={report.removed ? "Deleted" : "In the system but not in the file"}
            items={report.toRemove}
            tone="maroon"
            note={report.removed ? undefined : "Deleted only if you check the box above before importing."}
          />
          {report.applied && (
            <div className="mt-8">
              <ButtonLink href="/admin/proposals">Back to Proposals</ButtonLink>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
