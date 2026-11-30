"use client";

import { useState } from "react";
import { buttonVariants } from "@/components/ui";
import { DownloadIcon } from "@/components/icons";

/**
 * Download link that asks "Download …? Yes / No" first.
 * "Yes" is a plain <a> so the browser saves the file.
 */
export function DownloadButton({
  href,
  label,
  question = "Download the spreadsheet?",
  variant = "outline",
}: {
  href: string;
  label: string;
  question?: string;
  variant?: "outline" | "secondary";
}) {
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={buttonVariants[variant]}>
        <DownloadIcon />
        {label}
      </button>
    );
  }

  return (
    <div className="inline-flex flex-wrap items-center gap-2 rounded-full bg-white py-1 pr-1 pl-4 shadow-md ring-1 ring-black/10">
      <span className="text-sm/6 font-medium text-gray-950">{question}</span>
      <a
        href={href}
        onClick={() => setAsking(false)}
        className="rounded-full bg-maroon px-3 py-1 text-sm/6 font-medium text-white hover:bg-maroon/90"
      >
        Yes
      </a>
      <button
        type="button"
        onClick={() => setAsking(false)}
        className="rounded-full px-3 py-1 text-sm/6 font-medium text-gray-700 ring-1 ring-black/10 hover:bg-gray-50"
      >
        No
      </button>
    </div>
  );
}
