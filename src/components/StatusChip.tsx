import React from 'react';
import { AlertTriangle, Clock, CheckCircle2, Minus } from 'lucide-react';
import { reportDeadlineText } from '@/lib/patientSchema';
import { cn } from '@/lib/utils';

/**
 * Status vocabulary for the redesign preview. Red = overdue, amber = due soon,
 * emerald = up to date, slate = no deadline. Patient workflow status stays
 * neutral so colour always means "report urgency".
 */
export type DeadlineKind = 'overdue' | 'due-soon' | 'ok' | 'none';

const KIND_CLASS: Record<DeadlineKind, string> = {
  overdue: 'status-overdue',
  'due-soon': 'status-due',
  ok: 'status-ok',
  none: 'status-none',
};

const KIND_ICON: Record<DeadlineKind, React.ComponentType<{ className?: string }>> = {
  overdue: AlertTriangle,
  'due-soon': Clock,
  ok: CheckCircle2,
  none: Minus,
};

export function StatusChip({ kind, children, className, icon = true }: { kind: DeadlineKind; children: React.ReactNode; className?: string; icon?: boolean }) {
  const Icon = KIND_ICON[kind];
  return (
    <span className={cn('status-chip', KIND_CLASS[kind], className)}>
      {icon && <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />}
      {children}
    </span>
  );
}

/** Report deadline chip from a day count (null/undefined = no deadline set). */
export function DeadlineChip({ daysLeft, className, label }: { daysLeft: number | null | undefined; className?: string; label?: string }) {
  const { kind, label: text } = reportDeadlineText(daysLeft);
  return (
    <StatusChip kind={kind as DeadlineKind} className={className}>
      {label ?? text}
    </StatusChip>
  );
}

const PATIENT_STATUS_CLASS: Record<string, string> = {
  'New': 'status-brand',
  'Diagnostic Process': 'status-brand',
  'Follow Up': 'border-border bg-card text-foreground',
  'Amyloidosis was ruled out': 'status-none',
  'Archived': 'status-none',
};

/** Patient workflow status (New, Diagnostic Process, Follow Up, …). */
export function PatientStatusChip({ status, className }: { status: string; className?: string }) {
  return (
    <span className={cn('status-chip', PATIENT_STATUS_CLASS[status] || 'status-none', className)}>
      {status}
    </span>
  );
}
