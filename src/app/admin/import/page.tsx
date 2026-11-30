/**
 * Import Spreadsheet Page
 *
 * Lets the administrator upload the master spreadsheet
 * ("Current Faculty Office Spaces") and add any offices, faculty and
 * current assignments that are not in the system yet.
 *
 * Existing records are never duplicated. For records that already exist,
 * the details the spreadsheet owns are updated: office notes ("Other
 * Notes" column) and office type, and faculty rank / tenure. Office
 * moves are only reported (they go through Proposals).
 */

import { ButtonLink } from "@/components/ui";
import { PageShell } from "@/components/layout";
import ImportForm from "./ImportForm";

export default function ImportPage() {
  return (
    <PageShell
      eyebrow="Admin · Data"
      title="Import Spreadsheet"
      description="Upload the Current Faculty Office Spaces file (.xlsx). Press Preview to see what will change, then Import. Missing offices, faculty and assignments are added; existing offices get their notes and office type updated, and existing faculty their rank and tenure. Columns can be in any order. The “Other Notes” column is the office’s notes."
      actions={
        <ButtonLink href="/admin" variant="secondary">
          Back to Dashboard
        </ButtonLink>
      }
    >
      <ImportForm />
    </PageShell>
  );
}
