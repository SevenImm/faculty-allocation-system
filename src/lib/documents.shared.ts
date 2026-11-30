/**
 * Labels for document types. Kept apart from lib/documents.ts so browser
 * code can use them without loading the PDF reader.
 */

export type DocumentType = "OFFER" | "PROMOTION" | "RESIGNATION" | "UNKNOWN";

export const DOCUMENT_LABELS: Record<DocumentType, string> = {
  OFFER: "Offer letter (new hire)",
  PROMOTION: "Promotion letter",
  RESIGNATION: "Notice of resignation",
  UNKNOWN: "Unknown document",
};
