/** Import proposal spreadsheet  (/admin/proposals/import) */

import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/dal";
import { ButtonLink } from "@/components/ui";
import { PageShell } from "@/components/layout";
import { ProposalImportForm } from "./ProposalImportForm";

export const metadata: Metadata = { title: "Import proposals" };

export default async function ProposalImportPage() {
  await requireAdmin();
  return (
    <PageShell
      eyebrow="Admin · Proposals"
      title="Import proposal spreadsheet"
      description="Bring an edited proposal spreadsheet back in. New rows are added, changed rows are updated, and yellow rows are marked approved. Rows that are missing from the file are only deleted if you confirm."
      actions={
        <ButtonLink href="/admin/proposals" variant="secondary">
          Back to Proposals
        </ButtonLink>
      }
    >
      <ProposalImportForm />
    </PageShell>
  );
}
