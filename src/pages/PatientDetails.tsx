// src/pages/PatientDetails.tsx
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useUser } from "@/contexts/UserContext";

import Layout from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { jsPDF } from "jspdf";
import { generatePatientDiagnosisPdf } from "@/lib/pdfGenerator";
import { toast } from "sonner";
import { Copy, TrendingUp, Building2, ClipboardList, UserPlus, FileBarChart, Pencil, Save, ArrowLeft, ArrowLeftRight, AlertTriangle, CheckCircle2, ListChecks } from "lucide-react";
import { PatientStatusChip, DeadlineChip, StatusChip } from "@/components/StatusChip";
import { daysUntilReportDeadline } from "@/lib/patientSchema";
import DateInputDdMmYyyy, { isoToDdMmYyyy } from "@/components/DateInputDdMmYyyy";
import DateOfBirthSelect from '@/components/DateOfBirthSelect';
import FieldTooltip from '@/components/FieldTooltip';
import { addMonths } from 'date-fns';
import { fetchReportHistory, recordReport } from "@/lib/reportHistoryApi";
import { toLocalIsoDate, lastRecordedReportNo, sortReportHistory, type ReportHistoryEntry } from "@/lib/reportHistory";
import ReportHistoryCard from "@/components/ReportHistoryCard";

import { validatePatientFormData, PatientFormData, ClinicalFindings, defaultClinicalFindings, defaultRedFlags, PATIENT_TYPE_OPTIONS, calculateCurrentTreatmentMonth } from "@/lib/patientSchema";
import {
  evaluateReportEligibility,
  evaluateReportDocumentData,
  suggestReportNumber,
  reportLabel,
  normalizeHemStatus,
  effectiveFlcStatus,
  flcStatusFromRatio,
  parseNum as parseCriteriaNum,
  hospitalizationWindow,
  ATTRV_BASIS_OPTIONS,
  HOSPITALIZATION_CHECK_REPORT_NO,
} from "@/lib/reportEligibility";
import { REPORT_RENEWAL_PERIOD_MONTHS, getTreatmentFollowUpInfo, formatMilestoneDateIso, TAFAMIDIS_CONTINUATION_REVIEW_MONTH, TAFAMIDIS_CONTINUATION_WARNING } from "@/lib/treatmentSchedule";
import { formatPatientSaveError, getResponsibleRoleForField, FormattedErrorResult } from "@/utils/errorUtils";

import CombinedExaminations from "@/components/CombinedExaminations";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";

import {
  fetchPatientByAnyId,
  updatePatientByAnyId,
  fetchMeasurementsByPatient,
  createMeasurement,
  type Patient as StrapiPatient,
} from "@/lib/strapi";
import { strapiGet, strapiPut, strapiPost } from "@/lib/strapiClient";

// ClinicalFindings comes from the shared schema (@/lib/patientSchema) so the SUT report-criteria fields stay in one place.

type RedFlagSymptoms = {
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

// defaultClinicalFindings / defaultRedFlags come from the shared import above (identical shape).

const safeText = (v: any) => (v === undefined || v === null ? "" : String(v));

const HEM_OPTIONS = ["Normal", "Abnormal", "Not Done"];

// In-page sections of the patient record (anchor ids used by the sticky section nav).
const DETAIL_SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "clinical", label: "Clinical findings" },
  { id: "specialists", label: "Specialist results" },
  { id: "criteria", label: "SUT report criteria" },
  { id: "history", label: "History & files" },
];

// Hematology result dropdown (same options as the registration form). A legacy free-text value stays
// visible so the doctor can re-select it; the report rules treat unknown text as "not recognised".
function HemSelect({ value, disabled, onChange, 'aria-label': ariaLabel }: { value?: string; disabled: boolean; onChange: (v: string) => void; 'aria-label'?: string }) {
  const v = safeText(value).trim();
  const legacy = v && !HEM_OPTIONS.includes(v) ? v : null;
  return (
    <Select disabled={disabled} value={v || undefined} onValueChange={onChange}>
      <SelectTrigger className="w-full h-10 border-slate-200" aria-label={ariaLabel}>
        <SelectValue placeholder={disabled ? "Not recorded" : "Select Status"} />
      </SelectTrigger>
      <SelectContent>
        {HEM_OPTIONS.map((o) => (
          <SelectItem key={o} value={o}>{o}</SelectItem>
        ))}
        {legacy && <SelectItem value={legacy}>{legacy} (old entry, please re-select)</SelectItem>}
      </SelectContent>
    </Select>
  );
}

const CLEAR_VALUE = "__clear__";

function YesNoSelect({ value, disabled, onChange, 'aria-label': ariaLabel }: { value?: string; disabled: boolean; onChange: (v: string) => void; 'aria-label'?: string }) {
  return (
    // "Not recorded" clears the answer again (a saved Yes/No could not be emptied before).
    <Select disabled={disabled} value={safeText(value) || ""} onValueChange={(v) => onChange(v === CLEAR_VALUE ? "" : v)}>
      <SelectTrigger className="w-full h-10 border-slate-200" aria-label={ariaLabel}>
        <SelectValue placeholder={disabled ? "Not recorded" : "Select"} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="Yes">Yes</SelectItem>
        <SelectItem value="No">No</SelectItem>
        {safeText(value) && <SelectItem value={CLEAR_VALUE}>Not recorded (clear)</SelectItem>}
      </SelectContent>
    </Select>
  );
}

type UIModel = StrapiPatient & {
  clinicalFindings: ClinicalFindings;
  redFlagSymptoms: RedFlagSymptoms;
};

type ClinicalRow = { date: string; test: string; value: string };

type HistoryEntry = {
  id: number;
  date: string;
  type: string;
  value: number;
  unit: string;
  notes: string | null;
  createdAt: string | null;
};

// küçük yardımcı: input string -> number
function parseNum(v: any): number | null {
  const s = String(v ?? "").trim().replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

type DoctorOption = {
  id: number;
  documentId: string;
  fullName: string;
  specialty: string;
};

export default function PatientDetails() {
  const { id } = useParams();
  const { currentUser } = useUser();

  const [patient, setPatient] = useState<UIModel | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<UIModel | null>(null);

  const [showNtProBnpChart, setShowNtProBnpChart] = useState(false);
  const [showGfrChart, setShowGfrChart] = useState(false);

  // SUT 4.2.70 report-criteria dialog: which report is being issued + live eligibility result.
  const [showReportDialog, setShowReportDialog] = useState(false);
  const [reportNo, setReportNo] = useState<number>(1);

  // Report history: one entry per issued report PDF. Listed in its own card; the report-number suggestion continues from it.
  const [reportHistory, setReportHistory] = useState<ReportHistoryEntry[]>([]);
  const [reportHistoryLoaded, setReportHistoryLoaded] = useState(false);
  const [reportHistoryError, setReportHistoryError] = useState(false);

  // Chart state
  const [gfrChartData, setGfrChartData] = useState<any[]>([]);
  const [ntProBnpChartData, setNtProBnpChartData] = useState<any[]>([]);

  // Historical table state
  const [clinicalRows, setClinicalRows] = useState<ClinicalRow[]>([]);
  const [filterTest, setFilterTest] = useState<string>("all");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  // Primary Cardiologist editing state
  const [allDoctors, setAllDoctors] = useState<DoctorOption[]>([]);
  const [selectedCardiologistDocId, setSelectedCardiologistDocId] = useState<string>("");

  // Patient detail extras
  const [institutionName, setInstitutionName] = useState<string | null>(null);
  const [historyRows, setHistoryRows] = useState<HistoryEntry[]>([]);
  const [reportDate, setReportDate] = useState<string | null>(null);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);

  // Filtered rows calculation
  const filteredClinicalRows = useMemo(() => {
    let rows = [...clinicalRows];

    // Filter by test type
    if (filterTest !== "all") {
      rows = rows.filter((r) => r.test === filterTest);
    }

    // Sort by date
    rows.sort((a, b) => {
      const dateA = a.date || "";
      const dateB = b.date || "";
      if (sortOrder === "asc") return dateA.localeCompare(dateB);
      return dateB.localeCompare(dateA);
    });

    return rows;
  }, [clinicalRows, filterTest, sortOrder]);

  // ---------------- Measurements loader (tek kaynak) ----------------
  // Measurements loaded via patient-detail API now to avoid Strapi 5 deep filter issues.

  // ---------------- Report history ----------------
  const patientDocId = patient?.documentId;
  useEffect(() => {
    if (!patientDocId) return;
    let cancelled = false;
    setReportHistoryError(false);
    fetchReportHistory(patientDocId)
      .then((rows) => {
        if (cancelled) return;
        setReportHistory(rows);
        setReportHistoryLoaded(true);
      })
      .catch((err) => {
        console.error("[PatientDetails] report history could not be loaded:", err);
        if (cancelled) return;
        setReportHistoryError(true);
        setReportHistoryLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [patientDocId]);

  // ---------------- Fetch all cardiologists for dropdown ----------------
  useEffect(() => {
    (async () => {
      try {
        const doctors = await strapiGet<DoctorOption[]>("/api/auth/doctor/all-doctors?specialty=Cardiology");
        setAllDoctors(Array.isArray(doctors) ? doctors : []);
      } catch (e) {
        console.warn("Failed to load doctors for dropdown:", e);
      }
    })();
  }, []);

  // ---------------- Fetch patient ----------------
  useEffect(() => {
    let alive = true;

    (async () => {
      try {
        if (!id) throw new Error("Patient id missing.");

        const p = await fetchPatientByAnyId(String(id));
        if (!p) throw new Error("Patient not found.");

        const merged: UIModel = {
          ...(p as any),
          clinicalFindings: { ...defaultClinicalFindings, ...(p as any).clinicalFindings },
          redFlagSymptoms: { ...defaultRedFlags, ...(p as any).redFlagSymptoms },
        };

        if (!alive) return;

        setPatient(merged);
        setDraft(JSON.parse(JSON.stringify(merged)));
        setIsEditing(false);

        // Set the currently selected cardiologist
        const currentCardioDocId = (p as any).primary_cardiologist?.documentId || "";
        setSelectedCardiologistDocId(currentCardioDocId);

        try {
          const detailData = await strapiGet<any>(`/api/auth/doctor/patient-detail?patientDocumentId=${merged.documentId}`);
          if (detailData) {
            setInstitutionName(detailData.institutionName || null);
            setHistoryRows(detailData.history || []);
            setReportDate(detailData.reportDate || null);
            if (detailData.assignments) {
              setAssignments(detailData.assignments);
            }

            if (detailData.primaryCardiologist) {
              merged.primary_cardiologist = detailData.primaryCardiologist;
              setSelectedCardiologistDocId(detailData.primaryCardiologist.documentId);
              setPatient({ ...merged });
              setDraft({ ...merged });
            }
            if (detailData.assignedSpecialists) {
              merged.assigned_specialists = detailData.assignedSpecialists;
              setPatient({ ...merged });
              setDraft({ ...merged });
            }

            // Process measurements for charts and clinical table
            const measurements = detailData.history || [];
            
            setGfrChartData(
              measurements.filter((m: any) => m.type === "GFR")
                          .map((r: any) => ({ date: r.date || "", value: r.value }))
                          .sort((a: any, b: any) => a.date.localeCompare(b.date))
            );
            
            setNtProBnpChartData(
              measurements.filter((m: any) => m.type === "NT_PRO_BNP")
                          .map((r: any) => ({ date: r.date || "", value: r.value }))
                          .sort((a: any, b: any) => a.date.localeCompare(b.date))
            );

            const rows: ClinicalRow[] = measurements.map((r: any) => {
              let testName = r.type as string;
              if (r.type === "NT_PRO_BNP") testName = "NT-proBNP";
              if (r.type === "GFR") testName = "GFR";

              return {
                date: r.date,
                test: testName,
                value: `${r.value} ${r.unit ?? ""}`.trim(),
              };
            });

            rows.sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : a.test.localeCompare(b.test)));
            setClinicalRows(rows);
          }
        } catch (e: any) {
          console.warn('Failed to load patient detail extras:', e);
          toast.error(e?.message || "Patient fetch failed");
        }
      } catch (e: any) {
        toast.error(e?.message || "Patient fetch failed");
        console.error(e);
      }
    })();

    return () => {
      alive = false;
    };
  }, [id, refreshKey]);

  // ---------------- UI helpers ----------------
  const fullName = useMemo(() => {
    if (!patient) return "";
    const n = `${safeText(patient.firstName).trim()} ${safeText(patient.lastName).trim()}`.trim();
    return n || `Patient #${patient.id}`;
  }, [patient]);

  const uiDisabledClass = (disabled: boolean) => (disabled ? "opacity-50 cursor-not-allowed pointer-events-none" : "");

  const startEdit = () => {
    if (!patient) return;
    setDraft(JSON.parse(JSON.stringify(patient)));
    // Reset selected cardiologist to current value
    const currentDocId = (patient as any).primary_cardiologist?.documentId || "";
    setSelectedCardiologistDocId(currentDocId);
    setIsEditing(true);
  };

  const cancelEdit = () => {
    if (!patient) return;
    setDraft(JSON.parse(JSON.stringify(patient)));
    const currentDocId = (patient as any).primary_cardiologist?.documentId || "";
    setSelectedCardiologistDocId(currentDocId);
    setIsEditing(false);
  };

  const [showValidationDialog, setShowValidationDialog] = useState(false);
  const [validationMissingFields, setValidationMissingFields] = useState<string[]>([]);

  // One save at a time: a double click used to send every change (and its measurement row) twice.
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await saveOnce();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const saveOnce = async () => {
    try {
      if (!id) throw new Error("Patient id missing.");
      if (!draft) throw new Error("Draft missing.");
      if (!patient) throw new Error("Patient missing.");

      const fn = (draft.firstName ?? "").trim();
      const ln = (draft.lastName ?? "").trim();
      const gd = (draft.gender ?? "").trim();
      const em = (draft.email ?? "").trim();
      const cn = (draft.contactNumber ?? "").trim();

      const formValidationData: PatientFormData = {
        firstName: fn,
        lastName: ln,
        gender: gd,
        dateOfBirth: draft.dateOfBirth ?? "",
        contactNumber: cn,
        email: em,
        address: draft.address ?? "",
        clinicalStatus: draft.clinicalStatus ?? "",
        kvkkConsentStatus: draft.kvkkConsentStatus ?? "pending",
        kvkkConsentAt: draft.kvkkConsentAt ?? "",
        primaryCardiologistDocId: selectedCardiologistDocId ?? "",
        statu: draft.statu ?? "New",
        allowCaregiver: Boolean(draft.allowCaregiver),
        caregiverName: (draft as any).caregiver?.fullName ?? (draft as any).caregiverName ?? "",
        caregiverEmail: (draft as any).caregiver?.email ?? (draft as any).caregiverEmail ?? "",
        caregiverPhone: (draft as any).caregiver?.phone ?? (draft as any).caregiverPhone ?? "",
        lastVisit: (draft as any).lastVisit ?? "",
        nextAppointment: (draft as any).nextAppointment ?? "",
        lastReportDate: (draft as any).lastReportDate ?? "",
        reportDeadline: (draft as any).reportDeadline ?? "",
        patientType: (draft as any).patientType ?? "",
        treatmentStartDate: (draft as any).treatmentStartDate ?? "",
        treatmentDetails: (draft as any).treatmentDetails ?? "",
        clinicalFindings: (draft as any).clinicalFindings ?? defaultClinicalFindings,
        redFlagSymptoms: (draft as any).redFlagSymptoms ?? defaultRedFlags,
      };

      const validation = validatePatientFormData(formValidationData);
      if (!validation.isValid) {
        if (validation.missingFields && validation.missingFields.length > 0) {
          setValidationMissingFields(validation.missingFields);
          setShowValidationDialog(true);
        } else {
          toast.error(validation.errorMessage || "Some fields are missing or invalid.");
        }
        return;
      }

      if (!selectedCardiologistDocId || selectedCardiologistDocId === "__none") {
        setValidationMissingFields(["Primary Cardiologist"]);
        setShowValidationDialog(true);
        return;
      }

      const payload: Partial<StrapiPatient> = {
        firstName: fn,
        lastName: ln,
        gender: gd,
        // Email is optional at registration. Strapi rejects an empty string ("email cannot be empty"), which made every Save fail
        // for a patient without an email (shown as "another record has this email"), so an empty value is simply not sent.
        email: em || undefined,
        contactNumber: cn,

        dateOfBirth: draft.dateOfBirth || undefined,
        address: draft.address || undefined,

        allowCaregiver: Boolean(draft.allowCaregiver),
        clinicalStatus: draft.clinicalStatus || undefined,

        kvkkConsentStatus: (draft as any).kvkkConsentStatus || undefined,
        kvkkConsentAt: (draft as any).kvkkConsentAt || undefined,

        statu: draft.statu ?? "New",
        cancellationReason: draft.statu === "Amyloidosis was ruled out" ? (draft.cancellationReason ?? "") : undefined,

        lastVisit: (draft as any).lastVisit || undefined,
        nextAppointment: (draft as any).nextAppointment || undefined,

        reportDeadline: (draft as any).reportDeadline || undefined,
        lastReportDate: (draft as any).lastReportDate || undefined,

        patientType: (draft as any).patientType || undefined,
        treatmentStartDate: (draft as any).treatmentStartDate || undefined,
        treatmentDetails: (draft as any).treatmentDetails || undefined,

        clinicalFindings: (draft as any).clinicalFindings ?? defaultClinicalFindings,
        redFlagSymptoms: (draft as any).redFlagSymptoms ?? defaultRedFlags,
      };

      // 1) Patient update
      const updated = await updatePatientByAnyId(String(id), payload);
      if (!updated) throw new Error("Save failed (no response).");

      // 2) Measurement auto-log (Changes detected -> Save to Measurement table)
      try {
        const today = toLocalIsoDate(new Date());

        const checkAndCreate = async (
          prevValStr: any,
          nextValStr: any,
          type: "NT_PRO_BNP" | "GFR" | "BNP" | "EF" | "LVH",
          unit: string
        ) => {
          const prev = parseNum(prevValStr);
          const next = parseNum(nextValStr);

          console.log(`Checking ${type}: prev=${prev} (${prevValStr}), next=${next} (${nextValStr})`);

          if (next !== null && next !== prev) {
            console.log(`>> Creating measurement for ${type}:`, next);
            // Strapi 5 prefers documentId for relations if available
            const targetId = patient.documentId || patient.id;

            await createMeasurement({
              patientId: targetId,
              measurementDate: today,
              type,
              value: next,
              unit,
              doctorId: currentUser?.documentId || undefined,
              previousValue: prev,
              // No history row yet means the value has stood since registration.
              previousDate: String((patient as any)?.createdAt || "").slice(0, 10) || undefined,
            });
          }
        };

        const oldCF = (patient as any)?.clinicalFindings || {};
        const newCF = (draft as any)?.clinicalFindings || {};

        // GFR
        await checkAndCreate(oldCF.gfr30Value, newCF.gfr30Value, "GFR", "ml/min/1.73 m²");
        // NT-proBNP
        await checkAndCreate(oldCF.ntProBnpValue, newCF.ntProBnpValue, "NT_PRO_BNP", "pg/mL");
        // BNP
        await checkAndCreate(oldCF.bnpValue, newCF.bnpValue, "BNP", "pg/mL");
        // EF
        await checkAndCreate(oldCF.ef40Value, newCF.ef40Value, "EF", "%");
        // LVH
        await checkAndCreate(oldCF.lvh12Value, newCF.lvh12Value, "LVH", "mm");

      } catch (e: any) {
        console.warn("Measurement create skipped:", e);
        toast.error(e?.message || "Could not save the measurement record.");
      }

      // 3) Update primary cardiologist if changed
      const oldCardioDocId = (patient as any).primary_cardiologist?.documentId || "";
      if (selectedCardiologistDocId && selectedCardiologistDocId !== oldCardioDocId) {
        try {
          await strapiPut("/api/auth/doctor/update-primary-cardiologist", {
            patientDocumentId: patient.documentId || String(patient.id),
            doctorDocumentId: selectedCardiologistDocId,
          });
        } catch (e: any) {
          console.warn("Primary cardiologist update failed:", e);
          toast.error(e?.message || "Could not update the primary cardiologist.");
        }
      }

      // 4) Refetch patient (populate)
      const refreshed = await fetchPatientByAnyId(String(id));
      if (!refreshed) throw new Error("Save ok but refetch failed.");

      const merged: UIModel = {
        ...(refreshed as any),
        clinicalFindings: { ...defaultClinicalFindings, ...(refreshed as any).clinicalFindings },
        redFlagSymptoms: { ...defaultRedFlags, ...(refreshed as any).redFlagSymptoms },
      };

      try {
        const detailData = await strapiGet<any>(`/api/auth/doctor/patient-detail?patientDocumentId=${merged.documentId}`);
        if (detailData) {
          if (detailData.primaryCardiologist) {
            merged.primary_cardiologist = detailData.primaryCardiologist;
          }
          if (detailData.assignedSpecialists) { 
            merged.assigned_specialists = detailData.assignedSpecialists;
          }
          if (detailData.assignments) {
            setAssignments(detailData.assignments);
          }
          setHistoryRows(detailData.history || []);
          
          const measurements = detailData.history || [];
          setGfrChartData(
            measurements.filter((m: any) => m.type === "GFR")
                        .map((r: any) => ({ date: r.date || "", value: r.value }))
                        .sort((a: any, b: any) => a.date.localeCompare(b.date))
          );
          setNtProBnpChartData(
            measurements.filter((m: any) => m.type === "NT_PRO_BNP")
                        .map((r: any) => ({ date: r.date || "", value: r.value }))
                        .sort((a: any, b: any) => a.date.localeCompare(b.date))
          );

          const rows: ClinicalRow[] = measurements.map((r: any) => {
            let testName = r.type as string;
            if (r.type === "NT_PRO_BNP") testName = "NT-proBNP";
            if (r.type === "GFR") testName = "GFR";

            return {
              date: r.date,
              test: testName,
              value: `${r.value} ${r.unit ?? ""}`.trim(),
            };
          });

          rows.sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : a.test.localeCompare(b.test)));
          setClinicalRows(rows);
        }
      } catch (err) {
        console.warn("Failed to refetch details after save:", err);
      }

      setPatient(merged);
      setDraft(JSON.parse(JSON.stringify(merged)));
      setSelectedCardiologistDocId((merged as any).primary_cardiologist?.documentId || "");
      setIsEditing(false);

      toast.success("Patient record updated.");
    } catch (e: any) {
      console.error("[PatientDetails Save Error]:", e);
      const formatted = formatPatientSaveError(e, "PatientDetailsSave");
      if (formatted.missingFields && formatted.missingFields.length > 0) {
        setValidationMissingFields(formatted.missingFields.map(m => m.field));
        setShowValidationDialog(true);
      } else {
        toast.error(formatted.userMessage);
      }
    }
  };

  const generateDiagnosisSummary = (p: any) => {
    if (!p) return "";
    const cf: ClinicalFindings = p.clinicalFindings ?? defaultClinicalFindings;
    const rf: RedFlagSymptoms = p.redFlagSymptoms ?? defaultRedFlags;

    const clinical: string[] = [];
    const red: string[] = [];

    if (cf.lvh12) clinical.push(`LVH >12mm (${safeText(cf.lvh12Value)}mm)`);
    if (cf.ntProBnp) clinical.push(`Elevated NT-proBNP (${safeText(cf.ntProBnpValue)} pg/mL)`);
    if (cf.ef40) clinical.push(`Preserved EF (${safeText(cf.ef40Value)}%)`);
    if (cf.gfr30) clinical.push(`GFR >30 (${safeText(cf.gfr30Value)} ml/min/1.73m²)`);
    if (cf.age65) clinical.push(`Age ≥65 years (${safeText(cf.age65Value)} years)`);

    const echoItems: string[] = [];
    if (cf.echoEfValue) echoItems.push(`EF: ${cf.echoEfValue}%`);
    if (cf.echoIvsValue) echoItems.push(`IVS: ${cf.echoIvsValue}mm`);
    if (cf.echoPwValue) echoItems.push(`PW: ${cf.echoPwValue}mm`);
    if (cf.echoSddValue) echoItems.push(`SDD: ${cf.echoSddValue}`);
    if (cf.echoLaValue) echoItems.push(`LA: ${cf.echoLaValue}mm`);

    const extraSpecialtyItems: string[] = [];
    if (cf.nmBoneScintigraphyGrade) extraSpecialtyItems.push(`Nuclear Med - Bone Scintigraphy (GRADE): ${cf.nmBoneScintigraphyGrade}`);
    if (cf.geneticsAnomaly) extraSpecialtyItems.push(`Genetics - Anomaly: ${cf.geneticsAnomaly}`);
    const attrvBasisLabel = cf.geneticsAnomaly === "ATTRv" ? ATTRV_BASIS_OPTIONS.find((o) => o.value === cf.attrvBasis)?.label : undefined;
    if (attrvBasisLabel) extraSpecialtyItems.push(`Genetics - ATTRv basis: ${attrvBasisLabel}`);
    if (cf.hemSerumImmunofixation) extraSpecialtyItems.push(`Hematology - Serum Immunofixation: ${cf.hemSerumImmunofixation}`);
    if (cf.hemUrineImmunofixation) extraSpecialtyItems.push(`Hematology - Urine Immunofixation: ${cf.hemUrineImmunofixation}`);
    if (cf.hemFreeLightChain) extraSpecialtyItems.push(`Hematology - Free Light Chain: ${cf.hemFreeLightChain}`);
    if (cf.flcRatio) extraSpecialtyItems.push(`Hematology - FLC kappa/lambda ratio: ${cf.flcRatio}`);
    if (cf.hemPlasmaElectrophoresis) extraSpecialtyItems.push(`Hematology - Plasma Capillary Protein Electrophoresis: ${cf.hemPlasmaElectrophoresis}`);
    if (cf.hematologistExcluded === "Yes") extraSpecialtyItems.push("Hematology - Specialist excluded monoclonal gammopathy: Yes");

    const yn = (v?: string) => (v === "Yes" ? "Yes" : v === "No" ? "No" : "");
    const criteriaItems: string[] = [];
    if (cf.walk6mDistance) criteriaItems.push(`6-minute walk distance: ${cf.walk6mDistance} m`);
    if (cf.nyhaClass) criteriaItems.push(`NYHA functional class: ${cf.nyhaClass}`);
    if (yn(cf.severeLiverFailure)) criteriaItems.push(`Severe liver failure: ${yn(cf.severeLiverFailure)}`);
    if (yn(cf.hfTreatmentLastYear)) criteriaItems.push(`Heart failure treatment in the last year: ${yn(cf.hfTreatmentLastYear)}`);
    if (yn(cf.liverOrHeartTransplant)) criteriaItems.push(`Liver and/or heart transplant: ${yn(cf.liverOrHeartTransplant)}`);
    if (cf.modifiedBmi) criteriaItems.push(`Modified BMI (BMI x albumin): ${cf.modifiedBmi} mg/dl`);
    if (yn(cf.hospitalizationLast6M)) criteriaItems.push(`HF hospitalization in the last 6 months: ${yn(cf.hospitalizationLast6M)}`);
    if (yn(cf.ivDiureticErLast6M)) criteriaItems.push(`IV diuretic ER visit in the last 6 months: ${yn(cf.ivDiureticErLast6M)}`);

    if (rf.ecgHypovoltage) red.push("ECG hypovoltage");
    if (rf.pericardialEffusion) red.push("pericardial effusion");
    if (rf.biatrialDilation) red.push("biatrial dilation");
    if (rf.thickeningInteratrialSeptum) red.push("thickening of interatrial septum and valves");
    if (rf.fiveFiveFiveFinding) red.push("5-5-5 finding");
    if (rf.diastolicDysfunction) red.push("diastolic dysfunction with increased LV filling pressure");
    if (rf.intoleranceHeartFailure) red.push("intolerance to standard heart failure treatment");
    if (rf.spontaneousResolutionHypertension) red.push("spontaneous resolution of hypertension");
    if (rf.taviAorticStenosis) red.push("TAVI/aortic stenosis");
    if (rf.other && rf.otherValue) red.push(rf.otherValue);

    return `PATIENT DIAGNOSIS SUMMARY

Patient: ${safeText(p.firstName)} ${safeText(p.lastName)}
ID: ${p.id}
Status: ${safeText(p.statu) || "New"}

SIGNIFICANT CLINICAL FINDINGS:
${clinical.length ? clinical.map((x) => `• ${x}`).join("\n") : "• -"}

ECHOCARDIOGRAPHY (CARDIOLOGY):
${echoItems.length ? echoItems.map((x) => `• ${x}`).join("\n") : "• -"}

OTHER SPECIALTY FINDINGS:
${extraSpecialtyItems.length ? extraSpecialtyItems.map((x) => `• ${x}`).join("\n") : "• -"}

REPORT CRITERIA (SUT 4.2.70):
${criteriaItems.length ? criteriaItems.map((x) => `• ${x}`).join("\n") : "• -"}

RED FLAG SYMPTOMS:
${red.length ? red.map((x) => `• ${x}`).join("\n") : "• -"}

Generated on: ${new Date().toLocaleDateString("tr-TR")} ${new Date().toLocaleTimeString("tr-TR")}
`;
  };

  const copyDiagnosis = async () => {
    try {
      const text = generateDiagnosisSummary(draft ?? patient);
      await navigator.clipboard.writeText(text);
      toast.success("Report copied.");
    } catch {
      toast.error("Copy failed");
    }
  };

  const handleGeneratePDF = () => {
    const targetPatient = draft ?? patient;
    if (!targetPatient) return;

    // Everything that can block a report (SUT criteria + the data the PDF needs) is listed in the dialog for the
    // chosen report number, so the old pre-check that demanded every test for every report is gone.
    setReportNo(
      suggestReportNumber(targetPatient.treatmentStartDate, new Date(), targetPatient.lastReportDate, lastRecordedReportNo(reportHistory)),
    );
    setShowReportDialog(true);
  };

  const confirmGeneratePDF = () => {
    const targetPatient = draft ?? patient;
    if (!targetPatient) return;

    // Hard block (SUT 4.2.70): re-check right before generating, independent of the dialog state.
    const cfNow: ClinicalFindings = targetPatient.clinicalFindings ?? defaultClinicalFindings;
    const blockedNow =
      !evaluateReportEligibility(cfNow, reportNo).eligible ||
      evaluateReportDocumentData(cfNow, targetPatient.treatmentDetails, reportNo).length > 0;
    if (blockedNow) {
      toast.error("Report cannot be issued: criteria not met.");
      return;
    }
    setShowReportDialog(false);

    try {
      generatePatientDiagnosisPdf({
        id: targetPatient.id,
        documentId: targetPatient.documentId,
        firstName: targetPatient.firstName,
        lastName: targetPatient.lastName,
        gender: targetPatient.gender,
        dateOfBirth: targetPatient.dateOfBirth,
        contactNumber: targetPatient.contactNumber,
        email: targetPatient.email,
        statu: targetPatient.statu,
        institutionName: institutionName || (targetPatient as any).hospital?.name || undefined,
        primaryCardiologistName: (targetPatient as any).primary_cardiologist?.fullName || undefined,
        clinicalFindings: (targetPatient as any).clinicalFindings,
        redFlagSymptoms: (targetPatient as any).redFlagSymptoms,
        treatmentDetails: (targetPatient as any).treatmentDetails,
        reportNo,
      });

      toast.success("PDF report created.");

      const today = new Date();
      const nextDate = addMonths(today, REPORT_RENEWAL_PERIOD_MONTHS);
      // Local calendar dates: toISOString() is the UTC date, so a report issued between 00:00 and 03:00 would be dated a day early.
      const reportDateIso = toLocalIsoDate(today);
      const validUntilIso = toLocalIsoDate(nextDate);

      const payload: Partial<StrapiPatient> = {
        lastReportDate: reportDateIso,
        reportDeadline: validUntilIso,
        statu: "Follow Up",
      };

      // Report history: one entry per issued PDF, with the values the report rested on (they are overwritten at the next
      // renewal). The PDF is already out, so a failure here is reported but does not undo it.
      if (targetPatient.documentId) {
        recordReport({
          patientDocumentId: targetPatient.documentId,
          reportNo,
          reportDate: reportDateIso,
          validUntil: validUntilIso,
          snapshot: { clinicalFindings: cfNow, treatmentDetails: targetPatient.treatmentDetails ?? "" },
        })
          .then((entry) => setReportHistory((prev) => sortReportHistory([entry, ...prev.filter((e) => e.id !== entry.id)])))
          .catch((err) => {
            console.error("[PatientDetails] report PDF created but the history entry could not be saved:", err);
            toast.error("PDF created, but it could not be saved to the report history. Note the report number and date.");
          });
      }

      // The first report starts the treatment: seed what later reports are counted from (report-number suggestion,
      // the 9th-15th-month window of the 5th report, treatment reminders). Patient Type and Treatment Start Date are
      // only shown once a patient is "Follow Up", so without this a patient reported in the system would reach the
      // Report Tracker with no start date. Only empty values are filled; an entered start date or type is kept.
      if (reportNo === 1) {
        if (!String(targetPatient.treatmentStartDate ?? "").trim()) payload.treatmentStartDate = reportDateIso;
        if (!String(targetPatient.patientType ?? "").trim()) payload.patientType = "new";
      }

      updatePatientByAnyId(String(targetPatient.id), payload)
        .then((updated) => {
          if (!updated) return;
          toast.success("Report saved. Patient moved to Report Tracker (Follow Up).");
          // Keep the saved copy in step with the draft. Edit and Cancel reset the draft from `patient`, and Save sends the
          // whole draft, so a stale copy would put the old status and dates back on the next Save (the patient would
          // drop out of the Report Tracker again).
          const withReport = (m: UIModel | null): UIModel | null => (m ? { ...m, ...payload } : m);
          setPatient(withReport);
          setDraft(withReport);
        })
        .catch((err) => {
          console.error("[PatientDetails] report PDF created but the patient update failed:", err);
          toast.error("PDF created, but the report date could not be saved to the patient record. Refresh the page and check the patient status.");
        });

    } catch (e) {
      console.error(e);
      toast.error("An error occurred while creating the PDF.");
    }
  };

  const handleApproveAssignment = async (assignmentId: number) => {
    try {
      await strapiPost("/api/auth/doctor/assignments/approve", { assignmentId });
      toast.success("Assignment approved successfully");
      setRefreshKey(prev => prev + 1);
    } catch (e: any) {
      toast.error(e?.message || "Failed to approve assignment");
    }
  };

  const handleRejectAssignment = async (assignmentId: number) => {
    try {
      await strapiPost("/api/auth/doctor/assignments/reject", { assignmentId });
      toast.success("Assignment rejected successfully");
      setRefreshKey(prev => prev + 1);
    } catch (e: any) {
      toast.error(e?.message || "Failed to reject assignment");
    }
  };

  const handleReturnToCardiologistDirect = async (assignmentId: number) => {
    const confirmReturn = window.confirm(
      "Are you sure you want to return this patient to the primary cardiologist?\n\nThis means your review is complete."
    );
    if (!confirmReturn) return;

    try {
      if (!patient.documentId) return;
      await strapiPost("/api/auth/doctor/return-to-cardiologist", {
        patientDocumentId: patient.documentId,
        assignmentId: assignmentId
      });
      toast.success("Returned to cardiologist successfully");
      setRefreshKey(prev => prev + 1);
    } catch (e: any) {
      toast.error(e?.message || "Failed to return patient");
    }
  };

  // In-page section navigation (redesign preview): highlight the section in view.
  const [activeSection, setActiveSection] = useState<string>("overview");
  const patientLoaded = Boolean(patient && draft);
  useEffect(() => {
    if (!patientLoaded || typeof IntersectionObserver === "undefined") return;
    const els = DETAIL_SECTIONS.map((x) => document.getElementById(x.id)).filter(Boolean) as HTMLElement[];
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActiveSection(visible[0].target.id);
      },
      { rootMargin: "-200px 0px -55% 0px", threshold: 0 },
    );
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [patientLoaded]);

  if (!patient || !draft) {
    if (!patient || !draft) {
      // If we have an error, show it instead of loading
      // We don't have explicit error state variable exposed here easily unless we add it, 
      // but the component above creates one in useEffect but doesn't store it in a way we check here.
      // Let's assume if it takes too long it's weird, but for now just "Loading..."
      // Ideally we should use the 'error' state if we had one.

      // Check if we hit a permission/fetch error
      // Since we don't have 'error' state in this scope (it was local to useEffect but lost),
      // let's add a global error state for this component.
      return (
        <Layout>
          <div className="flex flex-col items-center justify-center p-12 text-slate-500">
            <div className="text-lg font-semibold mb-2">Loading Patient Details...</div>
            <div className="text-sm">If this takes too long, please check your connection or previous errors.</div>
          </div>
        </Layout>
      );
    }
  }

  const cf: ClinicalFindings = (draft as any).clinicalFindings ?? defaultClinicalFindings;
  const rf: RedFlagSymptoms = (draft as any).redFlagSymptoms ?? defaultRedFlags;
  const setCF = (patch: Partial<ClinicalFindings>) => setDraft({ ...draft, clinicalFindings: { ...cf, ...patch } } as any);

  // SUT 4.2.70 eligibility for the report number picked in the "Rapor oluştur" dialog, plus the data the PDF itself needs
  // (Treatment Details always, the echo block for the first report only). Both are listed together as blockers.
  const eligibility = evaluateReportEligibility(cf, reportNo);
  const reportBlockers = [...eligibility.issues, ...evaluateReportDocumentData(cf, draft.treatmentDetails, reportNo)];
  const canGenerateReport = reportBlockers.length === 0;
  const firstReportDate = draft.treatmentStartDate;
  // Report history: the suggestion continues from the highest number on record; a number that is already on record is flagged.
  const lastRecordedNo = lastRecordedReportNo(reportHistory);
  const lastRecordedEntry = lastRecordedNo ? reportHistory.find((h) => h.reportNo === lastRecordedNo) : undefined;
  const alreadyRecorded = reportHistory.find((h) => h.reportNo === reportNo);
  const suggestedReportNo = suggestReportNumber(firstReportDate, new Date(), draft.lastReportDate, lastRecordedNo);
  // 5th report: the hospitalisation / ER question covers the 6 months before it (month 9 to month 15 of the schedule).
  const hospWindow = hospitalizationWindow(firstReportDate);
  const fmtDay = (d: Date) => d.toLocaleDateString("tr-TR");

  // Summary header: readiness of the next suggested report (same SUT rules as the report dialog).
  const headerReadiness = (() => {
    const no = suggestedReportNo;
    const issues = [...evaluateReportEligibility(cf, no).issues, ...evaluateReportDocumentData(cf, draft.treatmentDetails, no)];
    return { no: `#${no}`, ready: issues.length === 0, open: issues.length, titles: issues.map((i: any) => i.message ?? String(i)).join("\n") };
  })();
  const headerAge = (() => {
    const dob = safeText((patient as any).dateOfBirth);
    if (!dob) return null;
    const b = new Date(dob);
    if (Number.isNaN(b.getTime())) return null;
    const t = new Date();
    let age = t.getFullYear() - b.getFullYear();
    if (t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate())) age--;
    return age;
  })();

  const otherButtonsDisabled = isEditing;

  // View mode: fields are disabled only to stop edits, so their values must stay fully readable (the shared
  // components dim disabled controls to 50% opacity, which made the record hard to read). Edit mode keeps the dimmed
  // look, so locked fields still stand out from editable ones there.
  const readableWhenLocked = isEditing
    ? ""
    : "[&_input:disabled]:opacity-100 [&_input:disabled]:text-slate-900 [&_input:disabled]:cursor-default " +
      "[&_textarea:disabled]:opacity-100 [&_textarea:disabled]:text-slate-900 [&_textarea:disabled]:cursor-default " +
      "[&_select:disabled]:opacity-100 [&_select:disabled]:text-slate-900 [&_select:disabled]:cursor-default " +
      "[&_button[role=combobox]:disabled]:opacity-100 [&_button[role=combobox]:disabled]:text-slate-900 [&_button[role=combobox]:disabled]:cursor-default";

  return (
    <Layout>
      <div className={readableWhenLocked}>
        {/* ── Sticky patient summary ── */}
        <div className="-mx-4 -mt-5 mb-6 border-b border-border bg-card px-4 sm:-mx-6 sm:-mt-6 sm:px-6 md:sticky md:top-14 md:z-20 lg:-mx-8 lg:px-8">
          <div className="flex flex-col gap-3 pt-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <Link
                to="/patients"
                aria-label="Back to patient list"
                className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-input text-muted-foreground hover:bg-accent hover:text-foreground`}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <h1 className="truncate text-2xl font-semibold tracking-tight text-foreground">{fullName}</h1>
                  <PatientStatusChip status={safeText(patient.statu) || "New"} />
                  {(patient.statu === "Follow Up" || patient.reportDeadline) && (
                    <DeadlineChip daysLeft={daysUntilReportDeadline(patient.reportDeadline)} />
                  )}
                  {!["New", "Diagnostic Process", "Follow Up"].includes(safeText(patient.statu) || "New") ? null : headerReadiness.ready ? (
                    <StatusChip kind="ok">Report {headerReadiness.no}: criteria met</StatusChip>
                  ) : (
                    <span className="status-chip status-none" title={headerReadiness.titles}>
                      <ListChecks className="h-3 w-3" aria-hidden="true" />
                      Report {headerReadiness.no}: {headerReadiness.open} item{headerReadiness.open === 1 ? "" : "s"} open
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted-foreground tabular-nums">
                  <span>ID {patient.id}</span>
                  {headerAge !== null && <span>{headerAge} y</span>}
                  {safeText((patient as any).gender) && <span>{safeText((patient as any).gender)}</span>}
                  <span>
                    Cardiologist:{" "}
                    <span className="text-foreground">{(patient as any).primary_cardiologist?.fullName || "not assigned"}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Actions: one primary, the rest secondary. Phone: 2-column grid. */}
            <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              {!isEditing ? (
                <>
                  <Button className={`h-9 hover:bg-primary-hover ${uiDisabledClass(otherButtonsDisabled)}`} onClick={handleGeneratePDF}>
                    <FileBarChart className="h-4 w-4" />
                    Generate report
                  </Button>
                  <Button variant="outline" className="h-9" onClick={startEdit}>
                    <Pencil className="h-4 w-4" />
                    Edit
                  </Button>
                  <Button asChild variant="outline" className={`h-9 ${uiDisabledClass(otherButtonsDisabled)}`}>
                    <Link to={`/patients/${patient.documentId || patient.id}/assign`}>
                      <UserPlus className="h-4 w-4" />
                      Assign
                    </Link>
                  </Button>
                </>
              ) : (
                <>
                  <Button className="h-9 hover:bg-primary-hover" onClick={save} disabled={saving}>
                    <Save className="h-4 w-4" />
                    {saving ? "Saving..." : "Save changes"}
                  </Button>
                  <Button variant="outline" className="h-9" onClick={cancelEdit}>
                    Cancel
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Section nav */}
          <nav aria-label="Patient record sections" className="-mb-px mt-3 flex gap-1 overflow-x-auto">
            {DETAIL_SECTIONS.map((sec) => (
              <a
                key={sec.id}
                href={`#${sec.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById(sec.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                  setActiveSection(sec.id);
                }}
                aria-current={activeSection === sec.id ? "location" : undefined}
                className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                  activeSection === sec.id
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
                }`}
              >
                {sec.label}
              </a>
            ))}
          </nav>
        </div>

        {isEditing && (
          <div className="mb-4 flex items-center gap-2 rounded-md border border-status-due-border bg-status-due-bg px-3 py-2 text-sm text-status-due" role="status">
            <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
            Editing. Save or cancel your changes before generating a report or assigning the patient.
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card id="overview" className="scroll-mt-52">
            <CardHeader>
              <CardTitle>Patient Information</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2 gap-3">
                <div>
                  <div className="text-xs text-slate-500 mb-1">First Name <span className="text-red-600">*</span></div>
                  <Input aria-label="First Name"
                    value={safeText(draft.firstName)}
                    disabled={!isEditing}
                    onChange={(e) => setDraft({ ...draft, firstName: e.target.value } as any)}
                  />
                </div>
                <div>
                  <div className="text-xs text-slate-500 mb-1">Last Name <span className="text-red-600">*</span></div>
                  <Input aria-label="Last Name"
                    value={safeText(draft.lastName)}
                    disabled={!isEditing}
                    onChange={(e) => setDraft({ ...draft, lastName: e.target.value } as any)}
                  />
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500 mb-1">Gender <span className="text-red-600">*</span></div>
                <Select
                  value={safeText((draft as any).gender) || "unspecified"}
                  onValueChange={(v) => setDraft({ ...draft, gender: v === "unspecified" ? null : v } as any)}
                  disabled={!isEditing}
                >
                  <SelectTrigger aria-label="Gender">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-white">
                    <SelectItem value="unspecified">-</SelectItem>
                    <SelectItem value="Female">Female</SelectItem>
                    <SelectItem value="Male">Male</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2 gap-3">
                <div>
                  <div className="text-xs text-slate-500 mb-1">Date of Birth</div>
                  <DateOfBirthSelect aria-label="Date of Birth"
                    value={safeText((draft as any).dateOfBirth)}
                    disabled={!isEditing}
                    onChange={(val) => setDraft({ ...draft, dateOfBirth: val } as any)}
                  />
                </div>
                <div>
                  <div className="text-xs text-slate-500 mb-1">Contact Number <span className="text-red-600">*</span></div>
                  <Input aria-label="Contact Number"
                    value={safeText((draft as any).contactNumber)}
                    disabled={!isEditing}
                    onChange={(e) => setDraft({ ...draft, contactNumber: e.target.value } as any)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2 gap-3">
                <div>
                  <div className="text-xs text-slate-500 mb-1">Last Visit <span className="text-red-600">*</span></div>
                  <DateInputDdMmYyyy aria-label="Last Visit"
                    value={safeText((draft as any).lastVisit)}
                    disabled={!isEditing}
                    onChange={(isoVal) => setDraft({ ...draft, lastVisit: isoVal } as any)}
                  />
                </div>
                <div>
                  <div className="text-xs text-slate-500 mb-1">Next Appointment <span className="text-red-600">*</span></div>
                  <DateInputDdMmYyyy aria-label="Next Appointment"
                    value={safeText((draft as any).nextAppointment)}
                    disabled={!isEditing}
                    onChange={(isoVal) => setDraft({ ...draft, nextAppointment: isoVal || null } as any)}
                  />
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500 mb-1">Email <span className="text-red-600">*</span></div>
                <Input aria-label="Email"
                  value={safeText((draft as any).email)}
                  disabled={!isEditing}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value } as any)}
                />
              </div>

              <div>
                <div className="text-xs text-slate-500 mb-1">Address</div>
                <Input aria-label="Address"
                  value={safeText((draft as any).address)}
                  disabled={!isEditing}
                  onChange={(e) => setDraft({ ...draft, address: e.target.value } as any)}
                />
              </div>

              <div>
                <div className="text-xs text-slate-500 mb-1">Clinical Status</div>
                <Textarea aria-label="Clinical Status"
                  value={safeText((draft as any).clinicalStatus)}
                  disabled={!isEditing}
                  onChange={(e) => setDraft({ ...draft, clinicalStatus: e.target.value } as any)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2 gap-3">
                <div>
                  <div className="text-xs text-slate-500 mb-1">KVKK Consent Status</div>
                  <Select
                    value={safeText((draft as any).kvkkConsentStatus) || "pending"}
                    onValueChange={(v) => setDraft({ ...draft, kvkkConsentStatus: v } as any)}
                    disabled={!isEditing}
                  >
                    <SelectTrigger aria-label="KVKK Consent Status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-white">
                      <SelectItem value="pending">Pending</SelectItem>
                      <SelectItem value="approved">Approved</SelectItem>
                      <SelectItem value="rejected">Rejected</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <div className="text-xs text-slate-500 mb-1">KVKK Consent At</div>
                  <DateInputDdMmYyyy aria-label="KVKK Consent At"
                    value={safeText((draft as any).kvkkConsentAt)}
                    disabled={!isEditing}
                    onChange={(isoVal) => setDraft({ ...draft, kvkkConsentAt: isoVal || null } as any)}
                  />
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500 mb-1">Status</div>
                <Select
                  value={safeText((draft as any).statu) || "New"}
                  onValueChange={(v) => setDraft({ ...draft, statu: v } as any)}
                  disabled={!isEditing}
                >
                  <SelectTrigger aria-label="Status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-white">
                    <SelectItem value="New">New</SelectItem>
                    <SelectItem value="Diagnostic Process">Diagnostic Process</SelectItem>
                    <SelectItem value="Follow Up">Follow Up</SelectItem>
                    <SelectItem value="Amyloidosis was ruled out">Amyloidosis Ruled Out</SelectItem>
                    <SelectItem value="Archived">Archived</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {safeText((draft as any).statu) === "Amyloidosis was ruled out" && (
                <div>
                  <div className="text-xs text-slate-500 mb-1">Reason</div>
                  <Textarea aria-label="Reason"
                    value={safeText((draft as any).cancellationReason)}
                    disabled={!isEditing}
                    onChange={(e) => setDraft({ ...draft, cancellationReason: e.target.value } as any)}
                  />
                </div>
              )}

              {/* Treatment Follow-Up fields - shown for Follow Up patients */}
              {safeText((draft as any).statu) === "Follow Up" && (
                <>
                  <div>
                    <div className="text-xs text-slate-500 mb-1 flex items-center gap-1.5">
                      Patient Type
                      <FieldTooltip text="New Patient or Continuing Patient — determines the treatment milestone schedule used to calculate treatment reminders." />
                    </div>
                    <Select
                      value={safeText((draft as any).patientType) || undefined}
                      onValueChange={(v) => setDraft({ ...draft, patientType: v } as any)}
                      disabled={!isEditing}
                    >
                      <SelectTrigger aria-label="Patient Type">
                        <SelectValue placeholder="Select patient type" />
                      </SelectTrigger>
                      <SelectContent className="bg-white">
                        {PATIENT_TYPE_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <div className="text-xs text-slate-500 mb-1 flex items-center gap-1.5">
                        Treatment Start Date
                        <FieldTooltip text="The baseline date Current Treatment Month and all treatment reminders are calculated from." />
                      </div>
                      <DateInputDdMmYyyy aria-label="Treatment Start Date"
                        value={safeText((draft as any).treatmentStartDate)}
                        disabled={!isEditing}
                        onChange={(isoVal) => setDraft({ ...draft, treatmentStartDate: isoVal || null } as any)}
                      />
                    </div>
                    {calculateCurrentTreatmentMonth((draft as any).treatmentStartDate) !== null && (
                      <div className="flex items-center gap-2 px-3 py-2 mt-5 bg-cyan-50 border border-cyan-200 rounded-xl h-fit">
                        <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                          Current Treatment Month:
                          <FieldTooltip text="Calculated automatically from Treatment Start Date. Not editable." />
                        </span>
                        <span className="text-sm font-bold text-primary">
                          Month {calculateCurrentTreatmentMonth((draft as any).treatmentStartDate)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Month 15 Tafamidis continuation warning — a medical criteria
                      reminder, distinct from the treatment/report reminder engine
                      below. Purely derived from Current Treatment Month; nothing
                      persisted, so it naturally stops once the patient moves past
                      Month 15 (no dismissal/acknowledgement needed or stored). */}
                  {calculateCurrentTreatmentMonth((draft as any).treatmentStartDate) === TAFAMIDIS_CONTINUATION_REVIEW_MONTH && (
                    <div className="flex items-start gap-3 px-4 py-3 bg-red-50 border border-red-200 rounded-xl">
                      <AlertTriangle className="w-5 h-5 flex-shrink-0 text-red-600 mt-0.5" />
                      <div>
                        <div className="text-[11px] font-semibold text-red-600 uppercase tracking-wide mb-0.5">
                          {TAFAMIDIS_CONTINUATION_WARNING.label}
                        </div>
                        <div className="text-sm font-bold text-red-700 mb-1">
                          {TAFAMIDIS_CONTINUATION_WARNING.title}
                        </div>
                        <p className="text-xs text-red-700 mb-1">{TAFAMIDIS_CONTINUATION_WARNING.body}</p>
                        <p className="text-xs font-medium text-red-700">{TAFAMIDIS_CONTINUATION_WARNING.conclusion}</p>
                      </div>
                    </div>
                  )}

                  {/* Treatment reminder — a separate concept from the report renewal
                      date/status shown further below. */}
                  {(() => {
                    const followUp = getTreatmentFollowUpInfo(
                      (draft as any).treatmentStartDate,
                      (draft as any).patientType,
                      (draft as any).lastReportDate
                    );
                    if (!followUp) return null;
                    const statusStyles: Record<string, string> = {
                      Overdue: 'bg-red-100 text-red-700 border-red-200',
                      Due: 'bg-amber-100 text-amber-700 border-amber-200',
                      Upcoming: 'bg-emerald-100 text-emerald-700 border-emerald-200',
                    };
                    const isOverdue = followUp.treatmentReminderStatus === 'Overdue';
                    return (
                      <div className="space-y-2">
                        {/* Overdue refers to a PAST milestone (previousTreatmentReminderDate),
                            never to nextTreatmentReminderDate below — showing the Overdue badge
                            next to a future date with no further context was confusing, so the
                            overdue milestone now gets its own explicit row when it applies. */}
                        {isOverdue && followUp.previousTreatmentReminderDate && (
                          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-red-50 border border-red-200 rounded-xl">
                            <div className="text-xs text-red-700 flex items-center gap-1.5">
                              <span>
                                Treatment reminder overdue since{' '}
                                <span className="font-semibold">
                                  {isoToDdMmYyyy(formatMilestoneDateIso(followUp.previousTreatmentReminderDate))}
                                </span>
                              </span>
                              <FieldTooltip text="This past treatment milestone has not been covered by a report yet. There is no separate action to acknowledge it — it's automatically marked as handled once Last Report Date (below) reaches or passes this date." />
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusStyles.Overdue}`}>
                              Overdue
                            </span>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl">
                          <div className="text-xs text-slate-500 flex items-center gap-1.5">
                            <span>
                              {isOverdue ? 'Next Treatment Reminder (after the above is addressed):' : 'Next Treatment Reminder:'}{' '}
                              <span className="font-semibold text-slate-800">
                                {isoToDdMmYyyy(formatMilestoneDateIso(followUp.nextTreatmentReminderDate))}
                              </span>
                            </span>
                            {!isOverdue && (
                              <FieldTooltip text="The next treatment milestone based on Patient Type and Treatment Start Date. There is no separate action to acknowledge it — it's automatically marked as handled once Last Report Date (below) reaches or passes this date, and the schedule moves on to the following milestone." />
                            )}
                          </div>
                          {!isOverdue && (
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusStyles[followUp.treatmentReminderStatus]}`}>
                              {followUp.treatmentReminderStatus}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                </>
              )}

              {/* Treatment Details is needed before ANY report can be generated, and the report can be started from every status,
                  so it is shown for every patient. It used to sit inside the "Follow Up" block above, which left a New /
                  Diagnostic Process patient no way to fill it in before the first report. */}
              <div>
                <div className="text-xs text-slate-500 mb-1 flex items-center gap-1.5">
                  Treatment Details
                  <span className="text-xs font-normal text-slate-500">(required before the report can be generated)</span>
                  <FieldTooltip text="Free-text notes about the patient's treatment, included in the generated PDF report." />
                </div>
                <Textarea aria-label="Treatment Details"
                  value={safeText((draft as any).treatmentDetails)}
                  disabled={!isEditing}
                  onChange={(e) => setDraft({ ...draft, treatmentDetails: e.target.value } as any)}
                  placeholder="Enter treatment-related information to include in the patient report"
                  className="min-h-24"
                />
              </div>

              {/* Report Date - shown for Follow_Up patients */}
              {safeText((draft as any).statu) === "Follow Up" && reportDate && (
                <div className="p-3 bg-teal-50 border border-teal-200 rounded-xl">
                  <div className="text-xs text-teal-600 font-medium mb-1 flex items-center gap-1">
                    <FileBarChart className="w-3.5 h-3.5" />
                    Report Date
                  </div>
                  <div className="text-sm font-semibold text-teal-800">
                    {new Date(reportDate).toLocaleDateString('tr-TR', {
                      year: 'numeric', month: 'long', day: 'numeric',
                      hour: '2-digit', minute: '2-digit'
                    })}
                  </div>
                </div>
              )}

              {/* Last Report Date & Report Deadline - editable */}
              {safeText((draft as any).statu) === "Follow Up" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs text-slate-500 mb-1 flex items-center gap-1.5">
                      Last Report Date
                      <FieldTooltip text="The date the most recently filed report covers. Updating this also marks the most recently passed treatment reminder as addressed and automatically recalculates Report Deadline (Last Report Date + 3 calendar months)." />
                    </div>
                    <DateInputDdMmYyyy aria-label="Last Report Date"
                      value={safeText((draft as any).lastReportDate)}
                      disabled={!isEditing}
                      onChange={(newDate) => {
                        let newDeadline = (draft as any).reportDeadline;
                        if (newDate) {
                          const d = new Date(newDate);
                          if (!isNaN(d.getTime())) {
                            newDeadline = addMonths(d, REPORT_RENEWAL_PERIOD_MONTHS).toISOString().split('T')[0];
                          }
                        }
                        setDraft({ 
                          ...draft, 
                          lastReportDate: newDate || null, 
                          reportDeadline: newDeadline 
                        } as any);
                      }}
                    />
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 mb-1 flex items-center gap-1.5">
                      Report Deadline
                      <FieldTooltip text="Automatically set to Last Report Date + 3 calendar months. Drives the report renewal warnings shown on the dashboard and Report Tracker — adjust it manually only if the renewal date is genuinely different." />
                    </div>
                    <DateInputDdMmYyyy aria-label="Report Deadline"
                      value={safeText((draft as any).reportDeadline)}
                      disabled={!isEditing}
                      onChange={(isoVal) => setDraft({ ...draft, reportDeadline: isoVal || null } as any)}
                    />
                  </div>
                </div>
              )}

              {/* Institution */}
              {institutionName && (
                <div className="mt-4 pt-4 border-t border-slate-100">
                  <div className="text-xs text-slate-500 mb-1">Institution / Hospital</div>
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-cyan-700" />
                    <span className="text-sm font-medium text-slate-700">{institutionName}</span>
                  </div>
                </div>
              )}

              {/* Care Team Section */}
              <div className="mt-4 pt-4 border-t border-slate-100">
                <div className="text-sm font-semibold text-slate-800 mb-2">Care Team</div>

                <div className="mb-2">
                  <div className="text-xs text-slate-500 mb-1">
                    Primary Cardiologist <span className="text-red-600">*</span>
                  </div>
                  {isEditing ? (
                    <Select
                      value={selectedCardiologistDocId || ""}
                      onValueChange={(v) => setSelectedCardiologistDocId(v)}
                    >
                      <SelectTrigger aria-label="Primary Cardiologist" className={!selectedCardiologistDocId ? "border-red-300" : ""}>
                        <SelectValue placeholder="Select a cardiologist" />
                      </SelectTrigger>
                      <SelectContent className="bg-white">
                        {allDoctors.map((doc) => (
                          <SelectItem key={doc.documentId} value={doc.documentId}>
                            {doc.fullName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <div className="text-sm font-medium text-slate-700">
                      {(patient as any).primary_cardiologist?.fullName || (
                        <span className="text-red-600 italic">Not Assigned</span>
                      )}
                    </div>
                  )}
                </div>

                {(patient as any).assigned_specialists && (patient as any).assigned_specialists.length > 0 && (
                  <div>
                    <div className="text-xs text-slate-500 mb-1">Consulting Specialists</div>
                    <div className="flex flex-col gap-1">
                      {(patient as any).assigned_specialists.map((s: any) => (
                        <div key={s.id} className="text-sm text-slate-600 bg-slate-50 px-2 py-1 rounded">
                          {s.fullName} <span className="text-xs text-slate-500">({s.specialty})</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-2">
                <Checkbox aria-label="Permission to share caregiver information received"
                  checked={Boolean((draft as any).allowCaregiver)}
                  disabled={!isEditing}
                  onCheckedChange={(v) => setDraft({ ...draft, allowCaregiver: Boolean(v) } as any)}
                />
                <span className="text-sm text-slate-600">Permission to share caregiver information received</span>
              </div>
            </CardContent>
          </Card>

          <Card id="clinical" className="scroll-mt-52">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Clinical Findings</CardTitle>

              <Dialog>
                <DialogTrigger asChild>
                  <Button variant="outline" className="rounded-xl">
                    Historical Records
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-4xl max-h-[90vh] overflow-auto">
                  <DialogHeader>
                    <DialogTitle>Clinical Records</DialogTitle>
                    <DialogDescription>
                      This table shows the historical clinical measurement records for the patient.
                    </DialogDescription>
                  </DialogHeader>

                  <div className="flex flex-col gap-4 mt-4">
                    {/* Filters */}
                    <div className="flex flex-wrap gap-4 items-end">
                      <div className="w-[200px]">
                        <div className="text-xs text-slate-500 mb-1">Filter by Test</div>
                        <Select value={filterTest} onValueChange={setFilterTest}>
                          <SelectTrigger aria-label="Filter by Test">
                            <SelectValue placeholder="All Tests" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All Tests</SelectItem>
                            <SelectItem value="GFR">GFR</SelectItem>
                            <SelectItem value="NT-proBNP">NT-proBNP</SelectItem>
                            <SelectItem value="BNP">BNP</SelectItem>
                            <SelectItem value="EF">EF</SelectItem>
                            <SelectItem value="LVH">LVH</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="w-[150px]">
                        <div className="text-xs text-slate-500 mb-1">Sort by Date</div>
                        <Select value={sortOrder} onValueChange={(v: "asc" | "desc") => setSortOrder(v)}>
                          <SelectTrigger aria-label="Sort by Date">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="desc">Newest First</SelectItem>
                            <SelectItem value="asc">Oldest First</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="border rounded-xl overflow-hidden">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Test</TableHead>
                            <TableHead>Value</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredClinicalRows.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={3} className="text-slate-600">
                                No measurement records found.
                              </TableCell>
                            </TableRow>
                          ) : (
                            filteredClinicalRows.map((r, i) => (
                              <TableRow key={i}>
                                <TableCell>{r.date}</TableCell>
                                <TableCell>{r.test}</TableCell>
                                <TableCell>{r.value}</TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="flex items-center gap-3">
                <Checkbox aria-label="LVH > 12"
                  checked={cf.lvh12}
                  disabled={!isEditing}
                  onCheckedChange={(v) =>
                    setDraft({ ...draft, clinicalFindings: { ...cf, lvh12: Boolean(v) } } as any)
                  }
                />
                <div className="text-sm text-slate-700 w-28">LVH &gt; 12</div>
                <Input
                  className="w-24"
                  value={safeText(cf.lvh12Value)}
                  disabled={!isEditing}
                  onChange={(e) =>
                    setDraft({ ...draft, clinicalFindings: { ...cf, lvh12Value: e.target.value } } as any)
                  }
                />
                <div className="text-xs text-slate-500">mm</div>
              </div>

              <div className="flex items-center gap-3">
                <Checkbox aria-label="NT-proBNP > 600 (or) BNP > 150"
                  checked={cf.ntProBnp}
                  disabled={!isEditing}
                  onCheckedChange={(v) =>
                    setDraft({ ...draft, clinicalFindings: { ...cf, ntProBnp: Boolean(v) } } as any)
                  }
                />
                <div className="text-sm text-slate-700 flex-1">NT-proBNP &gt; 600 (or) BNP &gt; 150</div>
                <Button variant="outline" size="icon" className="rounded-lg" aria-label="NT-proBNP trend" title="NT-proBNP trend" onClick={() => setShowNtProBnpChart(true)}>
                  <TrendingUp className="w-4 h-4" />
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-3 pl-8">
                <div>
                  <div className="text-xs text-slate-500 mb-1">NT-proBNP</div>
                  <Input aria-label="NT-proBNP"
                    value={safeText(cf.ntProBnpValue)}
                    disabled={!isEditing}
                    onChange={(e) =>
                      setDraft({ ...draft, clinicalFindings: { ...cf, ntProBnpValue: e.target.value } } as any)
                    }
                  />
                </div>
                <div>
                  <div className="text-xs text-slate-500 mb-1">BNP</div>
                  <Input aria-label="BNP"
                    value={safeText(cf.bnpValue)}
                    disabled={!isEditing}
                    onChange={(e) => setDraft({ ...draft, clinicalFindings: { ...cf, bnpValue: e.target.value } } as any)}
                  />
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Checkbox aria-label="GFR > 30 ml/min/1.73 m²"
                  checked={cf.gfr30}
                  disabled={!isEditing}
                  onCheckedChange={(v) =>
                    setDraft({ ...draft, clinicalFindings: { ...cf, gfr30: Boolean(v) } } as any)
                  }
                />
                <div className="text-sm text-slate-700 flex-1">GFR &gt; 30 ml/min/1.73 m²</div>
                <Button variant="outline" size="icon" className="rounded-lg" aria-label="GFR trend" title="GFR trend" onClick={() => setShowGfrChart(true)}>
                  <TrendingUp className="w-4 h-4" />
                </Button>
              </div>

              <div className="pl-8">
                <div className="text-xs text-slate-500 mb-1">GFR</div>
                <Input aria-label="GFR"
                  value={safeText(cf.gfr30Value)}
                  disabled={!isEditing}
                  onChange={(e) => setDraft({ ...draft, clinicalFindings: { ...cf, gfr30Value: e.target.value } } as any)}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Red Flag Symptoms</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {[
                ["ecgHypovoltage", "ECG Hypovoltage"],
                ["pericardialEffusion", "Pericardial Effusion"],
                ["biatrialDilation", "Biatrial Dilation"],
                ["thickeningInteratrialSeptum", "Thickening of the Interatrial Septum and Valves"],
                ["fiveFiveFiveFinding", "5-5-5 Finding"],
                ["diastolicDysfunction", "Diastolic Dysfunction with Increased LV Filling Pressure"],
                ["intoleranceHeartFailure", "Intolerance to Standard Heart Failure Treatment"],
                ["spontaneousResolutionHypertension", "Spontaneous Resolution of Hypertension"],
                ["taviAorticStenosis", "TAVI / Aortic Stenosis"],
              ].map(([key, label]) => (
                <div key={key} className="flex items-center gap-2">
                  <Checkbox aria-label={label}
                    checked={Boolean((rf as any)[key])}
                    disabled={!isEditing}
                    onCheckedChange={(v) =>
                      setDraft({ ...draft, redFlagSymptoms: { ...rf, [key]: Boolean(v) } } as any)
                    }
                  />
                  <span className="text-sm text-slate-700">{label}</span>
                </div>
              ))}

              <div className="pt-2">
                <div className="flex items-center gap-2 mb-2">
                  <Checkbox aria-label="Other / Doctor’s Comment"
                    checked={rf.other}
                    disabled={!isEditing}
                    onCheckedChange={(v) => setDraft({ ...draft, redFlagSymptoms: { ...rf, other: Boolean(v) } } as any)}
                  />
                  <span className="text-sm text-slate-700">Other / Doctor’s Comment</span>
                </div>
                <Textarea
                  value={safeText(rf.otherValue)}
                  disabled={!isEditing || !rf.other}
                  onChange={(e) =>
                    setDraft({ ...draft, redFlagSymptoms: { ...rf, otherValue: e.target.value } } as any)
                  }
                  placeholder="Notes..."
                  aria-label="Other / Doctor’s Comment notes"
                />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* ── Patient Assignments Section ── */}
        <Card id="specialists" className="mt-6 scroll-mt-52">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
              Patient Assignments
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="border rounded-xl overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Assigned Specialty</TableHead>
                    <TableHead>Assigned Hospital</TableHead>
                    <TableHead>Assigned Physician</TableHead>
                    <TableHead>Assignment Date</TableHead>
                    <TableHead>Last Updated</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {assignments.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center text-slate-500 py-6">
                        No assignments found for this patient.
                      </TableCell>
                    </TableRow>
                  ) : (
                    assignments.map((assign: any) => {
                      const lastUpdatedDate = new Date(assign.lastUpdated);
                      const now = new Date();
                      const diffMs = now.getTime() - lastUpdatedDate.getTime();
                      const isWithin24Hours = diffMs < 24 * 60 * 60 * 1000;
                      const isAssignedPhysician = currentUser?.documentId && assign.doctorDocumentId === currentUser.documentId;
                      
                      const hoursLeft = Math.max(0, 24 - diffMs / (1000 * 60 * 60));
                      const hours = Math.floor(hoursLeft);
                      const minutes = Math.floor((hoursLeft - hours) * 60);

                      return (
                        <TableRow key={assign.id}>
                          <TableCell className="font-medium">{assign.specialty}</TableCell>
                          <TableCell>{assign.hospital}</TableCell>
                          <TableCell>{assign.physician}</TableCell>
                          <TableCell>
                            {assign.assignedDate ? new Date(assign.assignedDate).toLocaleDateString('en-US', { 
                              year: 'numeric', month: 'short', day: 'numeric'
                            }) : '-'}
                          </TableCell>
                          <TableCell>
                            {assign.lastUpdated ? new Date(assign.lastUpdated).toLocaleDateString('en-US', { 
                              year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
                            }) : '-'}
                          </TableCell>
                          <TableCell>
                            <Badge className={
                              assign.status === 'Approved' ? 'bg-emerald-100 text-emerald-800 border-emerald-200' :
                              assign.status === 'Rejected' ? 'bg-rose-100 text-rose-800 border-rose-200' :
                              'bg-amber-100 text-amber-800 border-amber-200'
                            }>
                              {assign.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            {isAssignedPhysician && (
                              <div className="flex justify-end gap-2 items-center">
                                {assign.status === 'Pending' && (
                                  <>
                                    <Button
                                      size="sm"
                                      className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg px-3 h-8 shadow-sm transition-all"
                                      onClick={() => handleApproveAssignment(assign.id)}
                                    >
                                      Approve
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="destructive"
                                      className="rounded-lg px-3 h-8 shadow-sm transition-all"
                                      onClick={() => handleRejectAssignment(assign.id)}
                                    >
                                      Reject
                                    </Button>
                                  </>
                                )}

                                {assign.status === 'Approved' && (
                                  <Button
                                    size="sm"
                                    className="bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white rounded-lg px-3 h-8 shadow-sm transition-all flex items-center gap-1"
                                    onClick={() => handleReturnToCardiologistDirect(assign.id)}
                                  >
                                    <ArrowLeftRight className="w-3.5 h-3.5" />
                                    Return to Cardiologist
                                  </Button>
                                )}
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        {/* ── Cardiology: Echocardiography Findings ── */}
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
              Cardiology: Echocardiography Findings
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
              <div>
                <div className="text-xs text-slate-500 mb-1">Ejection Fraction (EF) %</div>
                <Input aria-label="Ejection Fraction (EF) %"
                  value={safeText(cf.echoEfValue)}
                  disabled={!isEditing}
                  onChange={(e) => setDraft({ ...draft, clinicalFindings: { ...cf, echoEfValue: e.target.value } } as any)}
                  placeholder={isEditing ? "e.g. 50" : "Not recorded"}
                />
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-1">IVS Thickness (mm)</div>
                <Input aria-label="IVS Thickness (mm)"
                  value={safeText(cf.echoIvsValue)}
                  disabled={!isEditing}
                  onChange={(e) => setDraft({ ...draft, clinicalFindings: { ...cf, echoIvsValue: e.target.value } } as any)}
                  placeholder={isEditing ? "e.g. 13" : "Not recorded"}
                />
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-1">PW Thickness (mm)</div>
                <Input aria-label="PW Thickness (mm)"
                  value={safeText(cf.echoPwValue)}
                  disabled={!isEditing}
                  onChange={(e) => setDraft({ ...draft, clinicalFindings: { ...cf, echoPwValue: e.target.value } } as any)}
                  placeholder={isEditing ? "e.g. 12" : "Not recorded"}
                />
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-1">Diastolic Dysf. (SDD)</div>
                <Input aria-label="Diastolic Dysf. (SDD)"
                  value={safeText(cf.echoSddValue)}
                  disabled={!isEditing}
                  onChange={(e) => setDraft({ ...draft, clinicalFindings: { ...cf, echoSddValue: e.target.value } } as any)}
                  placeholder={isEditing ? "e.g. Grade 2" : "Not recorded"}
                />
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-1">LA Diameter (mm)</div>
                <Input aria-label="LA Diameter (mm)"
                  value={safeText(cf.echoLaValue)}
                  disabled={!isEditing}
                  onChange={(e) => setDraft({ ...draft, clinicalFindings: { ...cf, echoLaValue: e.target.value } } as any)}
                  placeholder={isEditing ? "e.g. 40" : "Not recorded"}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ── Nuclear Medicine Findings ── */}
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
              Nuclear Medicine Findings
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <div className="text-xs text-slate-500 mb-1">Bone Scintigraphy Uptake (GRADE)</div>
                <Select
                  disabled={!isEditing}
                  value={cf.nmBoneScintigraphyGrade || undefined}
                  onValueChange={(val) => setDraft({ ...draft, clinicalFindings: { ...cf, nmBoneScintigraphyGrade: val } } as any)}
                >
                  <SelectTrigger aria-label="Bone Scintigraphy Uptake (GRADE)" className="w-full h-10 border-slate-200">
                    <SelectValue placeholder={isEditing ? "Select Grade" : "Not recorded"} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Grade 0">Grade 0</SelectItem>
                    <SelectItem value="Grade 1">Grade 1</SelectItem>
                    <SelectItem value="Grade 2">Grade 2</SelectItem>
                    <SelectItem value="Grade 3">Grade 3</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ── Genetics Findings ── */}
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
              Genetics Findings
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <div className="text-xs text-slate-500 mb-1">Genetic Anomaly</div>
                <Select
                  disabled={!isEditing}
                  value={cf.geneticsAnomaly || undefined}
                  onValueChange={(val) => setCF({ geneticsAnomaly: val, ...(val !== "ATTRv" ? { attrvBasis: "" } : {}) })}
                >
                  <SelectTrigger aria-label="Genetic Anomaly" className="w-full h-10 border-slate-200">
                    <SelectValue placeholder={isEditing ? "Select Result" : "Not recorded"} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ATTRv">ATTRv</SelectItem>
                    <SelectItem value="ATTRwt">ATTRwt</SelectItem>
                    <SelectItem value="None">None</SelectItem>
                    <SelectItem value="Pending">Pending</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {cf.geneticsAnomaly === "ATTRv" && (
                <div className="md:col-span-2">
                  <div className="text-xs text-slate-500 mb-1">ATTRv basis (SUT 4.2.70) — required for the first report</div>
                  <Select
                    disabled={!isEditing}
                    value={cf.attrvBasis || undefined}
                    onValueChange={(val) => setCF({ attrvBasis: val })}
                  >
                    <SelectTrigger aria-label="ATTRv basis (SUT 4.2.70) — required for the first report" className="w-full h-10 border-slate-200">
                      <SelectValue placeholder={isEditing ? "Select basis" : "Not recorded"} />
                    </SelectTrigger>
                    <SelectContent>
                      {ATTRV_BASIS_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* ── Hematology Findings ── */}
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
              Hematology Findings
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <div className="text-xs text-slate-500 mb-1">Serum Immunofixation Electrophoresis</div>
                <HemSelect aria-label="Serum Immunofixation Electrophoresis"
                  value={cf.hemSerumImmunofixation}
                  disabled={!isEditing}
                  onChange={(val) => setCF({ hemSerumImmunofixation: val })}
                />
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-1">Urine Immunofixation Electrophoresis (24 h)</div>
                <HemSelect aria-label="Urine Immunofixation Electrophoresis (24 h)"
                  value={cf.hemUrineImmunofixation}
                  disabled={!isEditing}
                  onChange={(val) => setCF({ hemUrineImmunofixation: val })}
                />
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-1">Plasma Capillary Protein Electrophoresis</div>
                <HemSelect aria-label="Plasma Capillary Protein Electrophoresis"
                  value={cf.hemPlasmaElectrophoresis}
                  disabled={!isEditing}
                  onChange={(val) => setCF({ hemPlasmaElectrophoresis: val })}
                />
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-1">Free Light Chain Analysis</div>
                <HemSelect aria-label="Free Light Chain Analysis"
                  value={cf.hemFreeLightChain}
                  disabled={!isEditing}
                  onChange={(val) => setCF({ hemFreeLightChain: val })}
                />
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-1">FLC kappa/lambda ratio (optional)</div>
                <Input aria-label="FLC kappa/lambda ratio (optional)"
                  value={safeText(cf.flcRatio)}
                  disabled={!isEditing}
                  placeholder={isEditing ? "e.g. 0.89" : "Not recorded"}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const ratio = parseCriteriaNum(raw);
                    const patch: Partial<ClinicalFindings> = { flcRatio: raw };
                    // The ratio decides the status (SUT 4.2.70 (1)(b)(1)); keep the dropdown in sync.
                    if (ratio !== null) patch.hemFreeLightChain = flcStatusFromRatio(ratio, parseCriteriaNum(cf.gfr30Value));
                    setCF(patch);
                  }}
                />
                {(() => {
                  const ratio = parseCriteriaNum(cf.flcRatio);
                  if (ratio === null) return null;
                  const gfrNow = parseCriteriaNum(cf.gfr30Value);
                  const st = flcStatusFromRatio(ratio, gfrNow);
                  return (
                    <div className={`text-xs mt-1 ${st === "Normal" ? "text-emerald-600" : "text-red-600"}`}>
                      SUT result: {st} (abnormal if &lt; 0.25 or {gfrNow !== null && gfrNow < 45 ? "≥ 2.0 (GFR < 45)" : "> 1.62"})
                    </div>
                  );
                })()}
              </div>
            </div>
            <div className="flex items-start gap-3 mt-4">
              <Checkbox aria-label="Hematology specialist excluded monoclonal gammopathy"
                className="mt-0.5"
                checked={cf.hematologistExcluded === "Yes"}
                disabled={!isEditing}
                onCheckedChange={(v) => setCF({ hematologistExcluded: v ? "Yes" : "" })}
              />
              <div>
                <div className="text-sm text-slate-700">Hematology specialist excluded monoclonal gammopathy</div>
                <div className="text-[11px] text-slate-500">
                  SUT 4.2.70 (1)(c): tick only if a result above is Abnormal and a hematology specialist excluded monoclonal gammopathy.
                  A test marked "Not Done" still blocks the report.
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ── Report Criteria (SGK SUT 4.2.70) ── */}
        <Card id="criteria" className="mt-6 scroll-mt-52">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
              Report Criteria (SUT 4.2.70)
            </CardTitle>
            <div className="text-xs text-slate-500 mt-1">
              The PDF report is issued only when every criterion for that report is met. First report: all criteria. Reports 2 and later:
              GFR, severe liver failure, 6-minute walk, NYHA. 5th report (15th month): the same criteria plus no HF hospitalization and no
              IV-diuretic ER visit in the last 6 months (month 9 to month 15).
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <div className="text-xs text-slate-500 mb-1">6-Minute Walk Distance (m) — must be &gt; 100</div>
                <Input aria-label="6-Minute Walk Distance (m) — must be > 100"
                  value={safeText(cf.walk6mDistance)}
                  disabled={!isEditing}
                  placeholder={isEditing ? "e.g. 180" : "Not recorded"}
                  onChange={(e) => setCF({ walk6mDistance: e.target.value })}
                />
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-1">NYHA Functional Class — must be I–III</div>
                <Select
                  disabled={!isEditing}
                  value={cf.nyhaClass || undefined}
                  onValueChange={(val) => setCF({ nyhaClass: val })}
                >
                  <SelectTrigger aria-label="NYHA Functional Class — must be I–III" className="w-full h-10 border-slate-200">
                    <SelectValue placeholder={isEditing ? "Select Class" : "Not recorded"} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="I">I</SelectItem>
                    <SelectItem value="II">II</SelectItem>
                    <SelectItem value="III">III</SelectItem>
                    <SelectItem value="IV">IV</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-1">Severe Liver Failure — must be No (reports 2+)</div>
                <YesNoSelect aria-label="Severe Liver Failure — must be No (reports 2+)"
                  value={cf.severeLiverFailure}
                  disabled={!isEditing}
                  onChange={(val) => setCF({ severeLiverFailure: val })}
                />
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-1">Heart Failure Treatment in the Last Year (ICD-10) — Yes (first report)</div>
                <YesNoSelect aria-label="Heart Failure Treatment in the Last Year (ICD-10) — Yes (first report)"
                  value={cf.hfTreatmentLastYear}
                  disabled={!isEditing}
                  onChange={(val) => setCF({ hfTreatmentLastYear: val })}
                />
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-1">Liver and/or Heart Transplant — must be No (first report)</div>
                <YesNoSelect aria-label="Liver and/or Heart Transplant — must be No (first report)"
                  value={cf.liverOrHeartTransplant}
                  disabled={!isEditing}
                  onChange={(val) => setCF({ liverOrHeartTransplant: val })}
                />
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-1">Modified BMI (mg/dl) = BMI × serum albumin, calculated by the physician — must be &gt; 600 (first report)</div>
                <Input aria-label="Modified BMI (mg/dl) = BMI × serum albumin, calculated by the physician — must be > 600 (first report)"
                  value={safeText(cf.modifiedBmi)}
                  disabled={!isEditing}
                  placeholder={isEditing ? "e.g. 1250" : "Not recorded"}
                  onChange={(e) => setCF({ modifiedBmi: e.target.value })}
                />
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-1">HF Hospitalization, last 6 months (month 9–15) — must be No (5th report)</div>
                <YesNoSelect aria-label="HF Hospitalization, last 6 months (month 9–15) — must be No (5th report)"
                  value={cf.hospitalizationLast6M}
                  disabled={!isEditing}
                  onChange={(val) => setCF({ hospitalizationLast6M: val })}
                />
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-1">IV Diuretic ER Visit, last 6 months (month 9–15) — must be No (5th report)</div>
                <YesNoSelect aria-label="IV Diuretic ER Visit, last 6 months (month 9–15) — must be No (5th report)"
                  value={cf.ivDiureticErLast6M}
                  disabled={!isEditing}
                  onChange={(val) => setCF({ ivDiureticErLast6M: val })}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <div id="history" className="scroll-mt-52">
        {/* ── Examinations & Specialist Notes (combined) ── */}
        {patient.documentId && (
          <CombinedExaminations
            patientDocumentId={patient.documentId}
            historyRows={historyRows}
          />
        )}

        {/* ── Report History: one row per issued report PDF (kept by the backend, see lib/reportHistory.ts) ── */}
        <ReportHistoryCard history={reportHistory} loaded={reportHistoryLoaded} error={reportHistoryError} lastReportDate={patient.lastReportDate} />

        {/* ── Diagnosis Summary ── */}
        <Card className="mt-6">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Diagnosis Report</CardTitle>
            <div className="flex gap-2">
              <Button variant="outline" onClick={copyDiagnosis} className="rounded-xl">
                <Copy className="w-4 h-4 mr-2" /> Copy Text
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-4">
              <pre className="bg-slate-50 border rounded-xl p-4 text-xs whitespace-pre-wrap">
                {generateDiagnosisSummary(draft ?? patient)}
              </pre>
            </div>
          </CardContent>
        </Card>

        </div>

        {/* Missing Required Fields Validation Dialog */}

        <Dialog open={showValidationDialog} onOpenChange={setShowValidationDialog}>
          <DialogContent className="max-w-md bg-white rounded-3xl p-6 shadow-xl border-0">
            <DialogHeader>
              <DialogTitle className="text-red-600 font-bold text-lg flex items-center gap-2">
                ⚠️ Patient Record Not Updated
              </DialogTitle>
              <DialogDescription className="text-slate-600 mt-2 text-sm leading-relaxed">
                Complete the following information to save the record.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 space-y-3">
              <span className="font-semibold text-slate-800 text-xs uppercase tracking-wider">Missing / Invalid Information:</span>
              <ul className="space-y-2 bg-red-50/80 text-red-900 p-4 rounded-xl border border-red-200 text-xs font-medium">
                {validationMissingFields.map((field, i) => {
                  const role = getResponsibleRoleForField(field);
                  return (
                    <li key={i} className="flex flex-col gap-0.5 border-b border-red-100 last:border-0 pb-1.5 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">• {field}</span>
                        <Badge variant="outline" className="text-[10px] bg-red-100/70 text-red-800 border-red-300 font-semibold shrink-0">
                          {role}
                        </Badge>
                      </div>
                      <span className="text-[11px] text-red-700 italic ml-3">
                        To be completed by: {role}.
                      </span>
                    </li>
                  );
                })}
              </ul>
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl">
                <span className="text-xs text-amber-900 font-medium block">
                  <strong>What to do:</strong> Complete the fields above and save again.
                </span>
              </div>
            </div>
            <div className="flex justify-end mt-6">
              <Button
                className="px-5 hover:bg-primary-hover"
                onClick={() => setShowValidationDialog(false)}
              >
                OK, edit
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Report number + SUT 4.2.70 criteria dialog (hard block: the report is not created while a criterion fails) */}
        <Dialog open={showReportDialog} onOpenChange={setShowReportDialog}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Create report</DialogTitle>
              <DialogDescription className="text-slate-600 mt-2 text-sm leading-relaxed">
                Select the report number. SUT 4.2.70 criteria are checked for that number; if any criterion is not met, the report cannot be created.
              </DialogDescription>
            </DialogHeader>

            <div className="mt-2">
              <div className="text-xs text-slate-500 mb-1">Report no.</div>
              <Select value={String(reportNo)} onValueChange={(v) => setReportNo(Number(v))}>
                <SelectTrigger aria-label="Report no." className="w-full h-10 border-slate-200">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                    <SelectItem key={n} value={String(n)}>{reportLabel(n)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="text-[11px] text-slate-500 mt-1">
                {lastRecordedNo
                  ? `Suggested: ${reportLabel(suggestedReportNo)} (last recorded report: ${reportLabel(lastRecordedNo)}${lastRecordedEntry ? `, ${isoToDdMmYyyy(lastRecordedEntry.reportDate)}` : ""}). Change if needed.`
                  : `Suggested: ${reportLabel(suggestedReportNo)} (${firstReportDate && draft.lastReportDate ? `last report dated ${isoToDdMmYyyy(String(draft.lastReportDate).split("T")[0])}; ` : ""}every 3 months from the first report date, i.e. Treatment Start Date). Change if needed.`}
                {reportNo === HOSPITALIZATION_CHECK_REPORT_NO &&
                  ` This report also checks HF hospitalisation and ER visits with IV diuretics in the last 6 months (months 9–15 of the schedule${hospWindow ? `: ${fmtDay(hospWindow.from)} – ${fmtDay(hospWindow.to)}` : ""}).`}
              </div>
              {alreadyRecorded && (
                <div className="text-[11px] text-amber-700 mt-1">
                  {reportLabel(reportNo)} is already recorded for this patient on {isoToDdMmYyyy(alreadyRecorded.reportDate)}. If this is a reprint, you can continue; a second row is added to the history.
                </div>
              )}
              {!firstReportDate && (
                <div className="text-[11px] text-amber-700 mt-1">
                  {reportNo === 1
                    ? "Treatment Start Date is empty: when the report is created, today's date is saved as the first report date (Treatment Start Date)."
                    : "Treatment Start Date (first report date) is empty. The suggested report number and the date range of report 5 are based on this date; enter it on the patient card after the report."}
                </div>
              )}
            </div>

            {canGenerateReport ? (
              <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
                All criteria are met. The report can be created.
              </div>
            ) : (
              <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200">
                <div className="text-red-700 font-semibold text-sm mb-1">Report cannot be issued</div>
                <ul className="list-disc ml-5 space-y-1 text-sm text-red-800">
                  {reportBlockers.map((it) => (
                    <li key={it.code}>{it.message}</li>
                  ))}
                </ul>
                <div className="text-[11px] text-red-700 mt-2">
                  To correct values, close this window and update the fields with Edit.
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 mt-5">
              <Button variant="outline" onClick={() => setShowReportDialog(false)}>
                Cancel
              </Button>
              <Button
                disabled={!canGenerateReport}
                className="hover:bg-primary-hover"
                onClick={confirmGeneratePDF}
              >
                Create report
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* NT-proBNP */}
        <Dialog open={showNtProBnpChart} onOpenChange={setShowNtProBnpChart}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>NT-proBNP Trend</DialogTitle>
            </DialogHeader>

            {ntProBnpChartData.length === 0 && (
              <div className="text-sm text-slate-600 mb-3">No NT-proBNP measurements recorded.</div>
            )}

            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={ntProBnpChartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <ReferenceLine y={600} strokeDasharray="4 4" />
                  <Line type="monotone" dataKey="value" name="NT-proBNP" strokeWidth={2} dot />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </DialogContent>
        </Dialog>

        {/* GFR */}
        <Dialog open={showGfrChart} onOpenChange={setShowGfrChart}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>GFR Trend</DialogTitle>
            </DialogHeader>

            {gfrChartData.length === 0 && <div className="text-sm text-slate-600 mb-3">No GFR measurements recorded.</div>}

            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={gfrChartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" padding={{ left: 40, right: 40 }} />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <ReferenceLine y={30} strokeDasharray="4 4" />
                  <Line type="monotone" dataKey="value" name="GFR (ml/min/1.73 m²)" strokeWidth={2} dot />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
}
