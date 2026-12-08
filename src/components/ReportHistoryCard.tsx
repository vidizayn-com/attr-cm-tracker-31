// Report History card of the Patient Details page: one row per issued report PDF (see lib/reportHistory.ts).
// A table from the "sm" breakpoint up; on a phone one card per report, because a five-column table would have to be
// scrolled sideways there and would cut off the values of a report.

import React, { useState } from "react";
import { History as HistoryIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isoToDdMmYyyy } from "@/components/DateInputDdMmYyyy";
import { reportLabel } from "@/lib/reportEligibility";
import { snapshotRows, type ReportHistoryEntry } from "@/lib/reportHistory";

interface ReportHistoryCardProps {
  history: ReportHistoryEntry[];
  loaded: boolean;
  error: boolean;
  /** The patient's last report date: shown when no history has been kept for the patient yet. */
  lastReportDate?: string | null;
}

const dateOrDash = (iso?: string | null) => (iso ? isoToDdMmYyyy(iso) : "—");

// The clinical values the report rested on (what the patient record has since overwritten).
function SnapshotValues({ entry }: { entry: ReportHistoryEntry }) {
  return (
    <>
      <div className="text-[11px] text-slate-500 mb-2">Values at the time the report was issued</div>
      <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1.5 text-xs">
        {snapshotRows(entry.snapshot).map((r) => (
          <div key={r.label} className="flex justify-between gap-3 border-b border-slate-200/70 py-1">
            <dt className="text-slate-500">{r.label}</dt>
            <dd className="font-medium text-slate-800 text-right">{r.value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

export default function ReportHistoryCard({ history, loaded, error, lastReportDate }: ReportHistoryCardProps) {
  const [openId, setOpenId] = useState<number | null>(null);
  const toggle = (id: number) => setOpenId((current) => (current === id ? null : id));

  let body: React.ReactNode;
  if (error) {
    body = <div className="text-sm text-red-600">Could not load the report history. Refresh the page and try again.</div>;
  } else if (!loaded) {
    body = <div className="text-sm text-slate-500">Loading report history…</div>;
  } else if (history.length === 0) {
    body = (
      <div className="text-sm text-slate-600">
        {lastReportDate
          ? `No report history has been kept for this patient yet. Last report date on record: ${isoToDdMmYyyy(String(lastReportDate).split("T")[0])}. Every report issued from now on is listed here.`
          : "No reports have been issued for this patient yet. Every issued report is listed here."}
      </div>
    );
  } else {
    body = (
      <>
        {/* Phone: one card per report */}
        <div className="space-y-3 sm:hidden">
          {history.map((h) => {
            const hasValues = snapshotRows(h.snapshot).length > 0;
            const isOpen = openId === h.id;
            return (
              <div key={h.id} className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="rounded-lg border-[#077580]/40 text-[#077580]">{reportLabel(h.reportNo)}</Badge>
                  {hasValues && (
                    <Button variant="ghost" size="sm" className="h-8 rounded-lg text-xs" onClick={() => toggle(h.id)}>
                      {isOpen ? "Hide values" : "Show values"}
                    </Button>
                  )}
                </div>
                <dl className="mt-2 space-y-1 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Report Date</dt>
                    <dd className="font-medium text-slate-800">{dateOrDash(h.reportDate)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Valid Until</dt>
                    <dd className="font-medium text-slate-800">{dateOrDash(h.validUntil)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Issued By</dt>
                    <dd className="font-medium text-slate-800 text-right">{h.issuedByName || "—"}</dd>
                  </div>
                </dl>
                {isOpen && hasValues && (
                  <div className="mt-3 rounded-lg bg-slate-50 p-3">
                    <SnapshotValues entry={h} />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Tablet and up: a table */}
        <div className="hidden sm:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Report</TableHead>
                <TableHead>Report Date</TableHead>
                <TableHead>Valid Until</TableHead>
                <TableHead>Issued By</TableHead>
                <TableHead className="text-right">Values</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.map((h) => {
                const hasValues = snapshotRows(h.snapshot).length > 0;
                const isOpen = openId === h.id;
                return (
                  <React.Fragment key={h.id}>
                    <TableRow>
                      <TableCell>
                        <Badge variant="outline" className="rounded-lg border-[#077580]/40 text-[#077580]">{reportLabel(h.reportNo)}</Badge>
                      </TableCell>
                      <TableCell>{dateOrDash(h.reportDate)}</TableCell>
                      <TableCell>{dateOrDash(h.validUntil)}</TableCell>
                      <TableCell>{h.issuedByName || "—"}</TableCell>
                      <TableCell className="text-right">
                        {hasValues ? (
                          <Button variant="ghost" size="sm" className="h-8 rounded-lg text-xs" onClick={() => toggle(h.id)}>
                            {isOpen ? "Hide" : "Show"}
                          </Button>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                    {isOpen && hasValues && (
                      <TableRow>
                        <TableCell colSpan={5} className="bg-slate-50">
                          <SnapshotValues entry={h} />
                        </TableCell>
                      </TableRow>
                    )}
                  </React.Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </>
    );
  }

  return (
    <Card className="rounded-2xl mt-6 border-slate-200 shadow-sm" data-testid="report-history">
      <CardHeader>
        <CardTitle className="text-[#077580] flex items-center gap-2">
          <HistoryIcon className="w-5 h-5" />
          Report History
        </CardTitle>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
}
