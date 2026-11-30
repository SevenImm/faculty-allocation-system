"use client";

/**
 * Building map next to the office list (Offices page, one building selected).
 *
 *   Side by side : map on the left half, offices on the right half
 *   Map on top   : map full width above the offices
 *   Hidden       : only the offices
 *
 * The map is the building's floor plan PDF, shown in the browser's PDF
 * viewer (scroll to move, zoom to see rooms and cubicles in detail).
 * The chosen layout and zoom are remembered in this browser, so the page
 * opens the way it was left last time.
 */

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Button } from "@/components/ui";

type Layout = "split" | "top" | "hidden";
const ZOOMS = [
  ["fit", "Fit width"],
  ["100", "100%"],
  ["150", "150%"],
  ["200", "200%"],
  ["300", "300%"],
] as const;
type Zoom = (typeof ZOOMS)[number][0];

const STORAGE_KEY = "fas.officesMap";

const DEFAULTS = { layout: "split" as Layout, zoom: "fit" as Zoom };

function parse(raw: string | null): { layout: Layout; zoom: Zoom } {
  try {
    const saved = JSON.parse(raw ?? "{}");
    return {
      layout: ["split", "top", "hidden"].includes(saved.layout) ? saved.layout : DEFAULTS.layout,
      zoom: ZOOMS.some(([z]) => z === saved.zoom) ? saved.zoom : DEFAULTS.zoom,
    };
  } catch {
    return DEFAULTS;
  }
}

// The saved settings live in localStorage; this tiny "store" lets React read
// them (and re-render when they change) without a hydration mismatch.
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
function readSaved() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}
function writeSaved(value: { layout: Layout; zoom: Zoom }) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    /* private window: just don't remember */
  }
  listeners.forEach((listener) => listener());
}

export function MapSplit({
  code,
  name,
  url,
  hasMap,
  uploadMap,
  removeMap,
  children,
}: {
  code: string;
  name: string;
  url: string;
  hasMap: boolean;
  uploadMap: (formData: FormData) => Promise<void>;
  removeMap: (formData: FormData) => Promise<void>;
  children: ReactNode;
}) {
  const raw = useSyncExternalStore(subscribe, readSaved, () => null);
  const { layout, zoom } = parse(raw);
  const [showUpload, setShowUpload] = useState(!hasMap);

  function save(next: { layout?: Layout; zoom?: Zoom }) {
    writeSaved({ layout: next.layout ?? layout, zoom: next.zoom ?? zoom });
  }

  const src = `${url}#navpanes=0&${zoom === "fit" ? "view=FitH" : `zoom=${zoom}`}`;

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-full bg-white p-1 ring-1 ring-black/10" role="group" aria-label="Map layout">
        {(
          [
            ["split", "Side by side"],
            ["top", "Map on top"],
            ["hidden", "Hide map"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => save({ layout: value })}
            aria-pressed={layout === value}
            className={`rounded-full px-3 py-1 text-sm/6 font-medium ${
              layout === value ? "bg-maroon text-white" : "text-gray-700 hover:bg-gray-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {hasMap && layout !== "hidden" && (
        <label className="flex items-center gap-2 text-sm/6 text-gray-700">
          Zoom
          <select
            value={zoom}
            onChange={(e) => save({ zoom: e.target.value as Zoom })}
            className="rounded-lg border border-black/10 bg-white px-2 py-1 text-sm"
          >
            {ZOOMS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}

      {hasMap && (
        <a href={url} target="_blank" rel="noreferrer" className="text-sm/6 font-medium text-maroon hover:underline">
          Open full screen
        </a>
      )}
      <button
        type="button"
        onClick={() => setShowUpload((v) => !v)}
        className="text-sm/6 font-medium text-gray-700 hover:underline"
      >
        {hasMap ? "Replace map" : "Upload map"}
      </button>
    </div>
  );

  const uploadForm = showUpload && (
    <form action={uploadMap} className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-gold-50 p-4 ring-1 ring-gold-200">
      <input type="hidden" name="code" value={code} />
      <input
        type="file"
        name="map"
        accept="application/pdf,.pdf"
        required
        className="text-sm text-gray-700 file:mr-3 file:rounded-full file:border-0 file:bg-maroon file:px-4 file:py-1.5 file:text-sm file:font-medium file:text-white"
      />
      <Button type="submit">Save map</Button>
      <span className="text-xs/5 text-gray-600">Floor plan PDF for {code}, up to 15 MB.</span>
      {hasMap && (
        <button
          type="submit"
          formAction={removeMap}
          formNoValidate
          className="ml-auto text-sm/6 font-medium text-maroon hover:underline"
          onClick={(e) => {
            if (!window.confirm(`Remove the ${code} map?`)) e.preventDefault();
          }}
        >
          Remove map
        </button>
      )}
    </form>
  );

  const map =
    layout === "hidden" ? null : hasMap ? (
      <iframe
        key={src}
        src={src}
        title={`${code} floor plan`}
        className={`w-full rounded-2xl bg-white ring-1 ring-black/10 ${
          layout === "split" ? "h-[calc(100dvh-6rem)]" : "h-[75dvh]"
        }`}
      />
    ) : (
      <div className="flex h-64 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-black/10 bg-gray-50 text-center">
        <p className="text-base/7 font-medium text-gray-950">No map for {code} yet</p>
        <p className="text-sm/6 text-gray-600">Upload the building&apos;s floor plan PDF above.</p>
      </div>
    );

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="text-lg/7 font-medium text-gray-950">
          {code} map <span className="text-base font-normal text-gray-600">{name}</span>
        </h3>
        {toolbar}
      </div>
      {uploadForm}

      {layout === "split" ? (
        <div className="mt-5 grid gap-6 lg:grid-cols-2">
          <div className="lg:sticky lg:top-4 lg:self-start">{map}</div>
          <div className="@container min-w-0">{children}</div>
        </div>
      ) : (
        <>
          {map && <div className="mt-5">{map}</div>}
          <div className="@container mt-6 min-w-0">{children}</div>
        </>
      )}
    </div>
  );
}
