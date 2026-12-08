export type ClinicalFindings = {
  lvh12: boolean;
  lvh12Value: string;

  ntProBnp: boolean;
  ntProBnpValue: string;
  bnpValue: string;

  ef40: boolean;
  ef40Value: string;

  gfr30: boolean;
  gfr30Value: string;

  age65: boolean;
  age65Value: string;

  // Cardiology Echo
  echoEfValue?: string;
  echoIvsValue?: string;
  echoPwValue?: string;
  echoSddValue?: string;
  echoLaValue?: string;

  // Additional Specialties
  nmBoneScintigraphyGrade?: string;
  geneticsAnomaly?: string;
  hemSerumImmunofixation?: string;
  hemUrineImmunofixation?: string;
  hemFreeLightChain?: string;

  // SUT 4.2.70 report criteria (see lib/reportEligibility.ts). Yes/No fields are "Yes" | "No" | "" (not entered).
  hemPlasmaElectrophoresis?: string; // "Normal" | "Abnormal" | "Not Done"
  flcRatio?: string; // kappa/lambda ratio; when entered it decides the free-light-chain status
  walk6mDistance?: string; // 6-minute walk distance, metres
  nyhaClass?: string; // "I" | "II" | "III" | "IV"
  severeLiverFailure?: string;
  hfTreatmentLastYear?: string;
  liverOrHeartTransplant?: string;
  modifiedBmi?: string; // BMI x serum albumin, calculated by the physician and entered as the ready value (mg/dl)
  hospitalizationLast6M?: string;
  ivDiureticErLast6M?: string;
  hematologistExcluded?: string; // "Yes" when a hematology specialist excluded monoclonal gammopathy despite an abnormal result (SUT (1)(c))
  attrvBasis?: string; // ATTRv only: "VUS-Biopsy" | "Pathogenic-Supportive" (see ATTRV_BASIS_OPTIONS in reportEligibility.ts)
};

export type RedFlagSymptoms = {
  ecgHypovoltage: boolean;
  pericardialEffusion: boolean;
  biatrialDilation: boolean;
  thickeningInteratrialSeptum: boolean;
  fiveFiveFiveFinding: boolean;
  diastolicDysfunction: boolean;
  intoleranceHeartFailure: boolean;
  spontaneousResolutionHypertension: boolean;
  taviAorticStenosis: boolean;
  other: boolean;
  otherValue: string;
};

export type PatientFormData = {
  firstName: string;
  lastName: string;
  gender: string;
  dateOfBirth: string;
  contactNumber: string;
  email: string;
  address: string;
  clinicalStatus: string;
  kvkkConsentStatus: string;
  kvkkConsentAt: string;
  primaryCardiologistDocId: string;
  statu: string;
  allowCaregiver: boolean;
  caregiverName: string;
  caregiverEmail: string;
  caregiverPhone: string;
  lastVisit: string;
  nextAppointment: string;
  lastReportDate: string;
  reportDeadline: string;
  patientType: string;
  treatmentStartDate: string;
  treatmentDetails: string;
  clinicalFindings: ClinicalFindings;
  redFlagSymptoms: RedFlagSymptoms;
};

export const defaultClinicalFindings: ClinicalFindings = {
  lvh12: false,
  lvh12Value: "",
  ntProBnp: false,
  ntProBnpValue: "",
  bnpValue: "",
  ef40: false,
  ef40Value: "",
  gfr30: false,
  gfr30Value: "",
  age65: false,
  age65Value: "",
  echoEfValue: "",
  echoIvsValue: "",
  echoPwValue: "",
  echoSddValue: "",
  echoLaValue: "",
  nmBoneScintigraphyGrade: "",
  geneticsAnomaly: "",
  hemSerumImmunofixation: "",
  hemUrineImmunofixation: "",
  hemFreeLightChain: "",
  hemPlasmaElectrophoresis: "",
  flcRatio: "",
  walk6mDistance: "",
  nyhaClass: "",
  severeLiverFailure: "",
  hfTreatmentLastYear: "",
  liverOrHeartTransplant: "",
  modifiedBmi: "",
  hospitalizationLast6M: "",
  ivDiureticErLast6M: "",
  hematologistExcluded: "",
  attrvBasis: "",
};

export const defaultRedFlags: RedFlagSymptoms = {
  ecgHypovoltage: false,
  pericardialEffusion: false,
  biatrialDilation: false,
  thickeningInteratrialSeptum: false,
  fiveFiveFiveFinding: false,
  diastolicDysfunction: false,
  intoleranceHeartFailure: false,
  spontaneousResolutionHypertension: false,
  taviAorticStenosis: false,
  other: false,
  otherValue: "",
};

export type ReportPriority = "High" | "Mid" | "Low";

export function calculateReportPriority(reportDeadline?: string | null): {
  priority: ReportPriority;
  diffDays: number;
} {
  if (!reportDeadline) {
    return { priority: "High", diffDays: 0 };
  }

  const cleanStr = String(reportDeadline).trim().split('T')[0];
  const parts = cleanStr.split('-');
  if (parts.length !== 3) {
    return { priority: "High", diffDays: 0 };
  }

  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);

  if (isNaN(year) || isNaN(month) || isNaN(day)) {
    return { priority: "High", diffDays: 0 };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const deadline = new Date(year, month, day);
  deadline.setHours(0, 0, 0, 0);

  const diffMs = deadline.getTime() - today.getTime();
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays <= 20) {
    return { priority: "High", diffDays };
  } else if (diffDays <= 30) {
    return { priority: "Mid", diffDays };
  } else {
    return { priority: "Low", diffDays };
  }
}

export function calculateAgeFromDob(dobString?: string | null): number | null {
  if (!dobString) return null;
  const cleanStr = String(dobString).trim().split('T')[0];
  const parts = cleanStr.split('-');
  if (parts.length !== 3) return null;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);

  if (isNaN(year) || isNaN(month) || isNaN(day)) return null;

  const today = new Date();
  let age = today.getFullYear() - year;
  const monthDiff = today.getMonth() - month;
  const dayDiff = today.getDate() - day;

  if (monthDiff < 0 || (monthDiff === 0 && dayDiff < 0)) {
    age--;
  }

  return age >= 0 ? age : null;
}

// Stable machine-readable Patient Type values paired with their English display labels.
export const PATIENT_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: "new", label: "New Patient" },
  { value: "continuing", label: "Continuing Patient" },
];

// Current Treatment Month = calendar-month difference between today and Treatment
// Start Date, plus 1 (so the start month itself is Month 1). Not prorated by day —
// only the calendar month/year components are compared, matching the business rule.
// Returns null when there is no valid Treatment Start Date, or when it is in the
// future (no treatment month has started yet).
export function calculateCurrentTreatmentMonth(treatmentStartDate?: string | null): number | null {
  if (!treatmentStartDate) return null;
  const cleanStr = String(treatmentStartDate).trim().split('T')[0];
  const parts = cleanStr.split('-');
  if (parts.length !== 3) return null;

  const startYear = parseInt(parts[0], 10);
  const startMonth = parseInt(parts[1], 10) - 1;
  const startDay = parseInt(parts[2], 10);
  if (isNaN(startYear) || isNaN(startMonth) || isNaN(startDay)) return null;

  const start = new Date(startYear, startMonth, startDay);
  start.setHours(0, 0, 0, 0);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (start.getTime() > today.getTime()) return null;

  const calendarMonthDiff =
    (today.getFullYear() - start.getFullYear()) * 12 + (today.getMonth() - start.getMonth());

  return calendarMonthDiff + 1;
}

export function getDefaultPatientFormData(overrides?: Partial<PatientFormData>): PatientFormData {
  return {
    firstName: "",
    lastName: "",
    gender: "",
    dateOfBirth: "",
    contactNumber: "",
    email: "",
    address: "",
    clinicalStatus: "",
    kvkkConsentStatus: "pending",
    kvkkConsentAt: "",
    primaryCardiologistDocId: "",
    statu: "New",
    allowCaregiver: false,
    caregiverName: "",
    caregiverEmail: "",
    caregiverPhone: "",
    lastVisit: "",
    nextAppointment: "",
    lastReportDate: "",
    reportDeadline: "",
    patientType: "",
    treatmentStartDate: "",
    treatmentDetails: "",
    clinicalFindings: { ...defaultClinicalFindings },
    redFlagSymptoms: { ...defaultRedFlags },
    ...overrides,
  };
}

export type ValidationResult = {
  isValid: boolean;
  missingFields: string[];
  errorMessage: string;
};

export function validatePatientFormData(
  data: PatientFormData,
  options?: { isReportTracker?: boolean }
): ValidationResult {
  const missingFields: string[] = [];

  const fn = (data.firstName ?? "").trim();
  const ln = (data.lastName ?? "").trim();
  const gd = (data.gender ?? "").trim();
  const dob = (data.dateOfBirth ?? "").trim();
  const cn = (data.contactNumber ?? "").trim();
  const pc = (data.primaryCardiologistDocId ?? "").trim();
  const em = (data.email ?? "").trim();

  if (!fn) missingFields.push("First Name");
  if (!ln) missingFields.push("Last Name");
  if (!gd) missingFields.push("Gender");
  if (!dob) missingFields.push("Date of Birth");
  if (!cn) missingFields.push("Contact Number");
  if (!pc) missingFields.push("Primary Cardiologist");

  if (em) {
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em);
    if (!emailOk) {
      return {
        isValid: false,
        missingFields: [],
        errorMessage: "The email address is not in a valid format.",
      };
    }
  }

  if (data.allowCaregiver) {
    const cName = (data.caregiverName ?? "").trim();
    const cPhone = (data.caregiverPhone ?? "").trim();
    const cEmail = (data.caregiverEmail ?? "").trim();

    if (!cName) missingFields.push("Caregiver Name");
    if (!cPhone) missingFields.push("Caregiver Phone");

    if (cEmail) {
      const caregiverEmailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cEmail);
      if (!caregiverEmailOk) {
        return {
          isValid: false,
          missingFields: [],
          errorMessage: "The caregiver email address is not in a valid format.",
        };
      }
    }
  }

  if (options?.isReportTracker) {
    const rd = (data.reportDeadline ?? "").trim();
    if (!rd) missingFields.push("Next Renewal Date");

    const pt = (data.patientType ?? "").trim();
    if (!pt) missingFields.push("Patient Type");

    const tsd = (data.treatmentStartDate ?? "").trim();
    if (!tsd) missingFields.push("Treatment Start Date");
  }

  if (missingFields.length > 0) {
    return {
      isValid: false,
      missingFields,
      errorMessage: `Fill in the required fields: ${missingFields.join(", ")}`,
    };
  }

  return {
    isValid: true,
    missingFields: [],
    errorMessage: "",
  };
}

// One wording for the report deadline on every screen (dashboard, lists, tracker, reminders).
export type ReportDeadlineKind = "none" | "overdue" | "due-soon" | "ok";
export const REPORT_DUE_SOON_DAYS = 20;

export function reportDeadlineText(daysLeft: number | null | undefined): { kind: ReportDeadlineKind; label: string } {
  if (daysLeft === null || daysLeft === undefined || !Number.isFinite(Number(daysLeft))) {
    return { kind: "none", label: "No deadline set" };
  }
  const d = Math.round(Number(daysLeft));
  if (d < 0) return { kind: "overdue", label: `Overdue by ${Math.abs(d)} day${Math.abs(d) === 1 ? "" : "s"}` };
  if (d === 0) return { kind: "due-soon", label: "Due today" };
  return { kind: d <= REPORT_DUE_SOON_DAYS ? "due-soon" : "ok", label: `Due in ${d} day${d === 1 ? "" : "s"}` };
}

/** Days from today to a YYYY-MM-DD deadline; null when there is no usable deadline. */
export function daysUntilReportDeadline(reportDeadline?: string | null): number | null {
  if (!reportDeadline) return null;
  const parts = String(reportDeadline).trim().split("T")[0].split("-").map((x) => parseInt(x, 10));
  if (parts.length !== 3 || parts.some((n) => isNaN(n))) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const deadline = new Date(parts[0], parts[1] - 1, parts[2]);
  return Math.round((deadline.getTime() - today.getTime()) / 86400000);
}
