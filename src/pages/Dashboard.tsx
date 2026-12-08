import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import Layout from '@/components/Layout';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Skeleton } from '@/components/ui/skeleton';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer } from 'recharts';
import { ArrowRight, Plus, UserCheck, CheckCircle2 } from 'lucide-react';
import { strapiGet } from '@/lib/strapiClient';
import { useUser } from '@/contexts/UserContext';
import { formatDistanceToNow } from 'date-fns';
import { reportDeadlineText } from '@/lib/patientSchema';
import { StatusChip, DeadlineChip } from '@/components/StatusChip';

// The report date is stored as a calendar day (YYYY-MM-DD). Read as a time it is UTC midnight, so a report made a
// minute ago showed as "about 11 hours ago". Calendar days are compared in local time; real timestamps keep the
// relative wording.
function reportAge(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    const day = new Date(y, m - 1, d);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = Math.round((today.getTime() - day.getTime()) / 86400000);
    if (days < 0) return day.toLocaleDateString('tr-TR'); // a future date: show it, do not call it "Today"
    if (days === 0) return 'Today';
    if (days === 1) return 'Yesterday';
    if (days < 30) return `${days} days ago`;
    return formatDistanceToNow(day, { addSuffix: true });
  }
  return formatDistanceToNow(new Date(value), { addSuffix: true });
}

// Chart configuration — the brand teal is the only chart colour.
const chartConfig = {
  count: {
    label: "Count",
    color: "hsl(var(--primary))",
  },
};

interface DashboardStats {
  totalPatients: number;
  newPatients: number;
  diagnosticProcessCount: number;
  followUpCount: number;
  completedCount: number;
  ruledOutCount: number;
  overdueReports: number;
  statusCounts?: {
    new: number;
    diagnosticProcess: number;
    followUp: number;
    completed: number;
    ruledOut: number;
  };
}

interface ChartDataPoint {
  month: string;
  count: number;
}

interface TrendsData {
  patientRegistrations: ChartDataPoint[];
  reportCreations: ChartDataPoint[];
}

const emptyTrends: TrendsData = {
  patientRegistrations: [],
  reportCreations: [],
};

type QueueItem = {
  key: string;
  name: string;
  href: string;
  reason: string;
  chip: React.ReactNode;
  action: string;
  rank: number; // lower = more urgent
};

const Dashboard = () => {
  const { currentUser } = useUser();
  const isCardiologist = currentUser?.role === 'Cardiology';
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [trends, setTrends] = useState<TrendsData>(emptyTrends);
  const [loading, setLoading] = useState(true);
  const [trendsLoading, setTrendsLoading] = useState(true);

  // New dynamic sections state
  const EXPIRING_DAYS = 7; // configurable threshold
  const [expiringPatients, setExpiringPatients] = useState<any[]>([]);
  const [diagnosisPatients, setDiagnosisPatients] = useState<any[]>([]);
  const [recentReports, setRecentReports] = useState<any[]>([]);
  const [sectionsLoading, setSectionsLoading] = useState(true);


  useEffect(() => {
    const fetchStats = async () => {
      try {
        const data = await strapiGet<DashboardStats>("/api/doctors/dashboard-stats");
        setStats(data);
      } catch (err) {
        console.error("Failed to fetch dashboard stats:", err);
        setStats({ totalPatients: 0, newPatients: 0, diagnosticProcessCount: 0, followUpCount: 0, completedCount: 0, ruledOutCount: 0, overdueReports: 0 });
      } finally {
        setLoading(false);
      }
    };

    const fetchTrends = async () => {
      try {
        const data = await strapiGet<TrendsData>("/api/doctors/dashboard-trends");
        setTrends(data);
      } catch (err) {
        console.error("Failed to fetch dashboard trends:", err);
        setTrends(emptyTrends);
      } finally {
        setTrendsLoading(false);
      }
    };

    const fetchSections = async () => {
      try {
        const [exp, diag, recent] = await Promise.all([
          strapiGet<any[]>("/api/doctors/expiring-medication"),
          strapiGet<any[]>("/api/doctors/diagnosis-patients"),
          strapiGet<any[]>("/api/doctors/recent-reports"),
        ]);
        setExpiringPatients(Array.isArray(exp) ? exp : []);
        setDiagnosisPatients(Array.isArray(diag) ? diag : []);
        setRecentReports(Array.isArray(recent) ? recent : []);
      } catch (e) {
        console.error("Failed to fetch dashboard sections:", e);
      } finally {
        setSectionsLoading(false);
      }
    };

    fetchStats();
    fetchTrends();
    fetchSections();
  }, []);

  // One work queue, most urgent first: overdue reports, reports due within 20 days, then patients waiting for data entry.
  const queue = useMemo<QueueItem[]>(() => {
    const items: QueueItem[] = [];
    for (const p of expiringPatients) {
      const daysLeft = p.medicationReport?.daysLeft;
      const { kind } = reportDeadlineText(daysLeft);
      items.push({
        key: `exp-${p.id}`,
        name: p.name,
        href: p.documentId ? `/patients/${p.documentId}` : '/report-tracker',
        reason: kind === 'overdue' ? 'Medication report overdue' : 'Medication report renewal',
        chip: <DeadlineChip daysLeft={daysLeft} />,
        action: 'Renew report',
        rank: typeof daysLeft === 'number' ? daysLeft : 999, // no deadline: after dated items, before new patients
      });
    }
    for (const p of diagnosisPatients) {
      items.push({
        key: `diag-${p.id}`,
        name: p.name,
        href: p.documentId ? `/patients/${p.documentId}` : '/patients?statu=New',
        reason: 'Data entry assignment needed',
        chip: <StatusChip kind="none" icon={false}>New</StatusChip>,
        action: 'Open record',
        rank: 1000,
      });
    }
    return items.sort((a, b) => a.rank - b.rank);
  }, [expiringPatients, diagnosisPatients]);

  const kpis = [
    { label: 'Total assigned', value: stats?.totalPatients, to: '/patients' },
    { label: 'Diagnostic process', value: stats?.diagnosticProcessCount, to: '/patients?statu=Diagnostic Process' },
    { label: 'Follow-up', value: stats?.followUpCount, to: '/patients?statu=Follow Up' },
    ...(isCardiologist ? [{ label: 'Reports overdue', value: stats?.overdueReports, to: '/report-tracker', alert: true }] : []),
  ] as { label: string; value?: number; to: string; alert?: boolean }[];

  const firstName = (currentUser?.name || '').trim();

  return (
    <Layout>
      <div className="space-y-6">
        {/* Page header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Dashboard</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {firstName ? `Welcome back, ${firstName}. ` : ''}Work that needs you today is listed first.
            </p>
          </div>
          <div className="flex gap-2">
            {isCardiologist ? (
              <Link
                to="/patients/register"
                className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
              >
                <Plus className="h-4 w-4" aria-hidden="true" /> Register patient
              </Link>
            ) : (
              <Link
                to="/patients"
                className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
              >
                Referred patients
              </Link>
            )}
            <Link
              to="/patients/pool"
              className="inline-flex h-9 items-center gap-2 rounded-md border border-input bg-card px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-accent"
            >
              <UserCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> Patient pool
            </Link>
          </div>
        </div>

        {/* KPI strip: one panel, plain figures */}
        <div className={`panel grid grid-cols-2 gap-px overflow-hidden bg-border ${kpis.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3 [&>*:last-child]:max-lg:col-span-2'}`}>
          {kpis.map((k) => (
            <Link
              key={k.label}
              to={k.to}
              className="group flex flex-col gap-1 bg-card px-4 py-3 transition-colors hover:bg-muted focus-visible:z-10"
            >
              <span className="text-[13px] text-muted-foreground group-hover:text-foreground">{k.label}</span>
              {loading ? (
                <Skeleton className="h-7 w-12" />
              ) : (
                <span className={`text-2xl font-semibold leading-tight tabular-nums ${k.alert && (k.value ?? 0) > 0 ? 'text-status-overdue' : 'text-foreground'}`}>
                  {k.value ?? 0}
                </span>
              )}
            </Link>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          {/* Needs attention — the work queue */}
          <section aria-labelledby="queue-title" className="panel xl:col-span-2">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div className="flex items-baseline gap-2">
                <h2 id="queue-title" className="text-base font-semibold text-foreground">Needs attention</h2>
                {!sectionsLoading && <span className="text-sm text-muted-foreground tabular-nums">{queue.length}</span>}
              </div>
              {isCardiologist && (
                <Link to="/report-tracker" className="text-sm font-medium text-primary hover:underline">
                  Report Tracker
                </Link>
              )}
            </div>

            {sectionsLoading ? (
              <div className="space-y-px p-2">
                {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-11 w-full" />)}
              </div>
            ) : queue.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
                <CheckCircle2 className="h-6 w-6 text-status-ok" aria-hidden="true" />
                <p className="text-sm font-medium text-foreground">Nothing needs attention</p>
                <p className="max-w-sm text-sm text-muted-foreground">
                  Medication reports due within 20 days and new patients waiting for data entry will appear here.
                </p>
              </div>
            ) : (
              <>
                {/* Desktop table */}
                <table className="hidden w-full text-sm md:table">
                  <thead>
                    <tr className="border-b border-border bg-muted/60 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      <th scope="col" className="px-4 py-2 font-semibold">Patient</th>
                      <th scope="col" className="px-4 py-2 font-semibold">Reason</th>
                      <th scope="col" className="px-4 py-2 font-semibold">Status</th>
                      <th scope="col" className="px-4 py-2 text-right font-semibold"><span className="sr-only">Action</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {queue.map((q) => (
                      <tr key={q.key} className="border-b border-border last:border-0 hover:bg-muted/40">
                        <td className="px-4 py-2.5 font-medium text-foreground">{q.name}</td>
                        <td className="px-4 py-2.5 text-muted-foreground">{q.reason}</td>
                        <td className="px-4 py-2.5">{q.chip}</td>
                        <td className="px-4 py-2.5 text-right">
                          <Link to={q.href} className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-primary hover:underline">
                            {q.action} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {/* Phone list */}
                <ul className="divide-y divide-border md:hidden">
                  {queue.map((q) => (
                    <li key={q.key}>
                      <Link to={q.href} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/40">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-foreground">{q.name}</div>
                          <div className="truncate text-xs text-muted-foreground">{q.reason}</div>
                        </div>
                        {q.chip}
                        <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          {/* Recently created reports */}
          <section aria-labelledby="recent-title" className="panel self-start">
            <div className="border-b border-border px-4 py-3">
              <h2 id="recent-title" className="text-base font-semibold text-foreground">Recently created reports</h2>
            </div>
            {sectionsLoading ? (
              <div className="space-y-px p-2">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
              </div>
            ) : recentReports.length ? (
              <ul className="divide-y divide-border">
                {recentReports.map(p => (
                  <li key={p.id}>
                    <Link
                      to={p.patientDocumentId || p.documentId ? `/patients/${p.patientDocumentId || p.documentId}` : '/patients'}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-muted/40"
                    >
                      <span className="truncate font-medium text-foreground">{p.patient?.name || p.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{p.createdAt ? reportAge(p.createdAt) : 'Recently'}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">No reports created recently. Reports generated from a patient record are listed here.</p>
            )}
          </section>
        </div>

        {/* Secondary: monthly activity */}
        <section aria-labelledby="activity-title" className="panel">
          <div className="border-b border-border px-4 py-3">
            <h2 id="activity-title" className="text-base font-semibold text-foreground">Monthly activity</h2>
          </div>
          <div className="grid grid-cols-1 divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
            {[
              { title: 'Patient registrations', data: trends.patientRegistrations },
              { title: 'Reports created', data: trends.reportCreations },
            ].map((c) => (
              <div key={c.title} className="px-4 py-3">
                <h3 className="mb-2 text-[13px] font-medium text-muted-foreground">{c.title}</h3>
                {trendsLoading ? (
                  <Skeleton className="h-36 w-full" />
                ) : (
                  <ChartContainer config={chartConfig} className="h-36 w-full min-h-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={c.data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                        <XAxis dataKey="month" fontSize={11} tickLine={false} axisLine={false} />
                        <YAxis fontSize={11} tickLine={false} axisLine={false} width={24} allowDecimals={false} />
                        <ChartTooltip content={<ChartTooltipContent />} />
                        <Bar dataKey="count" fill="hsl(var(--primary))" radius={[3, 3, 0, 0]} maxBarSize={28} />
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartContainer>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </Layout>
  );
};

export default Dashboard;
