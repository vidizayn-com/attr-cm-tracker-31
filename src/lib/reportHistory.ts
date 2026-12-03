// Report history on the Patient Details page: one entry per issued report PDF, kept by the backend in its
// patient_reports table (src/utils/patient-reports.ts in the backend repo).
//
// Why it exists: the patient record only keeps the LAST report date, the clinical values on it are overwritten at every
// renewal, and the report number was never stored. An entry keeps what is needed to answer "which report was this, when,
// by whom, and on which values" later (for example in an SGK audit).
//
// This file holds the shapes and the pure helpers only (no imports), so scripts/check-report-eligibility.mjs can run
// them under Node. The API calls are in reportHistoryApi.ts.

export interface ReportSnapshot {
  clinicalFindings?: object; // the ClinicalFindings of the patient at the time the report was issued
  treatmentDetails?: string;
  [key: string]: unknown;
}

export interface ReportHistoryEntry {
  id: number;
  reportNo: number;
  reportDate: string; // YYYY-MM-DD
  validUntil: string | null; // YYYY-MM-DD
  issuedById: string | null;
  issuedByName: string | null;
  snapshot: ReportSnapshot | null;
  createdAt: string;
}

/**
 * The local calendar date as YYYY-MM-DD. Date.toISOString() gives the UTC date, which is still "yesterday" between 00:00
 * and 03:00 in Turkey, so a report issued just after midnight would be dated a day early.
 */
export function toLocalIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** The highest report number on record (a re-issued report does not move it), or null when there is no history yet. */
export function lastRecordedReportNo(history: ReadonlyArray<{ reportNo: number }>): number | null {
  let highest = 0;
  for (const entry of history) {
    if (Number.isInteger(entry.reportNo) && entry.reportNo > highest) highest = entry.reportNo;
  }
  return highest > 0 ? highest : null;
}

/** Newest report first: by report date, then by report number, then by when it was recorded. */
export function sortReportHistory<T extends { reportDate: string; reportNo: number; id: number }>(history: ReadonlyArray<T>): T[] {
  return [...history].sort(
    (a, b) => b.reportDate.localeCompare(a.reportDate) || b.reportNo - a.reportNo || b.id - a.id,
  );
}

// The values a history row shows when it is opened: what the report rested on. [clinicalFindings key, label]
const SNAPSHOT_FIELDS: ReadonlyArray<readonly [string, string]> = [
  ["gfr30Value", "GFR"],
  ["walk6mDistance", "6-Minute Walk Distance (m)"],
  ["nyhaClass", "NYHA Class"],
  ["severeLiverFailure", "Severe Liver Failure"],
  ["ntProBnpValue", "NT-proBNP"],
  ["bnpValue", "BNP"],
  ["echoIvsValue", "IVS (mm)"],
  ["echoEfValue", "EF (%)"],
  ["modifiedBmi", "Modified BMI (mg/dl)"],
  ["hfTreatmentLastYear", "HF Treatment in the Last Year"],
  ["liverOrHeartTransplant", "Liver / Heart Transplant"],
  ["hospitalizationLast6M", "HF Hospitalization (6 months)"],
  ["ivDiureticErLast6M", "IV Diuretic ER Visit (6 months)"],
  ["nmBoneScintigraphyGrade", "Scintigraphy Grade"],
  ["geneticsAnomaly", "Genetics"],
  ["attrvBasis", "ATTRv Basis"],
  ["hemSerumImmunofixation", "Serum Immunofixation"],
  ["hemUrineImmunofixation", "Urine Immunofixation"],
  ["hemPlasmaElectrophoresis", "Plasma Capillary Protein Electrophoresis"],
  ["hemFreeLightChain", "Free Light Chain"],
  ["flcRatio", "FLC kappa/lambda Ratio"],
  ["hematologistExcluded", "Hematologist Excluded Gammopathy"],
];

/** The filled-in values of a history entry's snapshot, in a fixed order, ready to list. Empty values are left out. */
export function snapshotRows(snapshot: ReportSnapshot | null | undefined): Array<{ label: string; value: string }> {
  const findings = snapshot?.clinicalFindings;
  if (!findings || typeof findings !== "object") return [];

  const rows: Array<{ label: string; value: string }> = [];
  for (const [key, label] of SNAPSHOT_FIELDS) {
    const raw = (findings as Record<string, unknown>)[key];
    if (raw === undefined || raw === null) continue;
    const value = typeof raw === "boolean" ? (raw ? "Yes" : "No") : String(raw).trim();
    if (value !== "") rows.push({ label, value });
  }
  return rows;
}
