"use client";

/**
 * Form for one row of the proposal spreadsheet.
 *
 * Laid out horizontally: occupant | proposed office | previous occupant,
 * with a live summary of the row on top.
 *
 * The occupant and office boxes are typeable lists: typing or picking a
 * known faculty member fills Department, Title and Tenure; typing or
 * picking a known office fills Office Type, Previous Occupant and Status.
 * Anything else can be typed freely ("In Progress", a new office...).
 */

import { useActionState, useState, type ReactNode } from "react";
import { saveProposal, type ProposalFormState } from "./actions";
import type { FacultyOption, OfficeOption } from "./formOptions";
import { Button, ButtonLink, Field, inputClass } from "@/components/ui";

type Values = {
  section: string;
  department: string;
  title: string;
  occupantName: string;
  tenureTrack: string;
  proposedOffice: string;
  officeType: string;
  previousOccupant: string;
  occupancyStatus: string;
  otherNotes: string;
  facultyId: string;
  officeId: string;
};

const SECTION_OPTIONS = [
  ["NEW_HIRE", "New Faculty Hires"],
  ["PROMOTION_TRANSFER", "Promotions / Transfers"],
  ["ONGOING_SEARCH", "Ongoing Faculty Searches"],
];

function Summary({
  label,
  main,
  sub,
  linked,
  strong = false,
}: {
  label: string;
  main: string;
  sub?: string;
  linked?: string;
  strong?: boolean;
}) {
  return (
    <div className={`min-w-0 rounded-xl bg-white p-4 ring-1 ${strong ? "ring-maroon/30" : "ring-black/5"}`}>
      <p className="text-xs/5 font-medium text-gray-500">{label}</p>
      <p className={`truncate text-lg/7 font-medium ${strong ? "text-maroon" : "text-gray-950"}`}>{main}</p>
      {sub && <p className="truncate text-sm/6 text-gray-600">{sub}</p>}
      {linked && <p className="text-xs/5 text-gray-500">{linked}</p>}
    </div>
  );
}

function Arrow({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center justify-center gap-1 text-xs/5 font-medium text-gray-500 md:flex-col">
      <span aria-hidden className="text-lg text-gray-400 md:rotate-0">→</span>
      {children}
    </div>
  );
}

function occupancy(office: OfficeOption | undefined, movingFacultyId: string) {
  if (!office) return null;
  const others = office.occupants.filter((o) => String(o.facultyId) !== movingFacultyId);
  if (others.length === 0) {
    return { previousOccupant: "Vacant / Unknown Previous Occ", occupancyStatus: "Currently Empty" };
  }
  return {
    previousOccupant: others.map((o) => `${o.lastName}, ${o.firstName}`).join(" / "),
    occupancyStatus: `Currently ${others.map((o) => `${o.firstName} ${o.lastName}`).join(" and ")}'s Office`,
  };
}

export function ProposalForm({
  id,
  initial,
  faculty,
  offices,
  departmentCodes,
}: {
  id?: number;
  initial: Values;
  faculty: FacultyOption[];
  offices: OfficeOption[];
  departmentCodes: string[];
}) {
  const [state, action, pending] = useActionState<ProposalFormState, FormData>(saveProposal, undefined);
  const [values, setValues] = useState<Values>(initial);
  const set = (patch: Partial<Values>) => setValues((v) => ({ ...v, ...patch }));

  // Typing (or picking from the list) a known faculty member fills their row.
  function typeOccupant(value: string) {
    const person = faculty.find((f) => f.occupantName.toLowerCase() === value.trim().toLowerCase());
    if (!person) return set({ occupantName: value, facultyId: "" });
    const office = offices.find((o) => String(o.id) === values.officeId);
    set({
      occupantName: person.occupantName,
      facultyId: String(person.id),
      department: person.department,
      title: values.title && values.facultyId === String(person.id) ? values.title : person.title,
      tenureTrack: person.tenureTrack,
      ...(occupancy(office, String(person.id)) ?? {}),
    });
  }

  // Typing (or picking) a known office fills its type and who is in it now.
  function typeOffice(value: string) {
    const office = offices.find((o) => o.label.toLowerCase() === value.trim().toLowerCase());
    if (!office) return set({ proposedOffice: value, officeId: "" });
    set({
      proposedOffice: office.label,
      officeId: String(office.id),
      officeType: office.officeType,
      ...(occupancy(office, values.facultyId) ?? {}),
    });
  }

  const text = (name: keyof Values, label: string, hint?: string, list?: string) => (
    <Field label={label} htmlFor={name} hint={hint}>
      <input
        id={name}
        name={name}
        list={list}
        value={values[name]}
        onChange={(e) => set({ [name]: e.target.value } as Partial<Values>)}
        className={inputClass}
      />
    </Field>
  );

  const linkedPerson = faculty.find((f) => String(f.id) === values.facultyId);
  const linkedOffice = offices.find((o) => String(o.id) === values.officeId);

  return (
    <form action={action} className="space-y-8">
      {id && <input type="hidden" name="id" value={id} />}
      <input type="hidden" name="facultyId" value={values.facultyId} />
      <input type="hidden" name="officeId" value={values.officeId} />

      <input type="hidden" name="section" value={values.section} />

      {/* ---------- Section ---------- */}
      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Section">
        <span className="mr-1 text-sm/6 font-medium text-gray-950">Section:</span>
        {SECTION_OPTIONS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={values.section === value}
            onClick={() => set({ section: value })}
            className={`rounded-full px-4 py-1.5 text-sm/6 font-medium ring-1 ${
              values.section === value
                ? "bg-maroon text-white ring-maroon"
                : "bg-white text-gray-700 ring-black/10 hover:bg-gray-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* ---------- Live summary of the row ---------- */}
      <div className="grid items-stretch gap-3 rounded-2xl bg-gray-50 p-4 ring-1 ring-black/5 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
        <Summary
          label="Proposed occupant"
          main={values.occupantName || "—"}
          sub={[values.title, values.department, values.tenureTrack].filter(Boolean).join(" · ")}
          linked={linkedPerson ? "In the system" : values.occupantName ? "Not in the system" : ""}
        />
        <Arrow>moves into</Arrow>
        <Summary
          label="Proposed office"
          main={values.proposedOffice || "—"}
          sub={values.officeType}
          linked={linkedOffice ? `${linkedOffice.status} · capacity ${linkedOffice.capacity}` : values.proposedOffice ? "Not a known office" : ""}
          strong
        />
        <Arrow>currently</Arrow>
        <Summary
          label="Previous occupant"
          main={values.previousOccupant || "—"}
          sub={values.occupancyStatus}
        />
      </div>

      {/* ---------- The three parts side by side ---------- */}
      <div className="grid gap-6 lg:grid-cols-3">
        <fieldset className="space-y-4 rounded-xl p-5 ring-1 ring-black/10">
          <legend className="sr-only">1 · Proposed occupant</legend>
          <h3 aria-hidden="true" className="flex items-center gap-2 border-b border-black/5 pb-3 text-sm/6 font-semibold text-gray-950">
            <span className="flex size-6 items-center justify-center rounded-full bg-maroon text-xs font-semibold text-white">1</span>
            Proposed occupant
          </h3>
          <Field
            label="Proposed Occupant"
            htmlFor="occupantName"
            hint="Type a name (Last, First) — pick from the list to fill the rest — or e.g. “In Progress”."
          >
            <input
              id="occupantName"
              name="occupantName"
              list="faculty-names"
              autoComplete="off"
              value={values.occupantName}
              onChange={(e) => typeOccupant(e.target.value)}
              className={inputClass}
            />
          </Field>
          {text("title", "Title", "e.g. Assistant Professor of Sociology.")}
          <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {text("department", "Department", undefined, "department-codes")}
            {text("tenureTrack", "Tenure/ Non-Tenure Track", undefined, "tenure-options")}
          </div>
        </fieldset>

        <fieldset className="space-y-4 rounded-xl p-5 ring-1 ring-maroon/30">
          <legend className="sr-only">2 · Proposed office</legend>
          <h3 aria-hidden="true" className="flex items-center gap-2 border-b border-black/5 pb-3 text-sm/6 font-semibold text-maroon">
            <span className="flex size-6 items-center justify-center rounded-full bg-maroon text-xs font-semibold text-white">2</span>
            Proposed office
          </h3>
          <Field label="Proposed Office" htmlFor="proposedOffice" hint="Type or pick, e.g. AIC 319. Picking fills the type and who is in it now.">
            <input
              id="proposedOffice"
              name="proposedOffice"
              list="office-labels"
              autoComplete="off"
              value={values.proposedOffice}
              onChange={(e) => typeOffice(e.target.value)}
              className={inputClass}
            />
          </Field>
          {text("officeType", "Office Type", undefined, "office-types")}
          {linkedOffice && (
            <p className="text-xs/5 text-gray-600">
              {linkedOffice.occupants.length > 0
                ? `In it now: ${linkedOffice.occupants.map((o) => `${o.firstName} ${o.lastName}`).join(", ")}`
                : "Nobody is assigned to it now."}
            </p>
          )}
        </fieldset>

        <fieldset className="space-y-4 rounded-xl p-5 ring-1 ring-black/10">
          <legend className="sr-only">3 · Previous occupant</legend>
          <h3 aria-hidden="true" className="flex items-center gap-2 border-b border-black/5 pb-3 text-sm/6 font-semibold text-gray-950">
            <span className="flex size-6 items-center justify-center rounded-full bg-maroon text-xs font-semibold text-white">3</span>
            Previous occupant
          </h3>
          {text("previousOccupant", "Previous Occupant", "Filled from the office; type to change.")}
          {text("occupancyStatus", "Status", "e.g. Currently Empty.")}
          <Field label="Other Notes" htmlFor="otherNotes" hint="e.g. retires this August 15.">
            <textarea
              id="otherNotes"
              name="otherNotes"
              rows={2}
              value={values.otherNotes}
              onChange={(e) => set({ otherNotes: e.target.value })}
              className={inputClass}
            />
          </Field>
        </fieldset>
      </div>

      <datalist id="faculty-names">
        {faculty.map((f) => (
          <option key={f.id} value={f.occupantName}>
            {`${f.department} · ${f.title}${f.hasOffice ? "" : " · no office"}`}
          </option>
        ))}
      </datalist>
      <datalist id="office-labels">
        {offices.map((o) => (
          <option key={o.id} value={o.label}>
            {`${o.officeType} · ${o.occupants.length ? o.occupants.map((x) => x.lastName).join(", ") : "empty"}${o.status !== "Available" ? ` · ${o.status}` : ""}`}
          </option>
        ))}
      </datalist>
      <datalist id="department-codes">
        {departmentCodes.map((code) => (
          <option key={code} value={code} />
        ))}
      </datalist>
      <datalist id="tenure-options">
        {["Tenure Track", "Non-Tenure Track", "Tenured", "Staff"].map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <datalist id="office-types">
        {["Window", "No Window", "Cubicle"].map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>

      {state?.error && (
        <p role="alert" className="rounded-lg bg-maroon-50 px-3 py-2 text-sm/5 font-medium text-maroon ring-1 ring-maroon/15">
          {state.error}
        </p>
      )}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <ButtonLink href="/admin/proposals" variant="outline">
          Cancel
        </ButtonLink>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : id ? "Save row" : "Add to proposal"}
        </Button>
      </div>
    </form>
  );
}
