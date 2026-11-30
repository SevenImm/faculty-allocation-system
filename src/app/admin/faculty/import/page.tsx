/** Old address of the PDF import (Arturo's first version); it moved to /admin/documents. */

import { redirect } from "next/navigation";

export default function OldFacultyImportPage() {
  redirect("/admin/documents");
}
