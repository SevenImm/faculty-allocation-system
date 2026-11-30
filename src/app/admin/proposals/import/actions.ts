"use server";

/** Server Actions for importing a proposal spreadsheet back into the system. */

import { requireAdmin } from "@/lib/auth/dal";
import { logChange } from "@/lib/history";
import { importProposalSheet, parseProposalSheet, type ProposalImportReport } from "@/lib/proposals";

export type ProposalImportResult = { ok: true; report: ProposalImportReport } | { ok: false; error: string };

async function run(formData: FormData, apply: boolean): Promise<ProposalImportResult> {
  const me = await requireAdmin();

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Please choose an .xlsx file first." };
  if (!file.name.toLowerCase().endsWith(".xlsx")) return { ok: false, error: "Only .xlsx files are supported." };

  try {
    const rows = await parseProposalSheet(await file.arrayBuffer());
    const report = await importProposalSheet(rows, {
      apply,
      removeMissing: formData.get("removeMissing") === "on",
      actor: me.name,
    });
    if (apply) {
      await logChange({
        action: "Imported proposal spreadsheet",
        entity: "Import",
        details: `${file.name}: ${report.toAdd.length} added, ${report.toUpdate.length} updated${report.removed ? `, ${report.toRemove.length} removed` : ""}`,
      });
    }
    return { ok: true, report };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not read the file." };
  }
}

export async function previewProposalImport(formData: FormData) {
  return run(formData, false);
}

export async function applyProposalImport(formData: FormData) {
  return run(formData, true);
}
