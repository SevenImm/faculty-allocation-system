/**
 * Upload Document (PDF)  (/admin/documents)
 *
 * Reads an offer letter, promotion letter or notice of resignation,
 * finds the person in the system and proposes the change; the
 * administrator confirms before anything is saved.
 */

import type { Metadata } from "next";
import { db } from "@/prisma/db";
import { requireAdmin } from "@/lib/auth/dal";
import { ButtonLink } from "@/components/ui";
import { PageShell } from "@/components/layout";
import { DocumentImporter } from "./DocumentImporter";

export const metadata: Metadata = { title: "Upload Document" };
export const runtime = "nodejs";

export default async function DocumentsPage() {
  await requireAdmin();
  const departments = await db.orm.public.Department.all();

  return (
    <PageShell
      eyebrow="Admin · Faculty"
      title="Upload Document (PDF)"
      description="Upload an offer letter, promotion letter or notice of resignation. The system reads it, finds the person, and asks you to confirm the change."
      actions={
        <ButtonLink href="/admin" variant="secondary">
          Back to Dashboard
        </ButtonLink>
      }
    >
      <DocumentImporter departments={departments.map((d) => ({ id: d.id, name: d.name }))} />
    </PageShell>
  );
}
