import React, { useEffect, useMemo, useState } from "react";
import { useUser } from "@/contexts/UserContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PatientStatusChip, DeadlineChip } from "@/components/StatusChip";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { FileSpreadsheet, Loader2, ArrowLeftRight, CheckCircle, Clock, LayoutGrid, List as ListIcon, Search, Plus, Info, ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
import Layout from "@/components/Layout";
import { generateExcelTableFile } from "@/utils/excelExport";
import { strapiGet, strapiPost } from "@/lib/strapiClient";
import { toast } from "sonner";
import { daysUntilReportDeadline, reportDeadlineText, REPORT_DUE_SOON_DAYS } from '@/lib/patientSchema';

// View-mode is remembered for the current browser session only (same
// sessionStorage pattern already used by Report Tracker's view switch and by
// Layout.tsx's report-reminder flag) — not a new persisted user setting.
const VIEW_MODE_SESSION_KEY = "patientListViewMode";

type StrapiPatient = {
  id: number;
  documentId?: string | null;

  firstName?: string | null;
  lastName?: string | null;

  gender?: string | null;
  dateOfBirth?: string | null;

  clinicalStatus?: string | null;

  kvkkConsentStatus?: string | null;
  kvkkConsentAt?: string | null;

  email?: string | null;

  // Strapi'de alan adı statu
  statu?: string | null;

  contactNumber?: string | null;

  createdAt?: string;
  updatedAt?: string;
  publishedAt?: string;

  lastVisit?: string | null;
  nextAppointment?: string | null;
  reportDeadline?: string | null;

  primary_cardiologist?: {
    id: number;
    documentId: string;
    fullName: string;
    specialty: string;
  } | null;

  assigned_specialists?: Array<{
    id: number;
    documentId: string;
    fullName: string;
    specialty: string;
  }> | null;
  assignmentStatus?: string | null;
  assignmentId?: number | null;
};

interface MyPatientsResponse {
  primaryPatients: StrapiPatient[];
  consultingPatients: StrapiPatient[];
}

const PatientList = () => {
  const { currentUser } = useUser();
  const [searchParams] = useSearchParams();
  const urlStatu = searchParams.get("statu");

  // The top-bar search hands its term over in router state (never in the URL, so names stay out of logs).
  const location = useLocation();
  const routedSearch = (location.state as { search?: string } | null)?.search;
  const [searchTerm, setSearchTerm] = useState(routedSearch ?? "");
  useEffect(() => {
    if (typeof routedSearch === "string") setSearchTerm(routedSearch);
  }, [routedSearch, location.key]);
  const [sortBy, setSortBy] = useState("Sort by: A-Z");
  const [statusFilter, setStatusFilter] = useState(urlStatu || "All Statuses");

  useEffect(() => {
    if (urlStatu) {
      setStatusFilter(urlStatu);
    }
  }, [urlStatu]);

  const [primaryPatients, setPrimaryPatients] = useState<StrapiPatient[]>([]);
  const [consultingPatients, setConsultingPatients] = useState<StrapiPatient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [returningPatient, setReturningPatient] = useState<string | null>(null);

  const isCardiologist = currentUser?.role === "Cardiology";
  const isSpecialist = !isCardiologist; // NuclearMedicine, Hematology, Genetics

  const safeText = (v?: string | null) => (v ?? "").toString().trim();

  const patientFullName = (p: StrapiPatient) => {
    const name = `${safeText(p.firstName)} ${safeText(p.lastName)}`.trim();
    return name || `Patient #${p.id}`;
  };

  // Shared by the Card and List views so both render the exact same warning
  // for the exact same patient — only computed once, not reimplemented per view.
  const getReportDeadlineInfo = (patient: StrapiPatient) => {
    const status = safeText(patient.statu) || "New";
    if (status !== 'Follow Up' || !patient.reportDeadline) return null;
    const diffDays = daysUntilReportDeadline(patient.reportDeadline);
    if (diffDays === null || diffDays > REPORT_DUE_SOON_DAYS) return null;
    const isOverdue = diffDays < 0;
    const deadlineText = String(patient.reportDeadline).slice(0, 10).split('-').reverse().join('.');
    const short = reportDeadlineText(diffDays).label;
    return {
      diffDays,
      isOverdue,
      short,
      text: `Report ${short.charAt(0).toLowerCase()}${short.slice(1)} (${deadlineText})`,
    };
  };

  const getStatusBadge = (status: string) => {
    const styles: Record<string, string> = {
      "New": "bg-green-500 text-white",
      "Diagnostic Process": "bg-orange-500 text-white",
      "Follow Up": "bg-blue-600 text-white",
      "Amyloidosis was ruled out": "bg-red-500 text-white",
      "Archived": "bg-slate-500 text-white",
    };
    return styles[status] || "bg-gray-500 text-white";
  };

  const calculateAge = (dateOfBirth?: string | null) => {
    if (!dateOfBirth) return "-";
    const today = new Date();
    const birthDate = new Date(dateOfBirth);
    if (Number.isNaN(birthDate.getTime())) return "-";

    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    return String(age);
  };

  const loadPatients = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await strapiGet<MyPatientsResponse>("/api/auth/doctor/my-patients");
      setPrimaryPatients(data.primaryPatients || []);
      setConsultingPatients(data.consultingPatients || []);
    } catch (e: any) {
      setError(e?.message || "Unknown error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPatients();
  }, []);

  const handleReturnToCardiologist = async (patient: StrapiPatient) => {
    if (!patient.documentId) return;
    const confirmReturn = window.confirm(
      `Are you sure you want to return "${patientFullName(patient)}" to the primary cardiologist?\n\nThis means your review is complete.`
    );
    if (!confirmReturn) return;

    setReturningPatient(patient.documentId);
    try {
      await strapiPost("/api/auth/doctor/return-to-cardiologist", {
        patientDocumentId: patient.documentId,
      });
      toast.success(`"${patientFullName(patient)}" returned to cardiologist`);
      loadPatients();
    } catch (e: any) {
      toast.error(e?.message || "Failed to return patient");
    } finally {
      setReturningPatient(null);
    }
  };

  const handleApprovePatientDirect = async (patient: StrapiPatient) => {
    try {
      const payload: any = {};
      if (patient.assignmentId) {
        payload.assignmentId = patient.assignmentId;
      } else if (patient.documentId) {
        payload.patientDocumentId = patient.documentId;
      } else {
        toast.error("Patient details not found");
        return;
      }

      await strapiPost("/api/auth/doctor/assignments/approve", payload);
      toast.success(`"${patientFullName(patient)}" approved successfully`);
      loadPatients();
    } catch (e: any) {
      toast.error(e?.message || "Failed to approve patient");
    }
  };

  const handleRejectPatientDirect = async (patient: StrapiPatient) => {
    const confirmReject = window.confirm(
      `Are you sure you want to reject "${patientFullName(patient)}"?\n\nThis will reassign them back to their primary cardiologist.`
    );
    if (!confirmReject) return;

    try {
      const payload: any = {};
      if (patient.assignmentId) {
        payload.assignmentId = patient.assignmentId;
      } else if (patient.documentId) {
        payload.patientDocumentId = patient.documentId;
      } else {
        toast.error("Patient details not found");
        return;
      }

      await strapiPost("/api/auth/doctor/assignments/reject", payload);
      toast.success(`"${patientFullName(patient)}" rejected successfully`);
      loadPatients();
    } catch (e: any) {
      toast.error(e?.message || "Failed to reject patient");
    }
  };

  const filterAndSort = (list: StrapiPatient[]) => {
    const term = searchTerm.trim().toLowerCase();
    let filtered = [...list];

    // Status filter
    if (statusFilter !== "All Statuses") {
      filtered = filtered.filter((p) => safeText(p.statu) === statusFilter);
    } else {
      filtered = filtered.filter((p) => safeText(p.statu) !== "Archived");
    }

    // Search filter
    if (term) {
      filtered = filtered.filter((p) => {
        const name = patientFullName(p).toLowerCase();
        const phone = safeText(p.contactNumber).toLowerCase();
        const email = safeText(p.email).toLowerCase();
        const idStr = String(p.id);
        const docIdStr = safeText(p.documentId);

        return (
          name.includes(term) ||
          phone.includes(term) ||
          email.includes(term) ||
          idStr.includes(term) ||
          docIdStr.includes(term)
        );
      });
    }

    // Sort
    if (sortBy === "Sort by: A-Z") {
      filtered.sort((a, b) => patientFullName(a).localeCompare(patientFullName(b)));
    } else if (sortBy === "Sort by: Z-A") {
      filtered.sort((a, b) => patientFullName(b).localeCompare(patientFullName(a)));
    } else {
      filtered.sort((a, b) => {
        const ad = new Date(a.createdAt ?? 0).getTime();
        const bd = new Date(b.createdAt ?? 0).getTime();
        return bd - ad;
      });
    }

    return filtered;
  };

  const filteredPrimary = useMemo(
    () => filterAndSort(primaryPatients),
    [primaryPatients, searchTerm, sortBy, statusFilter]
  );

  const filteredConsulting = useMemo(
    () => filterAndSort(consultingPatients),
    [consultingPatients, searchTerm, sortBy, statusFilter]
  );

  const totalCount = isCardiologist
    ? filteredPrimary.length + filteredConsulting.length
    : filteredConsulting.length;

  const [exporting, setExporting] = useState(false);

  const handleExcelExport = async () => {
    if (exporting) return;
    setExporting(true);
    toast.info("Generating complete patient Excel export...");
    try {
      const response = await strapiPost<any>("/api/auth/doctor/export-patients", {
        searchTerm,
        statusFilter,
      });

      // strapiPost already unwraps the response's `data`, so this is normally the row array itself.
      const exportRows: any[] = Array.isArray(response) ? response : Array.isArray(response?.data) ? response.data : [];
      if (!exportRows.length) {
        toast.warning("No patients match your search/filter parameters.");
        return;
      }

      await generateExcelTableFile(exportRows, "ATTR_Patient_List_Export");
      toast.success(`Successfully exported ${exportRows.length} patient record(s)!`);
    } catch (e: any) {
      console.error("Excel export error", e);
      toast.error(e?.message || "Failed to generate Excel export");
    } finally {
      setExporting(false);
    }
  };

  // Report deadline chip for any patient: the shared due-soon/overdue info first, then "up to date" for a Follow Up
  // patient whose deadline is further out, otherwise nothing.
  const renderDeadlineChip = (patient: StrapiPatient) => {
    const info = getReportDeadlineInfo(patient);
    if (info) return <DeadlineChip daysLeft={info.diffDays} />;
    const status = safeText(patient.statu) || "New";
    if (status === 'Follow Up') {
      const d = daysUntilReportDeadline(patient.reportDeadline);
      return <DeadlineChip daysLeft={d} />;
    }
    return <span className="text-muted-foreground">—</span>;
  };

  const renderConsultingActions = (patient: StrapiPatient, compact: boolean) => {
    const isReturning = returningPatient === patient.documentId;
    if (patient.assignmentStatus === 'Pending') {
      return (
        <>
          <Button onClick={() => handleApprovePatientDirect(patient)} size="sm" className={compact ? "h-8" : "flex-1"}>
            Approve
          </Button>
          <Button
            onClick={() => handleRejectPatientDirect(patient)}
            variant="outline"
            size="sm"
            className={`${compact ? "h-8" : "flex-1"} text-status-overdue hover:bg-status-overdue-bg hover:text-status-overdue`}
          >
            Reject
          </Button>
        </>
      );
    }
    return (
      <Button
        onClick={() => handleReturnToCardiologist(patient)}
        disabled={isReturning}
        variant="outline"
        size="sm"
        className={compact ? "h-8" : "w-full"}
        aria-label={compact ? `Return ${patientFullName(patient)} to cardiologist` : undefined}
        title={compact ? "Return to cardiologist" : undefined}
      >
        {isReturning ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowLeftRight className="w-4 h-4" />}
        {compact ? <span className="hidden 2xl:inline">Return</span> : "Return to Cardiologist"}
      </Button>
    );
  };

  const renderPatientCard = (patient: StrapiPatient, sectionType: 'primary' | 'consulting') => {
    const status = safeText(patient.statu) || "New";
    const detailParam = safeText(patient.documentId) || String(patient.id);

    return (
      <div
        key={`${sectionType}-${patient.documentId || patient.id}`}
        className="panel flex flex-col p-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link to={`/patients/${detailParam}`} className="block truncate text-[15px] font-semibold text-foreground hover:text-primary hover:underline">
              {patientFullName(patient)}
            </Link>
            <div className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              ID {patient.id} · Age {calculateAge(patient.dateOfBirth)}
            </div>
          </div>
          <PatientStatusChip status={status} />
        </div>

        <dl className="mt-3 grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">Report</dt>
          <dd className="text-right">{renderDeadlineChip(patient)}</dd>
          <dt className="text-muted-foreground">Last visit</dt>
          <dd className="text-right tabular-nums">{patient.lastVisit ? new Date(patient.lastVisit).toLocaleDateString('tr-TR') : '—'}</dd>
          <dt className="text-muted-foreground">Next appt.</dt>
          <dd className="text-right tabular-nums">{patient.nextAppointment ? new Date(patient.nextAppointment).toLocaleDateString('tr-TR') : '—'}</dd>
          <dt className="text-muted-foreground">Cardiologist</dt>
          <dd className={`truncate text-right ${patient.primary_cardiologist ? 'text-foreground' : 'font-medium text-status-overdue'}`}>
            {patient.primary_cardiologist ? patient.primary_cardiologist.fullName : 'Not assigned'}
          </dd>
        </dl>
        {patient.assigned_specialists && patient.assigned_specialists.length > 0 && (
          <p className="mt-1.5 text-xs text-muted-foreground">+ {patient.assigned_specialists.length} specialist(s)</p>
        )}

        <div className="mt-4 flex gap-2 border-t border-border pt-3">
          <Button asChild variant="outline" size="sm" className={sectionType === 'consulting' ? '' : 'w-full'}>
            <Link to={`/patients/${detailParam}`}>Open record</Link>
          </Button>
          {sectionType === 'consulting' && <div className="flex flex-1 gap-2">{renderConsultingActions(patient, false)}</div>}
        </div>
      </div>
    );
  };

  const [viewMode, setViewMode] = useState<'card' | 'list'>(() => {
    // Redesign preview: the dense table is the default; a remembered "card" choice still wins.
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

  // Same per-patient data and actions as renderPatientCard, laid out as a
  // table row instead of a card.
  const renderPatientRow = (patient: StrapiPatient, sectionType: 'primary' | 'consulting') => {
    const status = safeText(patient.statu) || "New";
    const detailParam = safeText(patient.documentId) || String(patient.id);

    return (
      <TableRow key={`${sectionType}-row-${patient.documentId || patient.id}`} className="hover:bg-muted/40">
        <TableCell className="whitespace-nowrap">
          <Link to={`/patients/${detailParam}`} className="font-medium text-foreground hover:text-primary hover:underline">
            {patientFullName(patient)}
          </Link>
        </TableCell>
        <TableCell className="whitespace-nowrap text-muted-foreground">{patient.id}</TableCell>
        <TableCell className="whitespace-nowrap text-right">{calculateAge(patient.dateOfBirth)}</TableCell>
        <TableCell className="whitespace-nowrap"><PatientStatusChip status={status} /></TableCell>
        <TableCell className="whitespace-nowrap">{renderDeadlineChip(patient)}</TableCell>
        <TableCell className="whitespace-nowrap">
          {patient.primary_cardiologist
            ? <span className="text-foreground">{patient.primary_cardiologist.fullName}</span>
            : <span className="font-medium text-status-overdue">Not assigned</span>}
        </TableCell>
        <TableCell className="whitespace-nowrap text-muted-foreground">
          {patient.lastVisit ? new Date(patient.lastVisit).toLocaleDateString('tr-TR') : '—'}
        </TableCell>
        <TableCell className="whitespace-nowrap text-muted-foreground">
          {patient.nextAppointment ? new Date(patient.nextAppointment).toLocaleDateString('tr-TR') : '—'}
        </TableCell>
        <TableCell className="whitespace-nowrap text-right">
          <div className="flex items-center justify-end gap-1.5">
            <Button asChild variant="ghost" size="sm" className="h-8 text-primary hover:text-primary">
              <Link to={`/patients/${detailParam}`}>Open</Link>
            </Button>
            {sectionType === 'consulting' && renderConsultingActions(patient, true)}
          </div>
        </TableCell>
      </TableRow>
    );
  };

  const SortHead = ({ children, className }: { children: React.ReactNode; className?: string }) => (
    <TableHead className={className}>{children}</TableHead>
  );

  const renderPatientTable = (patients: StrapiPatient[], sectionType: 'primary' | 'consulting', emptyLabel: string) => {
    if (patients.length === 0) {
      return <div className="panel px-4 py-6 text-center text-sm text-muted-foreground">{emptyLabel}</div>;
    }
    const nameSort = sortBy === "Sort by: A-Z" ? "ascending" : sortBy === "Sort by: Z-A" ? "descending" : "none";
    return (
      <>
        <div className="panel hidden overflow-hidden md:block">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead aria-sort={nameSort as React.AriaAttributes['aria-sort']}>
                  <button
                    type="button"
                    onClick={() => setSortBy(sortBy === "Sort by: A-Z" ? "Sort by: Z-A" : "Sort by: A-Z")}
                    className="inline-flex items-center gap-1 uppercase tracking-wide hover:text-foreground"
                  >
                    Patient
                    {nameSort === "ascending" ? <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      : nameSort === "descending" ? <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      : <ArrowUpDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />}
                  </button>
                </TableHead>
                <SortHead>ID</SortHead>
                <SortHead className="text-right">Age</SortHead>
                <SortHead>Status</SortHead>
                <SortHead>Report deadline</SortHead>
                <SortHead>Cardiologist</SortHead>
                <SortHead>Last visit</SortHead>
                <SortHead>Next appt.</SortHead>
                <SortHead className="text-right"><span className="sr-only">Actions</span></SortHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {patients.map((patient) => renderPatientRow(patient, sectionType))}
            </TableBody>
          </Table>
        </div>
        {/* Phones always get cards: the table needs ~1000px. */}
        <div className="grid grid-cols-1 gap-3 md:hidden">
          {patients.map((patient) => renderPatientCard(patient, sectionType))}
        </div>
      </>
    );
  };

  const renderSection = (patients: StrapiPatient[], sectionType: 'primary' | 'consulting', emptyLabel: string) => {
    if (viewMode === 'list') return renderPatientTable(patients, sectionType, emptyLabel);
    if (patients.length === 0) {
      return <div className="panel px-4 py-6 text-center text-sm text-muted-foreground">{emptyLabel}</div>;
    }
    return (
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {patients.map((patient) => renderPatientCard(patient, sectionType))}
      </div>
    );
  };

  const pendingConsulting = filteredConsulting.filter(p => p.assignmentStatus === 'Pending');
  const approvedConsulting = filteredConsulting.filter(p => p.assignmentStatus === 'Approved');
  const selectClass = "h-9 rounded-md border border-input bg-card px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const roleLabel = currentUser?.role === 'NuclearMedicine' ? 'Nuclear Medicine' : currentUser?.role;

  return (
    <Layout>
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Patients</h1>
            <p className="mt-1 text-sm text-muted-foreground tabular-nums">
              {loading ? 'Loading…' : isCardiologist
                ? `${totalCount} patient${totalCount !== 1 ? 's' : ''} (${filteredPrimary.length} primary, ${filteredConsulting.length} assigned)`
                : `${totalCount} referred patient${totalCount !== 1 ? 's' : ''}`}
            </p>
          </div>
          <div className="flex gap-2">
            <Button onClick={handleExcelExport} disabled={exporting || loading} variant="outline" className="h-9">
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
              {exporting ? 'Exporting…' : 'Excel export'}
            </Button>
            {isCardiologist && (
              <Button asChild className="h-9 hover:bg-primary-hover">
                <Link to="/patients/register"><Plus className="h-4 w-4" /> Add patient</Link>
              </Button>
            )}
          </div>
        </div>

        {/* Role info for specialists */}
        {isSpecialist && !loading && !error && (
          <div className="panel flex items-start gap-3 px-4 py-3">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{roleLabel} specialist view.</span>{' '}
              Patients referred to you for review. After entering your findings, use "Return to Cardiologist" to send the patient back.
            </p>
          </div>
        )}

        {/* Toolbar: search + filters + view in one row */}
        {!error && (
          <div className="flex flex-col gap-2 md:flex-row md:items-center">
            <div className="relative w-full md:max-w-xs">
              <label htmlFor="patient-search" className="sr-only">Search patients</label>
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                id="patient-search"
                type="search"
                placeholder="Name, ID, phone or e-mail"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-9 bg-card pl-8"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="patient-status-filter">Status</label>
              <select id="patient-status-filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={selectClass}>
                <option>All Statuses</option>
                <option>New</option>
                <option>Diagnostic Process</option>
                <option>Follow Up</option>
                <option>Amyloidosis was ruled out</option>
                <option>Archived</option>
              </select>
              <label className="sr-only" htmlFor="patient-sort">Sort</label>
              <select id="patient-sort" value={sortBy} onChange={(e) => setSortBy(e.target.value)} className={selectClass}>
                <option>Sort by: A-Z</option>
                <option>Sort by: Z-A</option>
                <option>Sort by: Date</option>
              </select>
            </div>
            <ToggleGroup
              type="single"
              value={viewMode}
              onValueChange={handleViewModeChange}
              className="hidden h-9 rounded-md border border-input bg-card p-0.5 md:ml-auto md:flex"
              aria-label="View"
            >
              <ToggleGroupItem value="list" aria-label="Table view" className="h-7 gap-1.5 rounded px-2.5 text-sm data-[state=on]:bg-primary-soft data-[state=on]:text-primary">
                <ListIcon className="h-4 w-4" /> Table
              </ToggleGroupItem>
              <ToggleGroupItem value="card" aria-label="Card view" className="h-7 gap-1.5 rounded px-2.5 text-sm data-[state=on]:bg-primary-soft data-[state=on]:text-primary">
                <LayoutGrid className="h-4 w-4" /> Cards
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        )}

        {/* Loading / Error */}
        {loading && (
          <div className="panel space-y-px p-2" aria-busy="true" aria-label="Loading your patients">
            {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
          </div>
        )}
        {!loading && error && (
          <div className="rounded-lg border border-status-overdue-border bg-status-overdue-bg px-4 py-3 text-sm text-status-overdue" role="alert">
            Patients could not be loaded: {error}
          </div>
        )}

        {/* Patient Sections */}
        {!loading && !error && (
          <>
            {/* My Patients Section - only for Cardiologists */}
            {isCardiologist && (
              <section aria-labelledby="my-patients-title" className="space-y-3">
                <div className="flex items-baseline gap-2">
                  <h2 id="my-patients-title" className="text-base font-semibold text-foreground">My patients</h2>
                  <span className="text-sm text-muted-foreground tabular-nums">{filteredPrimary.length} · primary cardiologist</span>
                </div>
                {renderSection(filteredPrimary, 'primary', 'No patients match the current search and filters.')}
              </section>
            )}

            {/* Assigned to Me Section */}
            <section aria-labelledby="assigned-title" className="space-y-3 pt-2">
              <div className="flex items-baseline gap-2">
                <h2 id="assigned-title" className="text-base font-semibold text-foreground">
                  {isSpecialist ? 'Referred to me' : 'Assigned to me'}
                </h2>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {filteredConsulting.length} · {isSpecialist ? `awaiting ${roleLabel} review` : 'as specialist'}
                </span>
              </div>

              {filteredConsulting.length === 0 ? (
                <div className="panel px-4 py-6 text-center text-sm text-muted-foreground">
                  {isSpecialist ? "No patients currently referred to you." : "No assigned patients found."}
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="space-y-2">
                    <h3 className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                      <Clock className="h-4 w-4 text-status-due" aria-hidden="true" />
                      Pending approval <span className="tabular-nums">({pendingConsulting.length})</span>
                    </h3>
                    {renderSection(pendingConsulting, 'consulting', 'No pending patient approvals.')}
                  </div>
                  <div className="space-y-2">
                    <h3 className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                      <CheckCircle className="h-4 w-4 text-status-ok" aria-hidden="true" />
                      Approved <span className="tabular-nums">({approvedConsulting.length})</span>
                    </h3>
                    {renderSection(approvedConsulting, 'consulting', 'No approved patients in your list.')}
                  </div>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </Layout>
  );
};

export default PatientList;
