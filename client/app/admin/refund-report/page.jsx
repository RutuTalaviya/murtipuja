"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { getAdminRefundReport } from "@/lib/api";

function downloadCsvFile(filename, headers, rows) {
  const escapeCsv = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
  const csvContent = [headers.map(escapeCsv).join(","), ...rows.map((r) => r.map(escapeCsv).join(","))].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const REFUND_TYPE_BADGES = {
  cancelled: { label: "Cancelled", cls: "bg-rose-100 text-rose-800 border-rose-200" },
  returned: { label: "Returned", cls: "bg-amber-100 text-amber-800 border-amber-200" },
  partialOrExchange: { label: "Partial / Exchange", cls: "bg-indigo-100 text-indigo-800 border-indigo-200" },
};

function RefundReportContent() {
  const { user, loading: authLoading } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();

  const initialFrom = searchParams.get("from") || "";
  const initialTo = searchParams.get("to") || "";
  const initialMonths = searchParams.get("months") || "6";
  const initialMode = initialFrom && initialTo ? "custom" : ["6", "12", "all"].includes(initialMonths) ? initialMonths : "6";

  const [rangeMode, setRangeMode] = useState(initialMode);
  const [fromMonth, setFromMonth] = useState(() => {
    if (initialFrom) return initialFrom;
    const d = new Date();
    d.setMonth(d.getMonth() - 11);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [toMonth, setToMonth] = useState(() => {
    if (initialTo) return initialTo;
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });

  const [refundType, setRefundType] = useState(searchParams.get("refundType") || "all");
  const [searchInput, setSearchInput] = useState(searchParams.get("search") || "");
  const [appliedSearch, setAppliedSearch] = useState(searchParams.get("search") || "");
  const [page, setPage] = useState(Math.max(1, parseInt(searchParams.get("page") || "1", 10)));
  const [limit, setLimit] = useState(25);

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const buildQueryParams = useCallback(
    (overrides = {}) => {
      const m = overrides.mode ?? rangeMode;
      const f = overrides.fromMonth ?? fromMonth;
      const t = overrides.toMonth ?? toMonth;
      const rt = overrides.refundType ?? refundType;
      const q = overrides.search ?? appliedSearch;
      const p = overrides.page ?? page;
      const l = overrides.limit ?? limit;

      const params = {
        refundType: rt,
        page: p,
        limit: l,
      };
      if (m === "custom" && f && t) {
        params.from = f;
        params.to = t;
      } else {
        params.months = m === "custom" ? "6" : m;
      }
      if (q && q.trim()) params.search = q.trim();
      if (overrides.all) params.all = "true";
      return params;
    },
    [rangeMode, fromMonth, toMonth, refundType, appliedSearch, page, limit]
  );

  const fetchReport = useCallback(
    async (overrides = {}) => {
      setLoading(true);
      setError("");
      try {
        const params = buildQueryParams(overrides);
        const res = await getAdminRefundReport(params);
        setReport(res.data);

        // Keep URL shareable without reloading
        const urlParams = new URLSearchParams();
        if (params.months) urlParams.set("months", params.months);
        if (params.from) urlParams.set("from", params.from);
        if (params.to) urlParams.set("to", params.to);
        if (params.refundType && params.refundType !== "all") urlParams.set("refundType", params.refundType);
        if (params.search) urlParams.set("search", params.search);
        if (params.page && params.page > 1) urlParams.set("page", String(params.page));
        router.replace(`/admin/refund-report?${urlParams.toString()}`, { scroll: false });
      } catch (err) {
        setError(err?.response?.data?.message || "Failed to load refund report.");
      } finally {
        setLoading(false);
      }
    },
    [buildQueryParams, router]
  );

  useEffect(() => {
    if (authLoading) return;
    if (!user || user.role !== "admin") {
      setLoading(false);
      return;
    }
    fetchReport();
  }, [user, authLoading, page, limit, refundType, appliedSearch]);

  async function handleExportCsv() {
    setExporting(true);
    try {
      const res = await getAdminRefundReport(buildQueryParams({ all: true }));
      const rows = res.data?.refunds || [];
      if (rows.length === 0) return;

      const headers = [
        "Order Number",
        "Refund Date",
        "Order Date",
        "Customer Name",
        "Phone",
        "Email",
        "Refund Type",
        "Refund Amount (INR)",
        "Order Total (INR)",
        "Razorpay Refund ID",
        "Razorpay Payment ID",
        "Order Status",
        "Payment Status",
        "Reason",
      ];
      const csvRows = rows.map((r) => [
        r.orderNumber || "",
        r.refundDate ? new Date(r.refundDate).toISOString().split("T")[0] : "",
        r.orderDate ? new Date(r.orderDate).toISOString().split("T")[0] : "",
        r.customerName || "",
        r.phone || "",
        r.email || "",
        REFUND_TYPE_BADGES[r.refundType]?.label || r.refundType || "",
        r.refundAmount || 0,
        r.orderTotal || 0,
        r.refundId || "",
        r.razorpayPaymentId || "",
        r.orderStatus || "",
        r.paymentStatus || "",
        r.reason || "",
      ]);

      const rangeSlug = report?.refundPeriodRange?.label
        ? report.refundPeriodRange.label.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()
        : new Date().toISOString().slice(0, 10);
      downloadCsvFile(`murtipuja-refund-report-${rangeSlug}.csv`, headers, csvRows);
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to export CSV.");
    } finally {
      setExporting(false);
    }
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
        <div className="w-10 h-10 border-4 border-maroon/30 border-t-maroon rounded-full animate-spin" />
      </div>
    );
  }

  if (!user || user.role !== "admin") {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-charcoal/10 shadow-sm p-8 max-w-md w-full text-center space-y-4">
          <h1 className="font-display text-2xl text-maroon font-bold">Admin Access Required</h1>
          <p className="text-sm text-charcoal/70">Please sign in with an administrator account to view Refund Reports.</p>
          <Link
            href="/admin"
            className="inline-block px-5 py-2.5 rounded-xl bg-maroon text-white text-sm font-bold hover:bg-maroon/90"
          >
            Go to Admin Portal
          </Link>
        </div>
      </div>
    );
  }

  const summary = report?.summary || {};
  const breakdown = summary.periodRefundBreakdown || {};
  const pagination = report?.pagination || { page: 1, limit: 25, totalItems: 0, totalPages: 1 };
  const refunds = report?.refunds || [];
  const rangeLabel = report?.refundPeriodRange?.label || "Last 6 Months";

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-charcoal">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Top Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden">
          <div className="space-y-1">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-maroon hover:underline"
            >
              ← Back to Admin Dashboard
            </Link>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-maroon flex items-center gap-2">
              💸 Refund Analytics Report
              <span className="text-xs font-sans font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 border border-rose-200">
                {rangeLabel}
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-charcoal/65">
              Complete itemized refund history with period filters, search, pagination & accounting CSV export.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-xl border border-charcoal/20 bg-white text-charcoal text-xs font-bold hover:bg-slate-50 cursor-pointer"
            >
              🖨️ Print Report
            </button>
            <button
              type="button"
              disabled={exporting || pagination.totalItems === 0}
              onClick={handleExportCsv}
              className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer shadow-xs"
            >
              {exporting ? "Exporting..." : `⬇ Export CSV (${pagination.totalItems})`}
            </button>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-rose-200 shadow-xs space-y-1">
            <p className="text-[10px] font-black uppercase tracking-widest text-rose-700/70">Matching Filtered</p>
            <p className="text-xl font-black text-rose-700">₹{summary.filteredAmount || 0}</p>
            <p className="text-[11px] text-charcoal/60">{summary.filteredCount || 0} refund(s)</p>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-charcoal/10 shadow-xs space-y-1">
            <p className="text-[10px] font-black uppercase tracking-widest text-charcoal/50">Cancelled (Period)</p>
            <p className="text-xl font-black text-charcoal">₹{breakdown.cancelled?.amount || 0}</p>
            <p className="text-[11px] text-charcoal/60">{breakdown.cancelled?.count || 0} order(s)</p>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-charcoal/10 shadow-xs space-y-1">
            <p className="text-[10px] font-black uppercase tracking-widest text-charcoal/50">Returned (Period)</p>
            <p className="text-xl font-black text-charcoal">₹{breakdown.returned?.amount || 0}</p>
            <p className="text-[11px] text-charcoal/60">{breakdown.returned?.count || 0} order(s)</p>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-charcoal/10 shadow-xs space-y-1">
            <p className="text-[10px] font-black uppercase tracking-widest text-charcoal/50">Partial / Exchange</p>
            <p className="text-xl font-black text-charcoal">₹{breakdown.partialOrExchange?.amount || 0}</p>
            <p className="text-[11px] text-charcoal/60">{breakdown.partialOrExchange?.count || 0} refund(s)</p>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-maroon/20 shadow-xs space-y-1 col-span-2 lg:col-span-1">
            <p className="text-[10px] font-black uppercase tracking-widest text-maroon/70">All-Time Total</p>
            <p className="text-xl font-black text-maroon">₹{summary.totalRefundAmount || 0}</p>
            <p className="text-[11px] text-charcoal/60">{summary.totalRefundCount || 0} total refund(s)</p>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="bg-white p-5 rounded-2xl border border-charcoal/10 shadow-xs space-y-4 print:hidden">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Period Presets */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-charcoal/60 mr-1">Period:</span>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                {[
                  { id: "6", label: "6M" },
                  { id: "12", label: "12M" },
                  { id: "all", label: "All Time" },
                  { id: "custom", label: "Custom Range" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setRangeMode(opt.id);
                      if (opt.id !== "custom") {
                        setPage(1);
                        fetchReport({ mode: opt.id, page: 1 });
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                      rangeMode === opt.id ? "bg-maroon text-white shadow-2xs" : "text-charcoal/70 hover:text-black"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Refund Type & Search */}
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={refundType}
                onChange={(e) => {
                  setRefundType(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-charcoal"
              >
                <option value="all">All Refund Types</option>
                <option value="cancelled">Cancelled Orders</option>
                <option value="returned">Returned Orders</option>
                <option value="partialOrExchange">Partial / Exchange</option>
              </select>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setPage(1);
                  setAppliedSearch(searchInput);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Order #, Name, Phone, Refund ID..."
                  className="w-56 sm:w-64 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-charcoal focus:outline-none focus:border-maroon"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl bg-charcoal text-white text-xs font-bold hover:bg-black cursor-pointer"
                >
                  Search
                </button>
                {(appliedSearch || searchInput) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput("");
                      setAppliedSearch("");
                      setPage(1);
                    }}
                    className="px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-bold text-charcoal/70 hover:bg-slate-100 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </form>
            </div>
          </div>

          {rangeMode === "custom" && (
            <div className="flex flex-wrap items-end gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-charcoal/60 mb-1">
                  From Month
                </label>
                <input
                  type="month"
                  value={fromMonth}
                  max={toMonth || undefined}
                  onChange={(e) => setFromMonth(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-charcoal"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-charcoal/60 mb-1">
                  To Month
                </label>
                <input
                  type="month"
                  value={toMonth}
                  min={fromMonth || undefined}
                  onChange={(e) => setToMonth(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-charcoal"
                />
              </div>
              <button
                type="button"
                disabled={!fromMonth || !toMonth}
                onClick={() => {
                  setPage(1);
                  fetchReport({ mode: "custom", fromMonth, toMonth, page: 1 });
                }}
                className="px-4 py-1.5 rounded-lg bg-maroon text-white text-xs font-bold hover:bg-maroon/90 disabled:opacity-50 cursor-pointer"
              >
                Apply Range
              </button>
            </div>
          )}
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold">
            {error}
          </div>
        )}

        {/* Data Table */}
        <div className="bg-white rounded-2xl border border-charcoal/10 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-widest text-charcoal/60">
                  <th className="py-3.5 px-4">#</th>
                  <th className="py-3.5 px-4">Order #</th>
                  <th className="py-3.5 px-4">Refund Date</th>
                  <th className="py-3.5 px-4">Customer</th>
                  <th className="py-3.5 px-4">Type</th>
                  <th className="py-3.5 px-4 text-right">Refund Amt</th>
                  <th className="py-3.5 px-4 text-right">Order Total</th>
                  <th className="py-3.5 px-4">Razorpay Refund ID</th>
                  <th className="py-3.5 px-4">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-charcoal/60">
                      Loading refund report...
                    </td>
                  </tr>
                ) : refunds.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-charcoal/50 italic">
                      No refunds found matching the selected period and filters.
                    </td>
                  </tr>
                ) : (
                  refunds.map((rf, idx) => {
                    const rowNum = (pagination.page - 1) * pagination.limit + idx + 1;
                    const badge = REFUND_TYPE_BADGES[rf.refundType] || {
                      label: rf.refundType,
                      cls: "bg-slate-100 text-slate-700 border-slate-200",
                    };
                    return (
                      <tr key={rf._id} className="hover:bg-amber-50/40 transition-colors">
                        <td className="py-3 px-4 font-semibold text-charcoal/50">{rowNum}</td>
                        <td className="py-3 px-4 font-mono font-bold text-maroon whitespace-nowrap">{rf.orderNumber}</td>
                        <td className="py-3 px-4 whitespace-nowrap text-charcoal/80">
                          {rf.refundDate
                            ? new Date(rf.refundDate).toLocaleDateString("en-IN", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })
                            : "—"}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-bold text-charcoal">{rf.customerName}</p>
                          <p className="text-[11px] text-charcoal/60">{rf.phone || rf.email || "—"}</p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`inline-block px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-extrabold text-rose-700 whitespace-nowrap">
                          -₹{rf.refundAmount}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-charcoal/70 whitespace-nowrap">
                          ₹{rf.orderTotal || 0}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-charcoal/75 whitespace-nowrap">
                          {rf.refundId || "—"}
                        </td>
                        <td className="py-3 px-4 max-w-[220px] truncate text-charcoal/70" title={rf.reason || ""}>
                          {rf.reason || "—"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 bg-slate-50 border-t border-slate-200 text-xs print:hidden">
            <div className="flex items-center gap-3 text-charcoal/70">
              <span>
                Showing{" "}
                <strong>
                  {pagination.totalItems === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1}
                </strong>
                –
                <strong>
                  {Math.min(pagination.page * pagination.limit, pagination.totalItems)}
                </strong>{" "}
                of <strong>{pagination.totalItems}</strong> refund(s)
              </span>
              <select
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
                className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold text-charcoal"
              >
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
                <option value={100}>100 / page</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-charcoal disabled:opacity-40 cursor-pointer"
              >
                ← Prev
              </button>
              <span className="font-bold text-charcoal/80 px-2">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages || loading}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-charcoal disabled:opacity-40 cursor-pointer"
              >
                Next →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AdminRefundReportPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
          <div className="w-10 h-10 border-4 border-maroon/30 border-t-maroon rounded-full animate-spin" />
        </div>
      }
    >
      <RefundReportContent />
    </Suspense>
  );
}

