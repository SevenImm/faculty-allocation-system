"use client";

/**
 * Upload Document (PDF): read a letter, find the person, then confirm.
 *
 *   Offer letter  -> "No staff member with this name exists. Add them?"
 *   Promotion     -> "X will change from Assistant Professor to Associate Professor. Confirm?"
 *   Resignation   -> "X (office LBV 325) resigns. Remove from the system?"
 *
 * Nothing changes until the administrator presses the confirm button.
 */

import { useState } from "react";
import Link from "next/link";
import { RANK_LABELS, TENURE_LABELS } from "@/lib/labels";
import { DOCUMENT_LABELS } from "@/lib/documents.shared";
import { Badge, Button, ButtonLink, Card, Field, inputClass, selectClass } from "@/components/ui";
import {
  addFromOffer,
  applyPromotion,
  lookUpFaculty,
  readDocument,
  removeFromResignation,
  type PersonSummary,
  type ReadResult,
} from "./actions";

type Department = { id: number; name: string };

type Done =
  | { kind: "added"; id: number; name: string }
  | { kind: "promoted"; id: number; name: string; from: string; to: string }
  | { kind: "removed"; name: string; office: string | null };

export function DocumentImporter({ departments }: { departments: Department[] }) {
  const [file, setFile] = useState<File | null>(null);
  const [read, setRead] = useState<ReadResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [inputKey, setInputKey] = useState(0); // changing it clears the file input

  async function handleRead() {
    if (!file) return setError("Choose a PDF file first.");
    setBusy(true);
    setError("");
    setDone(null);
    const formData = new FormData();
    formData.set("file", file);
    const result = await readDocument(formData);
    setBusy(false);
    if (!result.ok) {
      setRead(null);
      return setError(result.error);
    }
    setRead(result.value);
  }

  function reset() {
    setFile(null);
    setRead(null);
    setDone(null);
    setError("");
    setInputKey((k) => k + 1);
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      {/* ---------- Step 1: upload ---------- */}
      <Card className="p-7 sm:p-10">
        <h2 className="text-base/6 font-medium text-gray-950">1. Choose the letter</h2>
        <p className="mt-1 text-sm/5 text-gray-600">
          Offer letter (new hire), promotion letter or notice of resignation. Text-based PDF, up to 4 MB.
        </p>
        <label className="mt-6 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-gold-200 bg-gold-50 px-6 py-10 text-center hover:border-gold">
          <span className="text-sm/6 font-medium text-gray-950">{file ? file.name : "Choose a PDF file"}</span>
          <span className="text-xs/5 text-gray-500">PDF only, up to 4 MB</span>
          <input
            key={inputKey}
            type="file"
            accept="application/pdf,.pdf"
            className="mt-4 block w-full max-w-xs text-sm text-gray-700 file:mr-3 file:rounded-full file:border-0 file:bg-maroon file:px-4 file:py-1.5 file:text-sm file:font-medium file:text-white hover:file:bg-maroon-800"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setRead(null);
              setDone(null);
              setError("");
            }}
          />
        </label>
        <div className="mt-8 flex justify-end">
          <Button type="button" disabled={busy || !file} onClick={handleRead}>
            {busy && !read ? "Reading PDF…" : "Read document"}
          </Button>
        </div>
      </Card>

      {error && (
        <p role="alert" className="rounded-lg bg-maroon-50 px-5 py-4 text-sm/6 font-medium text-maroon ring-1 ring-maroon/15">
          {error}
        </p>
      )}

      {done && <DoneCard done={done} reset={reset} />}

      {read && !done && (
        <ResultCard
          key={read.fileName}
          read={read}
          departments={departments}
          busy={busy}
          setBusy={setBusy}
          setError={setError}
          setDone={setDone}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function ResultCard({
  read,
  departments,
  busy,
  setBusy,
  setError,
  setDone,
}: {
  read: ReadResult;
  departments: Department[];
  busy: boolean;
  setBusy: (b: boolean) => void;
  setError: (e: string) => void;
  setDone: (d: Done) => void;
}) {
  const { doc } = read;
  const [type, setType] = useState(doc.type);
  const [person, setPerson] = useState<PersonSummary | null>(read.matches[0] ?? null);
  const [fields, setFields] = useState({
    firstName: doc.firstName,
    lastName: doc.lastName,
    email: "",
    departmentId: doc.departmentId,
    facultyRank: doc.facultyRank,
    tenureStatus: doc.tenureStatus,
    otherNotes: [doc.title, doc.effectiveDate && `Starts ${doc.effectiveDate}`].filter(Boolean).join(" — "),
  });
  const set = (patch: Partial<typeof fields>) => setFields((f) => ({ ...f, ...patch }));

  async function pick(id: string) {
    setPerson(id ? await lookUpFaculty(Number(id)) : null);
  }

  async function submit(action: (fd: FormData) => Promise<{ ok: boolean; error?: string; value?: unknown }>, fd: FormData, onDone: (value: never) => void) {
    setBusy(true);
    setError("");
    const result = await action(fd);
    setBusy(false);
    if (!result.ok) return setError(result.error ?? "Something went wrong.");
    onDone(result.value as never);
  }

  const fullName = `${doc.firstName} ${doc.lastName}`.trim() || "this person";

  return (
    <Card className="relative overflow-hidden p-7 sm:p-10">
      <div className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-gold to-maroon" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base/6 font-medium text-gray-950">2. What the document says</h2>
        <Badge tone={type === "UNKNOWN" ? "gray" : "gold"}>{DOCUMENT_LABELS[type]}</Badge>
      </div>

      <dl className="mt-5 grid gap-4 text-sm/6 sm:grid-cols-2">
        <div>
          <dt className="text-gray-500">Name in the document</dt>
          <dd className="font-medium text-gray-950">{fullName}</dd>
        </div>
        {doc.title && (
          <div>
            <dt className="text-gray-500">{type === "PROMOTION" ? "New rank" : "Title / position"}</dt>
            <dd className="font-medium text-gray-950">{doc.title}</dd>
          </div>
        )}
        {doc.departmentText && (
          <div>
            <dt className="text-gray-500">Department</dt>
            <dd className="font-medium text-gray-950">{doc.departmentText}</dd>
          </div>
        )}
        {doc.effectiveDate && (
          <div>
            <dt className="text-gray-500">
              {type === "RESIGNATION" ? "Last day" : type === "PROMOTION" ? "Effective" : "Starts"}
            </dt>
            <dd className="font-medium text-gray-950">{doc.effectiveDate}</dd>
          </div>
        )}
      </dl>
      {doc.details.length > 0 && (
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm/6 text-gray-600 marker:text-gold">
          {doc.details.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}

      <div className="mt-6">
        <Field label="Document type" htmlFor="docType" hint="Change it if it was not recognized correctly.">
          <select id="docType" value={type} onChange={(e) => setType(e.target.value as typeof type)} className={selectClass}>
            <option value="OFFER">Offer letter (new hire)</option>
            <option value="PROMOTION">Promotion letter</option>
            <option value="RESIGNATION">Notice of resignation</option>
            <option value="UNKNOWN">Other / unknown</option>
          </select>
        </Field>
      </div>

      <hr className="my-8 border-black/5" />
      <h2 className="text-base/6 font-medium text-gray-950">3. Confirm</h2>

      {/* ================= OFFER ================= */}
      {type === "OFFER" &&
        (read.matches.length > 0 ? (
          <div className="mt-4 rounded-xl bg-gold-50 p-5 ring-1 ring-gold-200">
            <p className="font-medium text-gray-950">
              A staff member with this name already exists, so nothing will be added.
            </p>
            <ul className="mt-3 space-y-2">
              {read.matches.map((m) => (
                <li key={m.id} className="text-sm/6 text-gray-700">
                  <span className="font-medium text-gray-950">{m.name}</span> · {m.rank} · {m.department}
                  {m.office ? ` · ${m.office}` : " · no office"}
                  {m.match === "likely" && <span className="ml-2"><Badge tone="gray">similar name</Badge></span>}
                  <span className="ml-3">
                    <Link href={`/admin/faculty/${m.id}/edit`} className="font-medium text-maroon hover:underline">
                      Open
                    </Link>
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <ButtonLink
                variant="secondary"
                href={`/admin/proposals/new?section=NEW_HIRE&facultyId=${read.matches[0].id}&title=${encodeURIComponent(doc.title)}`}
              >
                Add to New Faculty Hires proposal
              </ButtonLink>
            </div>
          </div>
        ) : (
          <form
            className="mt-4 space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              submit(addFromOffer, new FormData(e.currentTarget), (v: { id: number; name: string }) =>
                setDone({ kind: "added", ...v })
              );
            }}
          >
            <p className="rounded-xl bg-emerald-50 px-5 py-4 text-sm/6 text-emerald-800 ring-1 ring-emerald-600/20">
              <span className="font-medium">No staff member named {fullName} exists.</span> Do you want to add them?
              Check the details first.
            </p>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="First name" htmlFor="firstName">
                <input id="firstName" name="firstName" required value={fields.firstName} onChange={(e) => set({ firstName: e.target.value })} className={inputClass} />
              </Field>
              <Field label="Last name" htmlFor="lastName">
                <input id="lastName" name="lastName" required value={fields.lastName} onChange={(e) => set({ lastName: e.target.value })} className={inputClass} />
              </Field>
            </div>
            <Field label="Department" htmlFor="departmentId">
              <select id="departmentId" name="departmentId" required value={fields.departmentId} onChange={(e) => set({ departmentId: e.target.value })} className={selectClass}>
                <option value="" disabled>Select department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Rank" htmlFor="facultyRank">
                <select id="facultyRank" name="facultyRank" required value={fields.facultyRank} onChange={(e) => set({ facultyRank: e.target.value })} className={selectClass}>
                  <option value="" disabled>Select rank</option>
                  {Object.entries(RANK_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </Field>
              <Field label="Tenure" htmlFor="tenureStatus">
                <select id="tenureStatus" name="tenureStatus" required value={fields.tenureStatus} onChange={(e) => set({ tenureStatus: e.target.value })} className={selectClass}>
                  <option value="" disabled>Select tenure</option>
                  {Object.entries(TENURE_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Email" htmlFor="email" hint="Optional. Offer letters don't include it.">
              <input id="email" name="email" type="email" value={fields.email} onChange={(e) => set({ email: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Faculty notes" htmlFor="otherNotes" hint="Saved on the faculty member (not the office).">
              <textarea id="otherNotes" name="otherNotes" rows={2} value={fields.otherNotes} onChange={(e) => set({ otherNotes: e.target.value })} className={inputClass} />
            </Field>
            <div className="flex justify-end">
              <Button type="submit" disabled={busy}>
                {busy ? "Adding…" : "Yes, add faculty member"}
              </Button>
            </div>
          </form>
        ))}

      {/* ================= PROMOTION / RESIGNATION: who ================= */}
      {(type === "PROMOTION" || type === "RESIGNATION") && (
        <div className="mt-4 space-y-5">
          {read.matches.length === 0 && (
            <p className="rounded-xl bg-gold-50 px-5 py-4 text-sm/6 text-gray-800 ring-1 ring-gold-200">
              No faculty member named <span className="font-medium">{fullName}</span> was found. Pick the right person
              below if the name is written differently.
            </p>
          )}
          <Field
            label={read.matches.length > 1 ? "Several people match — choose one" : "Faculty member"}
            htmlFor="who"
          >
            <select id="who" value={person?.id ?? ""} onChange={(e) => pick(e.target.value)} className={selectClass}>
              <option value="">Choose…</option>
              {read.matches.length > 0 && (
                <optgroup label="Matches for this name">
                  {read.matches.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                      {m.match === "likely" ? " (similar name)" : ""}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Everyone">
                {read.everyone.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </optgroup>
            </select>
          </Field>

          {person && type === "PROMOTION" && (
            <PromotionConfirm
              person={person}
              doc={doc}
              busy={busy}
              onConfirm={(fd) =>
                submit(applyPromotion, fd, (v: { from: string; to: string }) =>
                  setDone({ kind: "promoted", id: person.id, name: person.name, ...v })
                )
              }
            />
          )}

          {person && type === "RESIGNATION" && (
            <form
              className="rounded-xl bg-maroon-50 p-5 ring-1 ring-maroon/15"
              onSubmit={(e) => {
                e.preventDefault();
                if (!window.confirm(`Remove ${person.name} from the system? This cannot be undone.`)) return;
                submit(removeFromResignation, new FormData(e.currentTarget), (v: { name: string; office: string | null }) =>
                  setDone({ kind: "removed", ...v })
                );
              }}
            >
              <input type="hidden" name="facultyId" value={person.id} />
              <input type="hidden" name="effectiveDate" value={doc.effectiveDate} />
              <p className="text-base/7 text-gray-950">
                <span className="font-medium">{person.name}</span> resigns
                {doc.effectiveDate ? <> — last day <span className="font-medium">{doc.effectiveDate}</span></> : null}.
              </p>
              <p className="mt-1 text-sm/6 text-gray-700">
                {person.rank} · {person.department} · {person.office ? `office ${person.office}` : "no office"}
              </p>
              <p className="mt-3 text-sm/6 text-gray-700">
                Removing them deletes their faculty record and office assignments
                {person.office ? `, and ${person.office} becomes free` : ""}. The change history keeps a record.
              </p>
              <div className="mt-5 flex justify-end">
                <Button type="submit" disabled={busy}>
                  {busy ? "Removing…" : "Yes, remove from the system"}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}

      {type === "UNKNOWN" && (
        <p className="mt-4 text-sm/6 text-gray-600">
          This doesn&apos;t look like an offer, promotion or resignation letter. Choose the right type above if it is
          one of them.
        </p>
      )}
    </Card>
  );
}

function PromotionConfirm({
  person,
  doc,
  busy,
  onConfirm,
}: {
  person: PersonSummary;
  doc: ReadResult["doc"];
  busy: boolean;
  onConfirm: (fd: FormData) => void;
}) {
  const [rank, setRank] = useState(doc.facultyRank || person.facultyRank);
  const [tenure, setTenure] = useState(doc.tenureStatus || person.tenureStatus);
  const same = rank === person.facultyRank && tenure === person.tenureStatus;

  return (
    <form
      className="rounded-xl bg-gold-50 p-5 ring-1 ring-gold-200"
      onSubmit={(e) => {
        e.preventDefault();
        onConfirm(new FormData(e.currentTarget));
      }}
    >
      <input type="hidden" name="facultyId" value={person.id} />
      <input type="hidden" name="effectiveDate" value={doc.effectiveDate} />
      <p className="text-base/7 text-gray-950">
        <span className="font-medium">{person.name}</span> will change rank from{" "}
        <span className="font-medium">{person.rank}</span> to{" "}
        <span className="font-medium">{RANK_LABELS[rank] ?? "—"}</span>
        {tenure !== person.tenureStatus && (
          <>
            {" "}and tenure from <span className="font-medium">{person.tenure}</span> to{" "}
            <span className="font-medium">{TENURE_LABELS[tenure]}</span>
          </>
        )}
        {doc.effectiveDate ? <>, effective {doc.effectiveDate}</> : null}.
      </p>
      <p className="mt-1 text-sm/6 text-gray-600">
        {person.department} · {person.office ? `office ${person.office}` : "no office"}
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="New rank" htmlFor="facultyRank">
          <select id="facultyRank" name="facultyRank" value={rank} onChange={(e) => setRank(e.target.value)} className={selectClass}>
            {Object.entries(RANK_LABELS).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </Field>
        <Field label="Tenure" htmlFor="tenureStatus">
          <select id="tenureStatus" name="tenureStatus" value={tenure} onChange={(e) => setTenure(e.target.value)} className={selectClass}>
            {Object.entries(TENURE_LABELS).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </Field>
      </div>

      {same && (
        <p className="mt-4 text-sm/6 text-gray-700">
          {person.name} already has this rank and tenure in the system, so nothing needs to change.
        </p>
      )}

      <div className="mt-5 flex justify-end">
        <Button type="submit" disabled={busy || same}>
          {busy ? "Saving…" : "Yes, change rank"}
        </Button>
      </div>
    </form>
  );
}

function DoneCard({ done, reset }: { done: Done; reset: () => void }) {
  return (
    <Card className="p-7 sm:p-10">
      <p className="rounded-xl bg-emerald-50 px-5 py-4 text-base/7 text-emerald-800 ring-1 ring-emerald-600/20">
        {done.kind === "added" && <>Added {done.name} to the faculty list.</>}
        {done.kind === "promoted" && (
          <>
            {done.name}: {done.from} → {done.to}.
          </>
        )}
        {done.kind === "removed" && (
          <>
            Removed {done.name}.{done.office ? ` ${done.office} is now free.` : ""}
          </>
        )}
      </p>
      <p className="mt-6 text-sm/6 font-medium text-gray-950">Next steps</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {done.kind === "added" && (
          <>
            <ButtonLink href={`/admin/recommendations?facultyId=${done.id}`}>Find an office</ButtonLink>
            <ButtonLink variant="secondary" href={`/admin/proposals/new?section=NEW_HIRE&facultyId=${done.id}`}>
              Add to New Faculty Hires proposal
            </ButtonLink>
          </>
        )}
        {done.kind === "promoted" && (
          <>
            <ButtonLink href={`/admin/recommendations?facultyId=${done.id}`}>Find a better office</ButtonLink>
            <ButtonLink
              variant="secondary"
              href={`/admin/proposals/new?section=PROMOTION_TRANSFER&facultyId=${done.id}&notes=${encodeURIComponent(`Promoted from ${done.from}`)}`}
            >
              Add to Promotions / Transfers proposal
            </ButtonLink>
          </>
        )}
        {done.kind === "removed" && done.office && (
          <ButtonLink href={`/admin/offices?space=free`}>See free offices</ButtonLink>
        )}
        <Button variant="outline" type="button" onClick={reset}>
          Upload another document
        </Button>
      </div>
    </Card>
  );
}
