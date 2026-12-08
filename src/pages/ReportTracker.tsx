import React, { useState, useEffect, useMemo } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusChip, type DeadlineKind } from '@/components/StatusChip';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import Layout from '@/components/Layout';
import { Search, FileText, Loader2, AlertTriangle, Plus, LayoutGrid, List as ListIcon, ArrowUp, ArrowDown, ArrowUpDown, Download } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { strapiGet } from '@/lib/strapiClient';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { createPatient } from '@/lib/patientApi';
import { useUser } from '@/contexts/UserContext';
import DateInputDdMmYyyy, { isoToDdMmYyyy } from '@/components/DateInputDdMmYyyy';
import { addMonths } from 'date-fns';

import PatientForm, { DoctorOption } from '@/components/PatientForm';
import { getDefaultPatientFormData, validatePatientFormData, PatientFormData, calculateReportPriority, PATIENT_TYPE_OPTIONS, reportDeadlineText, daysUntilReportDeadline } from '@/lib/patientSchema';
import { REPORT_RENEWAL_PERIOD_MONTHS, getTreatmentFollowUpInfo, formatMilestoneDateIso, TAFAMIDIS_CONTINUATION_REVIEW_MONTH, TAFAMIDIS_CONTINUATION_WARNING } from '@/lib/treatmentSchedule';
import { generateExcelTableFile } from '@/utils/excelExport';

type PatientData = {
  id: number;
  documentId: string;
  firstName: string;
  lastName: string;
  statu: string;
  lastReportDate: string | null;
  reportDeadline: string | null;
  createdAt?: string | null;
  primary_cardiologist: { fullName: string } | null;
  patientType: string | null;
  treatmentStartDate: string | null;
};

// Placeholder shown for any List View / Excel export column whose underlying
// value is missing — reuses this file's own existing empty-state convention
// (already used for a missing report deadline below) instead of introducing a
// second one.
const NOT_SET = 'Not Set';

const PATIENT_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  PATIENT_TYPE_OPTIONS.map((opt) => [opt.value, opt.label])
);

// View-mode is remembered for the current browser session only (same pattern
// already used by Layout.tsx's sessionStorage-based reminder flag) — not a new
// persisted user setting.
const VIEW_MODE_SESSION_KEY = 'reportTrackerViewMode';

type SortKey =
  | 'patient'
  | 'patientType'
  | 'treatmentStartDate'
  | 'currentTreatmentMonth'
  | 'nextTreatmentReminder'
  | 'treatmentStatus'
  | 'lastReportDate'
  | 'nextReportRenewal'
  | 'reportStatus';

const TREATMENT_STATUS_RANK: Record<string, number> = { Overdue: 0, Due: 1, Upcoming: 2 };
const REPORT_STATUS_RANK: Record<string, number> = { Overdue: 0, Pending: 1, 'In Progress': 1, Completed: 2 };

const ReportTracker = () => {
  const { currentUser, isLoading: userLoading } = useUser();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All Statuses');
  const [loading, setLoading] = useState(true);
  const [patients, setPatients] = useState<PatientData[]>([]);
  const navigate = useNavigate();

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [submittingAdd, setSubmittingAdd] = useState(false);
  const [cardiologists, setCardiologists] = useState<DoctorOption[]>([]);
  const [form, setForm] = useState<PatientFormData>(getDefaultPatientFormData({ statu: "Follow Up" }));

  useEffect(() => {
    (async () => {
      try {
        const docs = await strapiGet<any[]>("/api/auth/doctor/all-doctors?specialty=Cardiology");
        setCardiologists(Array.isArray(docs) ? docs : []);
      } catch (e) {
        console.warn("Failed to load cardiologists", e);
      }
    })();
  }, []);

  const handleLastReportDateChange = (val: string) => {
    setForm(prev => {
      const updated = { ...prev, lastReportDate: val };
      if (val) {
        const d = addMonths(new Date(val), REPORT_RENEWAL_PERIOD_MONTHS);
        updated.reportDeadline = d.toISOString().split('T')[0];
      }
      return updated;
    });
  };

  const handleAddPatientSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Strict validation using shared patient schema
    const validation = validatePatientFormData(form, { isReportTracker: true });
    if (!validation.isValid) {
      toast.error(validation.errorMessage);
      return;
    }

    try {
      setSubmittingAdd(true);

      await createPatient({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        gender: form.gender
          ? form.gender.charAt(0).toUpperCase() + form.gender.slice(1)
          : undefined,
        dateOfBirth: form.dateOfBirth || undefined,
        contactNumber: form.contactNumber.trim(),
        phone: form.contactNumber.trim(),
        email: form.email?.trim() || undefined,
        address: form.address?.trim() || undefined,
        clinicalStatus: form.clinicalStatus?.trim() || undefined,
        kvkkConsentStatus: form.kvkkConsentStatus || undefined,
        kvkkConsentAt: form.kvkkConsentAt || undefined,
        allowCaregiver: form.allowCaregiver,
        statu: "Follow Up",

        lastReportDate: form.lastReportDate || null,
        reportDeadline: form.reportDeadline || null,
        lastVisit: form.lastReportDate || new Date().toISOString().split('T')[0],
        nextAppointment: form.reportDeadline || null,

        patientType: form.patientType || null,
        treatmentStartDate: form.treatmentStartDate || null,
        treatmentDetails: form.treatmentDetails?.trim() || null,

        clinicalFindings: form.clinicalFindings,
        redFlagSymptoms: form.redFlagSymptoms,

        assignedCardiologistDocId: form.primaryCardiologistDocId || undefined,

        caregiver: form.allowCaregiver ? {
          fullName: form.caregiverName?.trim() || undefined,
          phone: form.caregiverPhone.trim(),
          email: form.caregiverEmail?.trim() || undefined,
          relationToPatient: "Caregiver",
        } : undefined,
      });

      toast.success("Patient added to Report Tracker.");
      setIsAddModalOpen(false);
      setForm(getDefaultPatientFormData({ statu: "Follow Up" }));

      // Reload patient list
      setLoading(true);
      const res = await strapiGet<any>('/api/auth/doctor/my-patients');
      const primary = res.primaryPatients || [];
      const consulting = res.consultingPatients || [];
      const map = new Map<number, PatientData>();
      [...primary, ...consulting].forEach((p: any) => {
        if (p.statu === 'Follow Up') {
          map.set(p.id, p);
        }
      });
      setPatients(Array.from(map.values()));
    } catch (err: any) {
      console.error(err);
      let errorMsg = err?.message || "";
      if (!errorMsg || errorMsg.includes("Failed to fetch") || errorMsg.includes("TypeError")) {
        errorMsg = "Could not connect to the server. Check your internet connection.";
      }
      toast.error(errorMsg);
    } finally {
      setLoading(false);
      setSubmittingAdd(false);
    }
  };

  useEffect(() => {
    if (!userLoading && currentUser && currentUser.role !== 'Cardiology') {
      toast.error("Only cardiologists can access the report tracker.");
      navigate('/patients');
    }
  }, [currentUser, userLoading, navigate]);

  useEffect(() => {
    if (currentUser?.role !== 'Cardiology') return;
    (async () => {
      try {
        setLoading(true);
        const res = await strapiGet<any>('/api/auth/doctor/my-patients');
        const primary = res.primaryPatients || [];
        const consulting = res.consultingPatients || [];
        
        // Remove duplicates and combine
        const map = new Map<number, PatientData>();
        [...primary, ...consulting].forEach((p: any) => {
          if (p.statu === 'Follow Up') {
            map.set(p.id, p);
          }
        });

        setPatients(Array.from(map.values()));
      } catch (err) {
        console.error(err);
        toast.error("Failed to fetch patients.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const reports = useMemo(() => {
    return patients.map(p => {
      const { priority, diffDays } = calculateReportPriority(p.reportDeadline);

      let status = "Completed";
      if (!p.reportDeadline || !p.lastReportDate) {
        status = "Pending";
      } else if (diffDays < 0) {
        status = "Overdue";
      } else if (diffDays <= 20) {
        status = "Pending";
      }

      // Treatment follow-up is a separate concept from the report renewal status
      // above — a patient can be "High Priority" on their report while their
      // treatment schedule is comfortably "Upcoming", or vice versa.
      const treatmentInfo = getTreatmentFollowUpInfo(p.treatmentStartDate, p.patientType, p.lastReportDate);

      return {
        id: p.documentId,
        patientName: `${p.firstName} ${p.lastName}`,
        reportType: 'Diagnosis Report',
        status,
        assignedTo: p.primary_cardiologist?.fullName || 'No cardiologist assigned',
        dueDate: p.reportDeadline ? isoToDdMmYyyy(p.reportDeadline) : 'Not Set',
        createdDate: p.lastReportDate ? isoToDdMmYyyy(p.lastReportDate) : (p.createdAt ? isoToDdMmYyyy(p.createdAt.split('T')[0]) : 'None'),
        priority,
        diffDays,
        hasDeadline: daysUntilReportDeadline(p.reportDeadline) !== null,
        currentTreatmentMonth: treatmentInfo?.currentTreatmentMonth ?? null,
        nextTreatmentReminderDate: treatmentInfo ? isoToDdMmYyyy(formatMilestoneDateIso(treatmentInfo.nextTreatmentReminderDate)) : null,
        // Overdue refers to this PAST milestone, never to nextTreatmentReminderDate
        // above — only used when treatmentReminderStatus === 'Overdue', so the card
        // can show which date is actually overdue instead of just a bare badge next
        // to a future date.
        previousTreatmentReminderDate: treatmentInfo?.previousTreatmentReminderDate
          ? isoToDdMmYyyy(formatMilestoneDateIso(treatmentInfo.previousTreatmentReminderDate))
          : null,
        treatmentReminderStatus: treatmentInfo?.treatmentReminderStatus ?? null,
        // Raw values below are only for List View / Excel export (Patient Type,
        // Treatment Start Date columns, and chronological/numeric sorting) — the
        // Card View above never reads them, so its output is unchanged.
        patientType: p.patientType,
        treatmentStartDateRaw: p.treatmentStartDate,
        nextTreatmentReminderRaw: treatmentInfo?.nextTreatmentReminderDate ?? null,
        reportDeadlineRaw: p.reportDeadline,
        lastReportDateRaw: p.lastReportDate || p.createdAt || null,
      };
    });
  }, [patients]);

  const filteredReports = useMemo(() => {
    return reports.filter(r => {
      if (statusFilter !== 'All Statuses') {
        if (statusFilter === 'High Priority (≤ 20 Days)') {
          if (r.priority !== 'High') return false;
        } else if (statusFilter === 'Mid Priority (21-30 Days)') {
          if (r.priority !== 'Mid') return false;
        } else if (statusFilter === 'Low Priority (> 30 Days)') {
          if (r.priority !== 'Low') return false;
        } else if (statusFilter === 'Renewal Impending (≤ 20 Days)') {
          if (r.diffDays > 20 || r.diffDays < 0) return false;
        } else if (r.status !== statusFilter) {
          return false;
        }
      }
      if (searchTerm && !r.patientName.toLowerCase().includes(searchTerm.toLowerCase())) return false;
      return true;
    });
  }, [reports, searchTerm, statusFilter]);

  // Display-ready column values shared by the List View table and the Excel
  // export, so the two can never show different text for the same patient.
  const formatReportRow = (r: (typeof filteredReports)[number]) => ({
    id: r.id,
    patient: r.patientName,
    patientType: r.patientType ? (PATIENT_TYPE_LABELS[r.patientType] || NOT_SET) : NOT_SET,
    treatmentStartDate: r.treatmentStartDateRaw ? isoToDdMmYyyy(r.treatmentStartDateRaw) : NOT_SET,
    currentTreatmentMonth: r.currentTreatmentMonth !== null ? `Month ${r.currentTreatmentMonth}` : NOT_SET,
    nextTreatmentReminder: r.nextTreatmentReminderDate || NOT_SET,
    treatmentStatus: r.treatmentReminderStatus || NOT_SET,
    lastReportDate: r.createdDate,
    nextReportRenewal: r.dueDate,
    reportStatus: r.status,
  });

  const [viewMode, setViewMode] = useState<'card' | 'list'>(() => {
    // Redesign preview: the urgency-sorted table is the default; a remembered "card" choice still wins.
    if (typeof window === 'undefined') return 'list';
    return sessionStorage.getItem(VIEW_MODE_SESSION_KEY) === 'card' ? 'card' : 'list';
  });

  const handleViewModeChange = (value: string) => {
    if (value !== 'card' && value !== 'list') return;
    setViewMode(value);
    try {
      sessionStorage.setItem(VIEW_MODE_SESSION_KEY, value);
    } catch {
      // sessionStorage can be unavailable (e.g. private browsing); the view
      // switch itself still works, it just won't be remembered.
    }
  };

  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const sortedReports = useMemo(() => {
    // Default order is urgency: most overdue first, then nearest deadline; patients with no deadline last.
    if (!sortKey) {
      const urgency = (r: (typeof filteredReports)[number]) => (r.hasDeadline ? r.diffDays : Number.POSITIVE_INFINITY);
      return [...filteredReports].sort((a, b) => urgency(a) - urgency(b) || a.patientName.localeCompare(b.patientName));
    }

    const compare = (a: (typeof filteredReports)[number], b: (typeof filteredReports)[number]): number => {
      switch (sortKey) {
        case 'patient':
          return a.patientName.localeCompare(b.patientName);
        case 'patientType': {
          const la = a.patientType ? (PATIENT_TYPE_LABELS[a.patientType] || '') : '';
          const lb = b.patientType ? (PATIENT_TYPE_LABELS[b.patientType] || '') : '';
          return la.localeCompare(lb);
        }
        case 'treatmentStartDate':
          return (a.treatmentStartDateRaw || '').localeCompare(b.treatmentStartDateRaw || '');
        case 'currentTreatmentMonth':
          return (a.currentTreatmentMonth ?? -1) - (b.currentTreatmentMonth ?? -1);
        case 'nextTreatmentReminder': {
          const ta = a.nextTreatmentReminderRaw ? a.nextTreatmentReminderRaw.getTime() : -Infinity;
          const tb = b.nextTreatmentReminderRaw ? b.nextTreatmentReminderRaw.getTime() : -Infinity;
          return ta - tb;
        }
        case 'treatmentStatus': {
          const ra = a.treatmentReminderStatus ? (TREATMENT_STATUS_RANK[a.treatmentReminderStatus] ?? 99) : 99;
          const rb = b.treatmentReminderStatus ? (TREATMENT_STATUS_RANK[b.treatmentReminderStatus] ?? 99) : 99;
          return ra - rb;
        }
        case 'lastReportDate':
          return (a.lastReportDateRaw || '').localeCompare(b.lastReportDateRaw || '');
        case 'nextReportRenewal':
          return (a.reportDeadlineRaw || '').localeCompare(b.reportDeadlineRaw || '');
        case 'reportStatus':
          return (REPORT_STATUS_RANK[a.status] ?? 99) - (REPORT_STATUS_RANK[b.status] ?? 99);
        default:
          return 0;
      }
    };

    const sorted = [...filteredReports].sort(compare);
    return sortDir === 'asc' ? sorted : sorted.reverse();
  }, [filteredReports, sortKey, sortDir]);

  const [exporting, setExporting] = useState(false);

  const handleExportToExcel = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      if (!filteredReports.length) {
        toast.error('No patients to export for the current filters.');
        return;
      }
      const exportRows = filteredReports.map(r => {
        const row = formatReportRow(r);
        return {
          'Patient': row.patient,
          'Patient Type': row.patientType,
          'Treatment Start Date': row.treatmentStartDate,
          'Current Treatment Month': row.currentTreatmentMonth,
          'Next Treatment Reminder': row.nextTreatmentReminder,
          'Treatment Status': row.treatmentStatus,
          'Last Report Date': row.lastReportDate,
          'Next Report Renewal': row.nextReportRenewal,
          'Report Status': row.reportStatus,
        };
      });
      await generateExcelTableFile(exportRows, 'ATTR_Navigator_Report_Tracker');
      toast.success(`Exported ${exportRows.length} patient record(s).`);
    } catch (e: any) {
      console.error('Report Tracker export error', e);
      toast.error(e?.message || 'Failed to generate Excel export');
    } finally {
      setExporting(false);
    }
  };

  const SortableHead = ({ sortKeyName, children, className }: { sortKeyName: SortKey; children: React.ReactNode; className?: string }) => (
    <TableHead
      className={`whitespace-nowrap ${className || ''}`}
      aria-sort={sortKey === sortKeyName ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button
        type="button"
        onClick={() => handleSort(sortKeyName)}
        className="inline-flex items-center gap-1 uppercase tracking-wide hover:text-foreground"
      >
        {children}
        {sortKey === sortKeyName ? (
          sortDir === 'asc' ? <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" /> : <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
        ) : (
          <ArrowUpDown className="w-3.5 h-3.5 opacity-50" aria-hidden="true" />
        )}
      </button>
    </TableHead>
  );

  // Report status → urgency colour. "Pending" without a deadline is the slate "no deadline" state.
  const reportStatusKind = (r: { status: string; hasDeadline: boolean }): DeadlineKind =>
    r.status === 'Overdue' ? 'overdue' : r.status === 'Completed' ? 'ok' : r.hasDeadline ? 'due-soon' : 'none';

  const treatmentStatusKind = (s: string | null): DeadlineKind =>
    s === 'Overdue' ? 'overdue' : s === 'Due' ? 'due-soon' : s ? 'ok' : 'none';

  const stats = useMemo(() => ({
    total: reports.length,
    high: reports.filter(r => r.priority === 'High').length,
    mid: reports.filter(r => r.priority === 'Mid').length,
    low: reports.filter(r => r.priority === 'Low').length,
    completed: reports.filter(r => r.status === 'Completed').length,
    pending: reports.filter(r => r.status === 'Pending').length,
    overdue: reports.filter(r => r.status === 'Overdue').length,
  }), [reports]);

  if (userLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (currentUser && currentUser.role !== 'Cardiology') {
    return null;
  }

  const selectClass = "h-9 rounded-md border border-input bg-card px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  const renderCard = (report: (typeof sortedReports)[number]) => (
    <div key={report.id} className="panel flex flex-col p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => navigate(`/patients/${report.id}`)}
            className="block truncate text-left text-[15px] font-semibold text-foreground hover:text-primary hover:underline"
          >
            {report.patientName}
          </button>
          <div className="mt-0.5 text-xs text-muted-foreground">{report.reportType} · {report.priority} priority</div>
        </div>
        <StatusChip kind={reportStatusKind(report)}>
          {report.hasDeadline ? (report.status === 'Completed' ? 'Up to date' : reportDeadlineText(report.diffDays).label) : 'No deadline set'}
        </StatusChip>
      </div>

      <dl className="mt-3 grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-muted-foreground">Assigned to</dt>
        <dd className="truncate text-right text-foreground">{report.assignedTo}</dd>
        <dt className="text-muted-foreground">Last report</dt>
        <dd className="text-right tabular-nums">{report.createdDate}</dd>
        <dt className="text-muted-foreground">Next due</dt>
        <dd className={`text-right tabular-nums ${report.diffDays < 0 && report.hasDeadline ? 'font-semibold text-status-overdue' : ''}`}>{report.dueDate}</dd>
        {report.currentTreatmentMonth !== null && (
          <>
            <dt className="text-muted-foreground">Treatment month</dt>
            <dd className="flex items-center justify-end gap-2 tabular-nums">
              Month {report.currentTreatmentMonth}
              <StatusChip kind={treatmentStatusKind(report.treatmentReminderStatus)} icon={false}>{report.treatmentReminderStatus}</StatusChip>
            </dd>
            <dt className="text-muted-foreground">{report.treatmentReminderStatus === 'Overdue' ? 'Next (once addressed)' : 'Next reminder'}</dt>
            <dd className="text-right tabular-nums">{report.nextTreatmentReminderDate}</dd>
          </>
        )}
      </dl>

      {/* Overdue refers to the PAST milestone, never to the next reminder date above. */}
      {report.currentTreatmentMonth !== null && report.treatmentReminderStatus === 'Overdue' && report.previousTreatmentReminderDate && (
        <p className="mt-2 rounded-md border border-status-overdue-border bg-status-overdue-bg px-2.5 py-1.5 text-xs text-status-overdue">
          Treatment reminder overdue since <span className="font-semibold tabular-nums">{report.previousTreatmentReminderDate}</span>
        </p>
      )}
      {/* Month 15 Tafamidis continuation flag; full criteria text lives on Patient Details. */}
      {report.currentTreatmentMonth === TAFAMIDIS_CONTINUATION_REVIEW_MONTH && (
        <p className="mt-2 flex items-center gap-1.5 rounded-md border border-status-overdue-border bg-status-overdue-bg px-2.5 py-1.5 text-xs font-medium text-status-overdue">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {TAFAMIDIS_CONTINUATION_WARNING.title} — değerlendirme gerekli
        </p>
      )}

      <div className="mt-4 border-t border-border pt-3">
        <Button onClick={() => navigate(`/patients/${report.id}`)} variant="outline" size="sm" className="w-full">
          Update report in patient record
        </Button>
      </div>
    </div>
  );

  return (
    <Layout>
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Report Tracker</h1>
            <p className="mt-1 text-sm text-muted-foreground">Medication reports renew every 3 months. Most urgent first.</p>
          </div>
          <Button onClick={() => setIsAddModalOpen(true)} className="h-9 hover:bg-primary-hover">
            <Plus className="h-4 w-4" /> Add patient for tracking
          </Button>
        </div>

        {/* Summary strip */}
        <div className="panel grid grid-cols-2 gap-px overflow-hidden bg-border lg:grid-cols-4">
          {[
            { label: 'Total follow-up', value: stats.total, cls: 'text-foreground' },
            { label: 'Up to date', value: stats.completed, cls: 'text-foreground' },
            { label: 'Renewal soon', value: stats.pending, cls: stats.pending ? 'text-status-due' : 'text-foreground' },
            { label: 'Overdue', value: stats.overdue, cls: stats.overdue ? 'text-status-overdue' : 'text-foreground' },
          ].map((k) => (
            <div key={k.label} className="flex flex-col gap-1 bg-card px-4 py-3">
              <span className="text-[13px] text-muted-foreground">{k.label}</span>
              {loading ? <Skeleton className="h-7 w-10" /> : <span className={`text-2xl font-semibold leading-tight tabular-nums ${k.cls}`}>{k.value}</span>}
            </div>
          ))}
        </div>

        {/* Toolbar */}
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <div className="relative w-full md:max-w-xs">
            <label htmlFor="report-search" className="sr-only">Search patients</label>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              id="report-search"
              type="search"
              placeholder="Search patients"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-9 bg-card pl-8"
            />
          </div>
          <label htmlFor="report-status-filter" className="sr-only">Status and priority</label>
          <select id="report-status-filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={selectClass}>
            <option value="All Statuses">All statuses &amp; priorities</option>
            <option value="High Priority (≤ 20 Days)">High Priority (≤ 20 Days)</option>
            <option value="Mid Priority (21-30 Days)">Mid Priority (21-30 Days)</option>
            <option value="Low Priority (> 30 Days)">Low Priority (&gt; 30 Days)</option>
            <option value="Completed">Completed</option>
            <option value="Pending">Pending</option>
            <option value="Overdue">Overdue</option>
          </select>
          <div className="flex items-center gap-2 md:ml-auto">
            <ToggleGroup
              type="single"
              value={viewMode}
              onValueChange={handleViewModeChange}
              className="hidden h-9 rounded-md border border-input bg-card p-0.5 md:flex"
              aria-label="View"
            >
              <ToggleGroupItem value="list" aria-label="Table view" className="h-7 gap-1.5 rounded px-2.5 text-sm data-[state=on]:bg-primary-soft data-[state=on]:text-primary">
                <ListIcon className="h-4 w-4" /> Table
              </ToggleGroupItem>
              <ToggleGroupItem value="card" aria-label="Card view" className="h-7 gap-1.5 rounded px-2.5 text-sm data-[state=on]:bg-primary-soft data-[state=on]:text-primary">
                <LayoutGrid className="h-4 w-4" /> Cards
              </ToggleGroupItem>
            </ToggleGroup>
            <Button onClick={handleExportToExcel} disabled={exporting || loading} variant="outline" className="h-9">
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Export to Excel
            </Button>
          </div>
        </div>

        {/* Reports */}
        {loading ? (
          <div className="panel space-y-px p-2" aria-busy="true" aria-label="Loading reports">
            {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
          </div>
        ) : filteredReports.length === 0 ? (
          <div className="panel flex flex-col items-center gap-2 px-6 py-12 text-center">
            <FileText className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            <h3 className="text-sm font-medium text-foreground">No reports found</h3>
            <p className="max-w-sm text-sm text-muted-foreground">No follow-up patients match the current search and filter. Patients move here after their first report.</p>
          </div>
        ) : (
          <>
            {viewMode === 'list' && (
              <div className="panel hidden overflow-hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <SortableHead sortKeyName="patient">Patient</SortableHead>
                      <SortableHead sortKeyName="reportStatus">Report status</SortableHead>
                      <SortableHead sortKeyName="nextReportRenewal">Next renewal</SortableHead>
                      <SortableHead sortKeyName="lastReportDate">Last report</SortableHead>
                      <SortableHead sortKeyName="patientType">Patient type</SortableHead>
                      <SortableHead sortKeyName="treatmentStartDate">Treatment start</SortableHead>
                      <SortableHead sortKeyName="currentTreatmentMonth">Month</SortableHead>
                      <SortableHead sortKeyName="nextTreatmentReminder">Next reminder</SortableHead>
                      <SortableHead sortKeyName="treatmentStatus">Treatment</SortableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedReports.map((report) => {
                      const row = formatReportRow(report);
                      return (
                        <TableRow
                          key={row.id}
                          className="cursor-pointer hover:bg-muted/40"
                          onClick={() => navigate(`/patients/${row.id}`)}
                        >
                          <TableCell className="whitespace-nowrap">
                            <Link
                              to={`/patients/${row.id}`}
                              onClick={(e) => e.stopPropagation()}
                              className="font-medium text-foreground hover:text-primary hover:underline"
                            >
                              {row.patient}
                            </Link>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <StatusChip kind={reportStatusKind(report)}>
                              {report.hasDeadline && report.status !== 'Completed' ? reportDeadlineText(report.diffDays).label : row.reportStatus === 'Completed' ? 'Up to date' : 'No deadline set'}
                            </StatusChip>
                          </TableCell>
                          <TableCell className={`whitespace-nowrap ${report.hasDeadline && report.diffDays < 0 ? 'font-medium text-status-overdue' : ''}`}>{row.nextReportRenewal}</TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">{row.lastReportDate}</TableCell>
                          <TableCell className="whitespace-nowrap">{row.patientType === NOT_SET ? <span className="text-muted-foreground">{NOT_SET}</span> : row.patientType}</TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">{row.treatmentStartDate}</TableCell>
                          <TableCell className="whitespace-nowrap">{row.currentTreatmentMonth === NOT_SET ? <span className="text-muted-foreground">—</span> : row.currentTreatmentMonth}</TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">{row.nextTreatmentReminder}</TableCell>
                          <TableCell className="whitespace-nowrap">
                            {row.treatmentStatus === NOT_SET ? (
                              <span className="text-muted-foreground">{NOT_SET}</span>
                            ) : (
                              <StatusChip kind={treatmentStatusKind(row.treatmentStatus)} icon={false}>{row.treatmentStatus}</StatusChip>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
            {/* Cards: the chosen view on desktop, always on phones */}
            <div className={`grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3 ${viewMode === 'list' ? 'md:hidden' : ''}`}>
              {sortedReports.map(renderCard)}
            </div>
          </>
        )}
        {/* Add Patient for Report Tracking Dialog */}
        <Dialog open={isAddModalOpen} onOpenChange={(open) => !open && setIsAddModalOpen(false)}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-lg font-semibold text-foreground">
                Add Patient for Report Tracking
              </DialogTitle>
            </DialogHeader>

            <form onSubmit={handleAddPatientSubmit} className="space-y-6">
              <PatientForm
                formData={form}
                setFormData={setForm}
                cardiologists={cardiologists}
                showReportDates={true}
                onLastReportDateChange={handleLastReportDateChange}
                disabled={submittingAdd}
              />

              {/* Form Actions */}
              <div className="flex justify-end gap-2 border-t pt-4">
                <Button type="button" variant="outline" onClick={() => setIsAddModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submittingAdd} className="hover:bg-primary-hover">
                  {submittingAdd && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save Patient
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
};

export default ReportTracker;
