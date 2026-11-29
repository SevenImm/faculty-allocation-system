"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RANK_LABELS, TENURE_LABELS } from "@/lib/labels";
import {
  Button,
  ButtonLink,
  Card,
  Field,
  inputClass,
  selectClass,
} from "@/components/ui";
import { createFacultyFromPdf, previewFacultyPdf } from "./actions";
import type { FacultyPdfDraft } from "@/lib/facultyPdf";

type DepartmentOption = { id: number; name: string };

export default function FacultyPdfImportForm({
  departments,
}: {
  departments: DepartmentOption[];
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [draft, setDraft] = useState<FacultyPdfDraft | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handlePreview() {
    if (!file) {
      setError("Choose a PDF file first.");
      return;
    }

    setBusy(true);
    setError("");
    const formData = new FormData();
    formData.set("file", file);
    const result = await previewFacultyPdf(formData);
    setBusy(false);

    if (!result.ok) {
      setDraft(null);
      setError(result.error);
      return;
    }
    setDraft(result.value);
  }

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result = await createFacultyFromPdf(new FormData(event.currentTarget));
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.push("/admin");
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <Card className="p-7 sm:p-10">
        <h2 className="text-base/6 font-medium text-gray-950">Faculty profile PDF</h2>
        <p className="mt-1 text-sm/5 text-gray-600">
          Select a text-based PDF up to 4 MB. Scanned PDFs are not supported.
        </p>
        <label className="mt-6 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-gold-200 bg-gold-50 px-6 py-10 text-center hover:border-gold">
          <span className="text-sm/6 font-medium text-gray-950">
            {file ? file.name : "Choose a PDF file"}
          </span>
          <span className="text-xs/5 text-gray-500">PDF only, up to 4 MB</span>
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="mt-4 block w-full max-w-xs text-sm text-gray-700 file:mr-3 file:rounded-full file:border-0 file:bg-maroon file:px-4 file:py-1.5 file:text-sm file:font-medium file:text-white hover:file:bg-maroon-800"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setDraft(null);
              setError("");
            }}
          />
        </label>
        <div className="mt-8 flex justify-end">
          <Button type="button" disabled={busy || !file} onClick={handlePreview}>
            {busy ? "Reading PDF..." : "Read PDF"}
          </Button>
        </div>
      </Card>

      {error && (
        <p role="alert" className="rounded-lg bg-maroon-50 px-5 py-4 text-sm/6 font-medium text-maroon ring-1 ring-maroon/15">
          {error}
        </p>
      )}

      {draft && (
        <Card className="p-7 sm:p-10">
          <h2 className="text-base/6 font-medium text-gray-950">Review extracted details</h2>
          <p className="mt-1 text-sm/5 text-gray-600">
            Check each value before creating the faculty profile.
          </p>
          <form onSubmit={handleCreate} className="mt-6 space-y-6">
            <div className="grid gap-6 sm:grid-cols-2">
              <Field label="First Name" htmlFor="firstName">
                <input
                  id="firstName"
                  name="firstName"
                  required
                  value={draft.firstName}
                  onChange={(event) => setDraft({ ...draft, firstName: event.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label="Last Name" htmlFor="lastName">
                <input
                  id="lastName"
                  name="lastName"
                  required
                  value={draft.lastName}
                  onChange={(event) => setDraft({ ...draft, lastName: event.target.value })}
                  className={inputClass}
                />
              </Field>
            </div>

            <Field label="Email" htmlFor="email" hint="Optional.">
              <input
                id="email"
                name="email"
                type="email"
                value={draft.email}
                onChange={(event) => setDraft({ ...draft, email: event.target.value })}
                className={inputClass}
              />
            </Field>

            <Field label="Department" htmlFor="departmentId">
              <select
                id="departmentId"
                name="departmentId"
                required
                value={draft.departmentId}
                onChange={(event) => setDraft({ ...draft, departmentId: event.target.value })}
                className={selectClass}
              >
                <option value="" disabled>Select Department</option>
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>{department.name}</option>
                ))}
              </select>
            </Field>

            <div className="grid gap-6 sm:grid-cols-2">
              <Field label="Tenure Status" htmlFor="tenureStatus">
                <select
                  id="tenureStatus"
                  name="tenureStatus"
                  required
                  value={draft.tenureStatus}
                  onChange={(event) => setDraft({ ...draft, tenureStatus: event.target.value })}
                  className={selectClass}
                >
                  <option value="" disabled>Select Tenure Status</option>
                  {Object.entries(TENURE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </Field>
              <Field label="Faculty Rank" htmlFor="facultyRank">
                <select
                  id="facultyRank"
                  name="facultyRank"
                  required
                  value={draft.facultyRank}
                  onChange={(event) => setDraft({ ...draft, facultyRank: event.target.value })}
                  className={selectClass}
                >
                  <option value="" disabled>Select Faculty Rank</option>
                  {Object.entries(RANK_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </Field>
            </div>

            <Field label="Other Notes" htmlFor="otherNotes" hint="Optional.">
              <textarea
                id="otherNotes"
                name="otherNotes"
                rows={4}
                value={draft.otherNotes}
                onChange={(event) => setDraft({ ...draft, otherNotes: event.target.value })}
                className={inputClass}
              />
            </Field>

            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
              <ButtonLink href="/admin" variant="outline">Cancel</ButtonLink>
              <Button type="submit" disabled={busy}>
                {busy ? "Creating..." : "Create Faculty Profile"}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}