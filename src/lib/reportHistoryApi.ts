// API calls for the report history (see reportHistory.ts for what it is). The backend answers { data: ... } and
// strapiGet / strapiPost already unwrap that, so a list comes back as the array itself and a new entry as the entry.

import { strapiGet, strapiPost } from "./strapiClient";
import { sortReportHistory, type ReportHistoryEntry, type ReportSnapshot } from "./reportHistory";

const ENDPOINT = "/api/auth/doctor/patient-reports";

/** The report history of one patient, newest report first. */
export async function fetchReportHistory(patientDocumentId: string): Promise<ReportHistoryEntry[]> {
  const rows = await strapiGet<ReportHistoryEntry[]>(`${ENDPOINT}?patientDocumentId=${encodeURIComponent(patientDocumentId)}`);
  return sortReportHistory(Array.isArray(rows) ? rows : []);
}

export interface RecordReportInput {
  patientDocumentId: string;
  reportNo: number;
  reportDate: string; // YYYY-MM-DD
  validUntil: string | null; // YYYY-MM-DD
  snapshot: ReportSnapshot;
}

/** Adds one entry to the history. Who issued it is taken from the signed-in doctor's token by the backend. */
export async function recordReport(input: RecordReportInput): Promise<ReportHistoryEntry> {
  return strapiPost<ReportHistoryEntry>(ENDPOINT, input);
}
