import { ButtonLink, PageShell } from "@/components/ui";
import { db } from "@/prisma/db";
import FacultyPdfImportForm from "./FacultyPdfImportForm";

export const runtime = "nodejs";

export default async function ImportFacultyPdfPage() {
  const departments = await db.orm.public.Department.select("id", "name").all();

  return (
    <PageShell
      eyebrow="Admin · Faculty"
      title="Import Faculty PDF"
      description="Read profile details from a PDF, review the extracted information, then create the faculty record."
      actions={
        <ButtonLink href="/admin" variant="secondary">
          Back to Dashboard
        </ButtonLink>
      }
    >
      <FacultyPdfImportForm departments={departments} />
    </PageShell>
  );
}