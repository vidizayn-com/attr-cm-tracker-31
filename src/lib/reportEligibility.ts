// Report eligibility rules — SGK SUT 4.2.70 (tafamidis use principles).
//
// Pure functions with no imports, so the same file runs in the browser and in a plain Node check
// (see scripts/check-report-eligibility.mjs). Business-confirmed behaviour (2026-11-24):
//   * hard block: a report must not be issued while any criterion fails or is missing;
//   * strict comparisons: a value exactly on the threshold does NOT pass;
//   * first report: diagnosis + drug-start criteria (SUT 4.2.70 (1) and (2));
//   * report 2 and later (every 3 months): GFR, severe liver failure, 6-minute walk, NYHA (SUT (4));
//   * 15th-month evaluation: additionally no HF hospitalisation and no IV-diuretic ER visit in the last
//     6 months (SUT (5)); the business attaches this to the 5th report.
// EF and age are NOT criteria.
//
// Business answers of 2026-11-25 (all five open questions are settled):
//   * hematologist exclusion (SUT (1)(c)): YES — when a hematology specialist excluded monoclonal gammopathy
//     (checkbox `hematologistExcluded`), the hematology results no longer block (2026-12-09: this now also
//     covers a test that was not done);
//   * BNP: the current SUT lists BNP next to NT-proBNP (the SUT image shared earlier was outdated), so
//     ALLOW_BNP_ALTERNATIVE stays true. The BNP threshold (> 150 pg/ml) comes from the business scenario
//     document, not from the SUT image;
//   * ATTRv: YES — a mutation alone is not enough; the basis must be recorded (`attrvBasis`):
//     VUS -> biopsy finding that proves the disease, pathogenic / likely pathogenic -> supportive clinical finding;
//   * hospitalisation / IV-diuretic ER check belongs to the 5th report (HOSPITALIZATION_CHECK_REPORT_NO = 5),
//     looking back over the 6 months before it ("month 9 to month 15" of the schedule, see hospitalizationWindow);
//   * modified BMI: the physician calculates it (BMI x serum albumin), enters the ready value and writes it
//     in mg/dl on the report; the rule only compares that number with MBMI_MIN.
//
// Not a SUT rule, kept apart in evaluateReportDocumentData(): what the PDF itself needs (Treatment Details for
// every report, the echo block for the first report only), so renewals of Report Tracker patients are not
// blocked by the diagnosis work-up that SUT does not repeat every 3 months.

export interface ReportCriteriaInput {
  ntProBnpValue?: string;
  bnpValue?: string;
  gfr30Value?: string;
  echoIvsValue?: string;

  walk6mDistance?: string;
  nyhaClass?: string;
  severeLiverFailure?: string;
  hfTreatmentLastYear?: string;
  liverOrHeartTransplant?: string;
  modifiedBmi?: string;
  hospitalizationLast6M?: string;
  ivDiureticErLast6M?: string;

  nmBoneScintigraphyGrade?: string;
  geneticsAnomaly?: string;
  hemSerumImmunofixation?: string;
  hemUrineImmunofixation?: string;
  hemPlasmaElectrophoresis?: string;
  hemFreeLightChain?: string;
  flcRatio?: string;
  hematologistExcluded?: string;
  attrvBasis?: string;
}

export type IssueKind = "fail" | "missing";

export interface EligibilityIssue {
  code: string;
  kind: IssueKind;
  message: string;
}

export interface EligibilityResult {
  reportNo: number;
  eligible: boolean;
  issues: EligibilityIssue[];
}

// ── Thresholds (all strict: value must be greater) ───────────────────────────────────────────────
export const NT_PROBNP_MIN = 600; // pg/ml
export const BNP_MIN = 150; // pg/ml
export const GFR_MIN = 30; // ml/min/1.73 m2 (SUT writes 1.72)
export const WALL_MIN_MM = 12; // echocardiography wall (IVS) thickness, mm (SUT: > 1.2 cm)
export const WALK_MIN_M = 100; // 6-minute walk distance, metres
export const MBMI_MIN = 600; // modified BMI (BMI x serum albumin), ready value entered by the physician, mg/dl
export const NYHA_ALLOWED = ["I", "II", "III"];
export const ALLOW_BNP_ALTERNATIVE = true;
export const HOSPITALIZATION_CHECK_REPORT_NO = 5;
export const REPORT_PERIOD_MONTHS = 3;

// FLC kappa/lambda ratio (SUT (1)(b)(1)): positive when < 0.25 or > 1.62.
// Business decision 2026-12-09: one threshold for every patient; the former GFR < 45 exception (>= 2.0) is dropped.
export const FLC_LOW = 0.25;
export const FLC_HIGH = 1.62;

// ATTRv basis (SUT (1)(c)): a detected mutation only counts as a diagnosis when one of these holds.
export const ATTRV_BASIS_OPTIONS = [
  { value: "VUS-Biopsy", label: "VUS — biopsy finding proves the disease" },
  { value: "Pathogenic-Supportive", label: "Pathogenic / likely pathogenic — supportive clinical finding present" },
] as const;

// ── Helpers ──────────────────────────────────────────────────────────────────────────────────────
const txt = (v: unknown): string => (v === undefined || v === null ? "" : String(v)).trim();

export function parseNum(v: unknown): number | null {
  const s = txt(v).replace(",", ".");
  if (!s || s === "—" || s === "-") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export type HemStatus = "Normal" | "Abnormal" | "Not Done" | "Unknown" | null;

/** Maps the hematology result (dropdown value or legacy free text) to a status. null = nothing entered. */
export function normalizeHemStatus(v: unknown): HemStatus {
  const s = txt(v).toLowerCase();
  if (!s) return null;
  if (["normal", "negatif", "negative"].includes(s)) return "Normal";
  if (["abnormal", "anormal", "pozitif", "positive"].includes(s)) return "Abnormal";
  if (["not done", "notdone", "yapılmadı", "yapilmadi", "yapılmamış", "yapilmamis"].includes(s)) return "Not Done";
  return "Unknown";
}

export function normalizeYesNo(v: unknown): "Yes" | "No" | null {
  if (typeof v === "boolean") return v ? "Yes" : "No";
  const s = txt(v).toLowerCase();
  if (["yes", "evet", "true", "var"].includes(s)) return "Yes";
  if (["no", "hayır", "hayir", "false", "yok"].includes(s)) return "No";
  return null;
}

export function normalizeNyha(v: unknown): "I" | "II" | "III" | "IV" | null {
  const s = txt(v).toUpperCase();
  if (s === "I" || s === "1") return "I";
  if (s === "II" || s === "2") return "II";
  if (s === "III" || s === "3") return "III";
  if (s === "IV" || s === "4") return "IV";
  return null;
}

/** Kappa/lambda ratio status: abnormal when < 0.25 or > 1.62. `_gfr` is kept for callers and no longer used. */
export function flcStatusFromRatio(ratio: number, _gfr?: number | null): "Normal" | "Abnormal" {
  if (ratio < FLC_LOW) return "Abnormal";
  return ratio > FLC_HIGH ? "Abnormal" : "Normal";
}

/** Effective FLC status: the numeric ratio wins when entered, otherwise the dropdown/legacy text. */
export function effectiveFlcStatus(cf: ReportCriteriaInput): HemStatus {
  const ratio = parseNum(cf.flcRatio);
  if (ratio !== null) return flcStatusFromRatio(ratio, parseNum(cf.gfr30Value));
  return normalizeHemStatus(cf.hemFreeLightChain);
}

function fullMonthsBetween(start: Date, end: Date): number {
  let m = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
  if (end.getDate() < start.getDate()) m -= 1;
  return Math.max(0, m);
}

/** Parses a Date or an ISO "YYYY-MM-DD" (optionally with a time part) into a local date; null when invalid. */
function parseDateInput(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  let date: Date | null = null;
  if (value instanceof Date) {
    date = value;
  } else {
    const parts = String(value).trim().split("T")[0].split("-");
    if (parts.length === 3) {
      const y = parseInt(parts[0], 10);
      const mo = parseInt(parts[1], 10) - 1;
      const d = parseInt(parts[2], 10);
      if (!isNaN(y) && !isNaN(mo) && !isNaN(d)) date = new Date(y, mo, d);
    }
  }
  return date && !isNaN(date.getTime()) ? date : null;
}

/** Adds whole months; a day that does not exist in the target month falls back to that month's last day. */
function addMonthsClamped(date: Date, months: number): Date {
  const result = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(date.getDate(), lastDay));
  return result;
}

/**
 * Suggested report number. Reports are numbered in order and fall every 3 months from the first report (0, 3, 6, 9, 12, ...
 * months after the first-report date = treatment start date). The doctor confirms or changes the suggestion.
 *   - With a last-report date: the number after the last report. The last report's number is read from its date against the
 *     schedule (a report up to about a month early or two months late still counts for its own slot), so an early or a late
 *     renewal still gets the next number. A calendar count from today would give an early renewal the number that was
 *     already issued and a late renewal one number too many.
 *   - Without it (or with a last-report date before the first report): counted from the first-report date to today.
 * When the report history holds the highest number issued so far (lastRecordedNo), that wins over both: the next report is
 * simply the next number, however early or late the renewal is. The date rules above only serve patients whose reports
 * were issued before the history was kept.
 */
export function suggestReportNumber(
  firstReportDate: string | Date | null | undefined,
  today: Date = new Date(),
  lastReportDate?: string | Date | null,
  lastRecordedNo?: number | null,
): number {
  if (typeof lastRecordedNo === "number" && Number.isInteger(lastRecordedNo) && lastRecordedNo >= 1) return lastRecordedNo + 1;
  const start = parseDateInput(firstReportDate);
  if (!start) return 1;
  const slotOf = (date: Date) => Math.max(1, Math.round(fullMonthsBetween(start, date) / REPORT_PERIOD_MONTHS) + 1);
  const last = parseDateInput(lastReportDate);
  if (last && last.getTime() >= start.getTime()) return slotOf(last) + 1;
  return slotOf(today);
}

/**
 * Look-back window of the hospitalisation / IV-diuretic ER check: the 6 months before the 5th report, i.e. from the
 * 3rd report ("9th month") to the 5th report ("15th month") of the schedule. With a first report on 10.01.2025 the
 * window is 10.07.2025 - 10.01.2026. Returns null when the first-report date is unknown.
 */
export function hospitalizationWindow(firstReportDate: string | Date | null | undefined): { from: Date; to: Date } | null {
  const start = parseDateInput(firstReportDate);
  if (!start) return null;
  const to = addMonthsClamped(start, (HOSPITALIZATION_CHECK_REPORT_NO - 1) * REPORT_PERIOD_MONTHS);
  return { from: addMonthsClamped(to, -6), to };
}

export function reportLabel(n: number): string {
  if (n === 1) return "Report 1 (first report)";
  if (n === HOSPITALIZATION_CHECK_REPORT_NO) return `Report ${n} (month-15 review)`;
  return `Report ${n}`;
}

// ── Rules ────────────────────────────────────────────────────────────────────────────────────────
export function evaluateReportEligibility(cf: ReportCriteriaInput, reportNo: number): EligibilityResult {
  const no = Number.isFinite(reportNo) && reportNo >= 1 ? Math.floor(reportNo) : 1;
  const issues: EligibilityIssue[] = [];
  const fail = (code: string, message: string) => issues.push({ code, kind: "fail", message });
  const missing = (code: string, message: string) => issues.push({ code, kind: "missing", message });
  const first = no === 1;

  // Numeric criterion "value must be greater than min".
  const greaterThan = (code: string, label: string, raw: unknown, min: number, unit: string, need: string, hint?: string) => {
    const n = parseNum(raw);
    if (n === null) return missing(code, `${label} not entered.`);
    if (!(n > min)) fail(code, `${label} ${txt(raw)}${unit ? " " + unit : ""}. ${need}${n < 4 && hint ? " " + hint : ""}`);
  };

  // ── Criteria shared by every report ───────────────────────────────────────────────────────────
  greaterThan("gfr", "GFR", cf.gfr30Value, GFR_MIN, "", `GFR must be above ${GFR_MIN}.`);
  greaterThan("walk", "6-minute walk distance", cf.walk6mDistance, WALK_MIN_M, "m", `Must be above ${WALK_MIN_M} m.`);

  const nyha = normalizeNyha(cf.nyhaClass);
  if (!nyha) missing("nyha", "NYHA class not entered.");
  else if (!NYHA_ALLOWED.includes(nyha)) fail("nyha", `NYHA class ${nyha}. Must be NYHA I–III.`);

  if (!first) {
    const liver = normalizeYesNo(cf.severeLiverFailure);
    if (liver === null) missing("liver", "Severe liver failure not entered.");
    else if (liver === "Yes") fail("liver", "Severe liver failure present. Must be absent.");
  }

  // ── First report: diagnosis + drug-start criteria ─────────────────────────────────────────────
  if (first) {
    const nt = parseNum(cf.ntProBnpValue);
    const bnp = ALLOW_BNP_ALTERNATIVE ? parseNum(cf.bnpValue) : null;
    const ntOk = nt !== null && nt > NT_PROBNP_MIN;
    const bnpOk = bnp !== null && bnp > BNP_MIN;
    if (nt === null && bnp === null) {
      missing("ntprobnp", ALLOW_BNP_ALTERNATIVE ? "NT-proBNP (or BNP) not entered." : "NT-proBNP not entered.");
    } else if (!ntOk && !bnpOk) {
      const shown = [
        nt !== null ? `NT-proBNP ${txt(cf.ntProBnpValue)} pg/ml` : "",
        bnp !== null ? `BNP ${txt(cf.bnpValue)} pg/ml` : "",
      ].filter(Boolean).join(", ");
      const need = ALLOW_BNP_ALTERNATIVE
        ? `NT-proBNP must be above ${NT_PROBNP_MIN} (or BNP above ${BNP_MIN}).`
        : `NT-proBNP must be above ${NT_PROBNP_MIN}.`;
      fail("ntprobnp", `${shown}. ${need}`);
    }

    greaterThan("wall", "Wall thickness (Echo IVS)", cf.echoIvsValue, WALL_MIN_MM, "mm", `Must be above ${WALL_MIN_MM} mm.`,
      "(Enter the value in mm; 1.3 cm = 13 mm.)");

    const hf = normalizeYesNo(cf.hfTreatmentLastYear);
    if (hf === null) missing("hf_year", "Heart failure treatment in the last year not entered.");
    else if (hf === "No") fail("hf_year", "No heart failure (HF) treatment in the last year. At least one outpatient or inpatient treatment with an HF diagnosis is required.");

    const tx = normalizeYesNo(cf.liverOrHeartTransplant);
    if (tx === null) missing("transplant", "Liver and/or heart transplant not entered.");
    else if (tx === "Yes") fail("transplant", "Liver and/or heart transplant done. The patient must not have had a transplant.");

    greaterThan("mbmi", "Modified BMI", cf.modifiedBmi, MBMI_MIN, "", `Must be above ${MBMI_MIN}.`);

    const hem: [string, string, HemStatus][] = [
      ["hem_serum", "Serum immunofixation", normalizeHemStatus(cf.hemSerumImmunofixation)],
      ["hem_urine", "Urine immunofixation", normalizeHemStatus(cf.hemUrineImmunofixation)],
      ["hem_plasma", "Plasma capillary protein electrophoresis", normalizeHemStatus(cf.hemPlasmaElectrophoresis)],
      ["hem_flc", "Free light chain analysis", effectiveFlcStatus(cf)],
    ];
    // SUT (1)(c): when a hematology specialist excluded monoclonal gammopathy the four hematology results
    // no longer decide (business decision 2026-12-09: abnormal, not done or empty alike).
    const excluded = normalizeYesNo(cf.hematologistExcluded) === "Yes";
    for (const [code, label, st] of hem) {
      if (excluded) continue;
      if (st === null) missing(code, `${label} result not entered.`);
      else if (st === "Unknown") missing(code, `${label} result not recognised. Select Normal / Abnormal / Not Done.`);
      else if (st === "Abnormal") {
        fail(code, `${label} abnormal. Monoclonal gammopathy cannot be excluded. If a hematologist has excluded it, tick "Hematology specialist excluded monoclonal gammopathy" under Hematology Findings.`);
      } else if (st === "Not Done") fail(code, `${label} not done. Monoclonal gammopathy cannot be excluded.`);
    }

    const grade = /grade\s*([0-3])/i.exec(txt(cf.nmBoneScintigraphyGrade));
    if (!txt(cf.nmBoneScintigraphyGrade)) missing("scint", "Scintigraphy result not entered.");
    else if (!grade) missing("scint", "Scintigraphy result not recognised. Select Grade 0–3.");
    else if (Number(grade[1]) < 2) fail("scint", `Scintigraphy Grade ${grade[1]}. Grade 2 or 3 uptake is required.`);

    const gen = txt(cf.geneticsAnomaly).toLowerCase();
    if (!gen) missing("genetics", "Genetic test result not entered.");
    else if (gen === "pending") fail("genetics", "Genetic test result pending. A report cannot be issued until the result is entered.");
    // Business decision 2026-12-09: "None" (no anomaly) does not support the diagnosis.
    else if (gen === "none") fail("genetics", "Genetic test result: None. ATTRwt or ATTRv is required for a report.");
    else if (!["attrwt", "attrv", "none"].includes(gen)) missing("genetics", "Genetic test result not recognised.");
    else if (gen === "attrv") {
      // SUT (1)(c): a mutation alone is not enough — VUS needs a diagnostic biopsy finding,
      // pathogenic / likely pathogenic needs a supportive clinical finding.
      const basis = txt(cf.attrvBasis);
      if (!basis) {
        missing("attrv_basis", "No basis selected for ATTRv. Select a biopsy finding that proves the disease (VUS) or a supportive clinical finding (pathogenic / likely pathogenic).");
      } else if (!ATTRV_BASIS_OPTIONS.some((o) => o.value === basis)) {
        missing("attrv_basis", "ATTRv basis not recognised. Select one from the list.");
      }
    }
  }

  // ── 15th-month evaluation (business: 5th report) ───────────────────────────────────────────────
  if (no === HOSPITALIZATION_CHECK_REPORT_NO) {
    const hosp = normalizeYesNo(cf.hospitalizationLast6M);
    if (hosp === null) missing("hosp", "Heart failure hospitalisation in the last 6 months (months 9–15) not entered.");
    else if (hosp === "Yes") fail("hosp", "Heart failure hospitalisation in the last 6 months (months 9–15). Treatment continuation criteria not met.");

    const er = normalizeYesNo(cf.ivDiureticErLast6M);
    if (er === null) missing("er", "ER visit requiring IV diuretics in the last 6 months (months 9–15) not entered.");
    else if (er === "Yes") fail("er", "ER visit requiring IV diuretics in the last 6 months (months 9–15). Treatment continuation criteria not met.");
  }

  return { reportNo: no, eligible: issues.length === 0, issues };
}

// ── Report document data (not SUT criteria) ──────────────────────────────────────────────────────
export interface ReportDocumentInput {
  echoEfValue?: string;
  echoPwValue?: string;
  echoLaValue?: string;
  echoSddValue?: string;
}

/**
 * What the generated PDF itself needs, kept apart from the SUT criteria (it never decides SUT eligibility):
 *   - every report: Treatment Details (the free text printed in the PDF);
 *   - first report only: the echocardiography block (EF, PW, LA, SDD; the wall / IVS value is already a SUT criterion).
 * Reports 2 and later (the Report Tracker renewals) need only the follow-up criteria. The diagnosis work-up is not
 * repeated every 3 months, so it is not demanded again; the check used before demanded it for every report.
 */
export function evaluateReportDocumentData(cf: ReportDocumentInput, treatmentDetails: unknown, reportNo: number): EligibilityIssue[] {
  const no = Number.isFinite(reportNo) && reportNo >= 1 ? Math.floor(reportNo) : 1;
  const issues: EligibilityIssue[] = [];

  if (no === 1) {
    const echo: [string, unknown][] = [["EF", cf.echoEfValue], ["PW", cf.echoPwValue], ["LA", cf.echoLaValue], ["SDD", cf.echoSddValue]];
    const absent = echo.filter(([, v]) => !txt(v)).map(([name]) => name);
    if (absent.length > 0) {
      issues.push({ code: "doc_echo", kind: "missing", message: `Echocardiography findings missing: ${absent.join(", ")}. All echo findings are required for the first report.` });
    }
  }

  if (!txt(treatmentDetails)) {
    issues.push({ code: "doc_treatment", kind: "missing", message: "Treatment Details not entered. Required because it is printed on the report." });
  }

  return issues;
}
