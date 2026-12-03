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
//     (checkbox `hematologistExcluded`), an ABNORMAL hematology result no longer blocks. A test that was not
//     done still blocks: the exception covers positive results only;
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

// FLC kappa/lambda ratio (SUT (1)(b)(1)): positive when < 0.25 or > 1.62; with GFR < 45 positive when >= 2.0.
export const FLC_LOW = 0.25;
export const FLC_HIGH = 1.62;
export const FLC_HIGH_RENAL = 2.0;
export const FLC_RENAL_GFR = 45;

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

/** Kappa/lambda ratio status per SUT. `gfr` is the eGFR used for the renal exception (may be null). */
export function flcStatusFromRatio(ratio: number, gfr: number | null): "Normal" | "Abnormal" {
  if (ratio < FLC_LOW) return "Abnormal";
  const renal = gfr !== null && gfr < FLC_RENAL_GFR;
  if (renal) return ratio >= FLC_HIGH_RENAL ? "Abnormal" : "Normal";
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
  if (n === 1) return "1. rapor (ilk rapor)";
  if (n === HOSPITALIZATION_CHECK_REPORT_NO) return `${n}. rapor (15. ay değerlendirmesi)`;
  return `${n}. rapor`;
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
    if (n === null) return missing(code, `${label} girilmemiş.`);
    if (!(n > min)) fail(code, `${label} ${txt(raw)}${unit ? " " + unit : ""}. ${need}${n < 4 && hint ? " " + hint : ""}`);
  };

  // ── Criteria shared by every report ───────────────────────────────────────────────────────────
  greaterThan("gfr", "GFR", cf.gfr30Value, GFR_MIN, "", `GFR ${GFR_MIN}'dan büyük olmalıdır.`);
  greaterThan("walk", "6 dk yürüme mesafesi", cf.walk6mDistance, WALK_MIN_M, "m", `${WALK_MIN_M} m'den fazla olmalıdır.`);

  const nyha = normalizeNyha(cf.nyhaClass);
  if (!nyha) missing("nyha", "NYHA sınıfı girilmemiş.");
  else if (!NYHA_ALLOWED.includes(nyha)) fail("nyha", `NYHA sınıfı ${nyha}. NYHA I–III olmalıdır.`);

  if (!first) {
    const liver = normalizeYesNo(cf.severeLiverFailure);
    if (liver === null) missing("liver", "Ciddi karaciğer yetmezliği bilgisi girilmemiş.");
    else if (liver === "Yes") fail("liver", "Ciddi karaciğer yetmezliği gelişmiş. Gelişmemiş olmalıdır.");
  }

  // ── First report: diagnosis + drug-start criteria ─────────────────────────────────────────────
  if (first) {
    const nt = parseNum(cf.ntProBnpValue);
    const bnp = ALLOW_BNP_ALTERNATIVE ? parseNum(cf.bnpValue) : null;
    const ntOk = nt !== null && nt > NT_PROBNP_MIN;
    const bnpOk = bnp !== null && bnp > BNP_MIN;
    if (nt === null && bnp === null) {
      missing("ntprobnp", ALLOW_BNP_ALTERNATIVE ? "NT-proBNP (ya da BNP) girilmemiş." : "NT-proBNP girilmemiş.");
    } else if (!ntOk && !bnpOk) {
      const shown = [
        nt !== null ? `NT-proBNP ${txt(cf.ntProBnpValue)} pg/ml` : "",
        bnp !== null ? `BNP ${txt(cf.bnpValue)} pg/ml` : "",
      ].filter(Boolean).join(", ");
      const need = ALLOW_BNP_ALTERNATIVE
        ? `NT-proBNP ${NT_PROBNP_MIN}'den büyük (ya da BNP ${BNP_MIN}'den büyük) olmalıdır.`
        : `NT-proBNP ${NT_PROBNP_MIN}'den büyük olmalıdır.`;
      fail("ntprobnp", `${shown}. ${need}`);
    }

    greaterThan("wall", "Duvar kalınlığı (Echo IVS)", cf.echoIvsValue, WALL_MIN_MM, "mm", `${WALL_MIN_MM} mm'den büyük olmalıdır.`,
      "(Değer mm olarak girilmelidir; 1,3 cm = 13 mm.)");

    const hf = normalizeYesNo(cf.hfTreatmentLastYear);
    if (hf === null) missing("hf_year", "Son 1 yılda kalp yetersizliği tedavisi bilgisi girilmemiş.");
    else if (hf === "No") fail("hf_year", "Son 1 yılda kalp yetersizliği (KY) tedavisi yok. En az bir kez KY tanısıyla ayaktan ya da yatarak tedavi alınmış olmalıdır.");

    const tx = normalizeYesNo(cf.liverOrHeartTransplant);
    if (tx === null) missing("transplant", "Karaciğer ve/veya kalp nakli bilgisi girilmemiş.");
    else if (tx === "Yes") fail("transplant", "Karaciğer ve/veya kalp nakli geçirilmiş. Nakil geçirilmemiş olmalıdır.");

    greaterThan("mbmi", "Modifiye VKİ", cf.modifiedBmi, MBMI_MIN, "", `${MBMI_MIN}'den büyük olmalıdır.`);

    const hem: [string, string, HemStatus][] = [
      ["hem_serum", "Serum immünfiksasyon", normalizeHemStatus(cf.hemSerumImmunofixation)],
      ["hem_urine", "İdrar immünfiksasyon", normalizeHemStatus(cf.hemUrineImmunofixation)],
      ["hem_plasma", "Plazma kapiller protein elektroforezi", normalizeHemStatus(cf.hemPlasmaElectrophoresis)],
      ["hem_flc", "Serbest hafif zincir analizi", effectiveFlcStatus(cf)],
    ];
    // SUT (1)(c): a positive result is acceptable when a hematology specialist excluded monoclonal gammopathy.
    // The exception covers abnormal results only; a test that was not done is still missing evidence.
    const excluded = normalizeYesNo(cf.hematologistExcluded) === "Yes";
    for (const [code, label, st] of hem) {
      if (st === null) missing(code, `${label} sonucu girilmemiş.`);
      else if (st === "Unknown") missing(code, `${label} sonucu tanınmıyor. Normal / Abnormal / Not Done seçiniz.`);
      else if (st === "Abnormal" && !excluded) {
        fail(code, `${label} anormal. Monoklonal gamapati dışlanamamaktadır. Hematoloji uzmanı dışladıysa Hematology Findings bölümündeki "Hematology specialist excluded monoclonal gammopathy" kutusunu işaretleyin.`);
      } else if (st === "Not Done") fail(code, `${label} yapılmamış. Monoklonal gamapati dışlanamamaktadır.`);
    }

    const grade = /grade\s*([0-3])/i.exec(txt(cf.nmBoneScintigraphyGrade));
    if (!txt(cf.nmBoneScintigraphyGrade)) missing("scint", "Sintigrafi sonucu girilmemiş.");
    else if (!grade) missing("scint", "Sintigrafi sonucu tanınmıyor. Grade 0–3 seçiniz.");
    else if (Number(grade[1]) < 2) fail("scint", `Sintigrafi Grade ${grade[1]}. Grade 2 veya 3 tutulum gerekir.`);

    const gen = txt(cf.geneticsAnomaly).toLowerCase();
    if (!gen) missing("genetics", "Genetik test sonucu girilmemiş.");
    else if (gen === "pending") fail("genetics", "Genetik test sonucu bekleniyor. Sonuç girilmeden rapor çıkarılamaz.");
    else if (!["attrwt", "attrv", "none"].includes(gen)) missing("genetics", "Genetik test sonucu tanınmıyor.");
    else if (gen === "attrv") {
      // SUT (1)(c): a mutation alone is not enough — VUS needs a diagnostic biopsy finding,
      // pathogenic / likely pathogenic needs a supportive clinical finding.
      const basis = txt(cf.attrvBasis);
      if (!basis) {
        missing("attrv_basis", "ATTRv için dayanak seçilmemiş. VUS ise hastalığı ispatlayan biyopsi bulgusu, patojenik / olası patojenik ise destekleyici klinik bulgu seçilmelidir.");
      } else if (!ATTRV_BASIS_OPTIONS.some((o) => o.value === basis)) {
        missing("attrv_basis", "ATTRv dayanağı tanınmıyor. Listeden seçiniz.");
      }
    }
  }

  // ── 15th-month evaluation (business: 5th report) ───────────────────────────────────────────────
  if (no === HOSPITALIZATION_CHECK_REPORT_NO) {
    const hosp = normalizeYesNo(cf.hospitalizationLast6M);
    if (hosp === null) missing("hosp", "Son 6 ayda (9.–15. ay arası) kalp yetersizliği nedeniyle hastaneye yatış bilgisi girilmemiş.");
    else if (hosp === "Yes") fail("hosp", "Son 6 ayda (9.–15. ay arası) kalp yetersizliği nedeniyle hastaneye yatış var. Tedaviye devam kriterleri karşılanmıyor.");

    const er = normalizeYesNo(cf.ivDiureticErLast6M);
    if (er === null) missing("er", "Son 6 ayda (9.–15. ay arası) IV diüretik gerektiren acil servis başvurusu bilgisi girilmemiş.");
    else if (er === "Yes") fail("er", "Son 6 ayda (9.–15. ay arası) IV diüretik gerektiren acil servis başvurusu var. Tedaviye devam kriterleri karşılanmıyor.");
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
      issues.push({ code: "doc_echo", kind: "missing", message: `Ekokardiyografi bulguları eksik: ${absent.join(", ")}. İlk raporda eko bulgularının tamamı girilmelidir.` });
    }
  }

  if (!txt(treatmentDetails)) {
    issues.push({ code: "doc_treatment", kind: "missing", message: "Treatment Details (tedavi bilgisi) girilmemiş. Rapora yazıldığı için doldurulmalıdır." });
  }

  return issues;
}
