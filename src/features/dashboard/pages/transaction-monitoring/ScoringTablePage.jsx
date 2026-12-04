import { scrollIntoHorizontalStrip } from "../../utils/scrollPageStrip";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FiChevronDown,
  FiChevronLeft,
  FiChevronRight,
} from "react-icons/fi";
import { CalendarDays, Download, RotateCcw } from "lucide-react";

import { getAuthErrorMessage } from "../../../auth/services/authError";
import { getScoringHistory } from "../../services/fraudDetailsService";
import Loader from "../../../../components/ui/Loader";
import { LIVE_REFRESH_MS, useAutoRefresh } from "../../utils/useAutoRefresh";

const rowsPerPage = 10;

// Rows already loaded on this page, kept across visits (the page unmounts
// when you leave it) and keyed by page / size / year / from / to, so the
// table shows instantly when you come back and then refreshes quietly.
const pageCache = new Map();
const pageCacheKey = (requestedPage, size, year, startDate, endDate) =>
  JSON.stringify([requestedPage, size, year ?? "", startDate ?? "", endDate ?? ""]);

export default function ScoringTablePage() {
  const [year, setYear] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const initialCache = pageCache.get(pageCacheKey(0, rowsPerPage, "", "", ""));
  const [scoringRows, setScoringRows] = useState(() => initialCache?.rows ?? []);
  const [totalRecords, setTotalRecords] = useState(() => initialCache?.totalRecords ?? 0);
  const [totalPages, setTotalPages] = useState(() => initialCache?.totalPages ?? 1);
  // Starts true when nothing is cached, so the first paint shows the
  // loader rather than flashing "No … found".
  const [isLoading, setIsLoading] = useState(() => !initialCache);
  const [errorMessage, setErrorMessage] = useState("");
  // Drops responses for a page/filter you've already moved away from.
  const loadRequestIdRef = useRef(0);
  const fromInputRef = useRef(null);
  const toInputRef = useRef(null);
  const pageScrollRef = useRef(null);

  // Keeps the current page's button scrolled into view within the
  // horizontally-scrollable page-number strip (e.g. after using the
  // prev/next arrows to move past what's currently visible).
  useEffect(() => {
    const container = pageScrollRef.current;
    const activeButton = container?.querySelector(`[data-page="${currentPage}"]`);
    scrollIntoHorizontalStrip(activeButton);
  }, [currentPage, totalPages]);

  const loadScoringHistory = useCallback(async () => {
    const requestId = ++loadRequestIdRef.current;
    const cacheKey = pageCacheKey(currentPage - 1, rowsPerPage, year, fromDate, toDate);
    const cached = pageCache.get(cacheKey);

    if (cached) {
      setScoringRows(cached.rows);
      setTotalRecords(cached.totalRecords);
      setTotalPages(cached.totalPages);
      setIsLoading(false);
    } else {
      // The current rows stay on screen (dimmed) until the new ones arrive.
      setIsLoading(true);
    }
    setErrorMessage("");

    try {
      const response = await getScoringHistory({
        page: currentPage - 1,
        size: rowsPerPage,
        year,
        startDate: fromDate,
        endDate: toDate,
      });
      const normalizedResponse = normalizeScoringResponse(
        response.data,
        currentPage,
        rowsPerPage,
      );

      if (requestId !== loadRequestIdRef.current) return;

      setScoringRows(normalizedResponse.rows);
      setTotalRecords(normalizedResponse.totalRecords);
      setTotalPages(normalizedResponse.totalPages);
      pageCache.set(cacheKey, {
        rows: normalizedResponse.rows,
        totalRecords: normalizedResponse.totalRecords,
        totalPages: normalizedResponse.totalPages,
      });
    } catch (error) {
      if (requestId !== loadRequestIdRef.current) return;
      // Keep showing the cached rows if a background refresh fails.
      if (cached) return;

      setScoringRows([]);
      setTotalRecords(0);
      setTotalPages(1);
      setErrorMessage(
        getAuthErrorMessage(error, "Unable to load scoring table. Please try again."),
      );
    } finally {
      if (requestId === loadRequestIdRef.current) setIsLoading(false);
    }
  }, [currentPage, year, fromDate, toDate]);

  useEffect(() => {
    loadScoringHistory();
  }, [loadScoringHistory]);

  // Auto-refresh: re-fetches the current page (with its filters) in the
  // background so new scores appear without a manual reload.
  useAutoRefresh(loadScoringHistory, { intervalMs: LIVE_REFRESH_MS });

  const handleResetFilters = () => {
    setYear("");
    setFromDate("");
    setToDate("");
    setCurrentPage(1);
  };

  const currentRows = useMemo(() => scoringRows, [scoringRows]);

  const startRecord = totalRecords === 0 ? 0 : (currentPage - 1) * rowsPerPage + 1;
  const endRecord =
    totalRecords === 0 ? 0 : Math.min(startRecord + currentRows.length - 1, totalRecords);

  const exportCSV = () => {
    const headers = [
      "Sr.no",
      "Transaction ID",
      "Total Risk Score",
      "AI Risk Score",
      "Combined Score",
      "AI Reasoning",
      "Status",
      "Created By",
      "Created Date",
      "Created Time",
      "Updated Date",
      "Updated Time",
    ];

    const csvRows = currentRows.map((row) => [
      row.srNo,
      row.transactionId,
      row.totalRiskScore,
      row.aiRiskScore ?? "Pending",
      row.combinedRiskScore ?? "Pending",
      row.aiReasoning,
      row.status,
      row.createdBy,
      row.createdDate,
      row.createdTime,
      row.updatedDate,
      row.updatedTime,
    ]);

    const csv = [headers, ...csvRows]
      .map((cells) => cells.join(","))
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "scoring-table.csv";
    link.click();

    URL.revokeObjectURL(url);
    setShowExportMenu(false);
  };

  const styles = {
    page: {
      background: "#F4F5F9",
      width: "100%",
      minHeight: "calc(100vh - 92px)",
      padding: "20px 24px",
      fontFamily: "Inter, sans-serif",
      boxSizing: "border-box",
    },

    card: {
      width: "100%",
      background: "#FFFFFF",
      border: "1px solid #E5E7EB",
      borderRadius: "12px",
      boxShadow: "0 2px 10px rgba(0,0,0,.03)",
      padding: "20px 24px 24px",
      boxSizing: "border-box",
    },

    headerRow: {
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: "12px",
      marginBottom: "16px",
    },

    title: {
      fontSize: "15px",
      fontWeight: 700,
      color: "#202224",
    },

    controls: {
      display: "flex",
      alignItems: "center",
      gap: "10px",
      flexWrap: "wrap",
    },

    yearSelect: {
      width: "105px",
      height: "40px",
      appearance: "none",
      border: "1px solid #E5E7EB",
      borderRadius: "8px",
      padding: "0 32px 0 12px",
      fontSize: "12px",
      background: "#FFFFFF",
      color: "#202224",
      outline: "none",
    },

    hiddenDateInput: {
      position: "absolute",
      top: 0,
      left: 0,
      width: "100%",
      height: "100%",
      opacity: 0,
      border: "none",
      pointerEvents: "none",
    },

    dateButton: {
      width: "125px",
      height: "40px",
      border: "1px solid #E5E7EB",
      borderRadius: "8px",
      padding: "0 12px",
      fontSize: "12px",
      background: "#FFFFFF",
      color: "#808080",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      cursor: "pointer",
    },

    controlsDisabled: {
      opacity: 0.6,
      pointerEvents: "none",
    },

    exportButton: {
      height: "40px",
      padding: "0 16px",
      borderRadius: "8px",
      border: "1px solid #FF4D4F",
      background: "#FFFFFF",
      color: "#FF4D4F",
      fontWeight: 600,
      fontSize: "13px",
      cursor: "pointer",
      display: "flex",
      alignItems: "center",
      gap: "6px",
    },

    resetButton: {
      height: "40px",
      padding: "0 32px",
      borderRadius: "8px",
      border: "none",
      background: "#333333",
      color: "#FFFFFF",
      fontWeight: 600,
      fontSize: "12px",
      cursor: "pointer",
      display: "flex",
      alignItems: "center",
      gap: "8px",
    },

    tableContainer: {
      position: "relative",
      border: "1px solid #E5E7EB",
      borderRadius: "10px",
      overflowX: "auto",
      background: "#FFFFFF",
    },

    tableBody: {
      transition: "opacity 0.15s ease",
    },

    loadingOverlay: {
      position: "absolute",
      inset: 0,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "rgba(255, 255, 255, 0.7)",
      borderRadius: "10px",
      zIndex: 5,
    },

    table: {
      width: "100%",
      minWidth: "1000px",
      borderCollapse: "collapse",
    },

    thead: {
      height: "44px",
      background: "#FAFAFA",
      borderBottom: "1px solid #ECECEC",
    },

    th: {
      textAlign: "left",
      padding: "10px 18px",
      fontSize: "13px",
      fontWeight: 600,
      color: "#555555",
      whiteSpace: "nowrap",
    },

    tr: {
      height: "56px",
      borderBottom: "1px solid #F1F1F1",
    },

    td: {
      padding: "10px 18px",
      fontSize: "13px",
      color: "#555555",
      whiteSpace: "nowrap",
    },

    statusPill: (isActive) => ({
      position: "relative",
      display: "inline-flex",
      alignItems: "center",
      height: "26px",
      width: "82px",
      borderRadius: "20px",
      padding: "0 10px",
      fontSize: "12px",
      fontWeight: 600,
      color: "#FFFFFF",
      background: isActive ? "#27AE60" : "#D9D9D9",
      justifyContent: isActive ? "flex-start" : "flex-end",
    }),

    statusDot: (isActive) => ({
      position: "absolute",
      top: "50%",
      transform: "translateY(-50%)",
      height: "18px",
      width: "18px",
      borderRadius: "50%",
      background: "#FFFFFF",
      boxShadow: "0 1px 2px rgba(0,0,0,.2)",
      right: isActive ? "4px" : undefined,
      left: isActive ? undefined : "4px",
    }),

    dateTimeDate: {
      fontWeight: 500,
      color: "#2563EB",
    },

    dateTimeTime: {
      color: "#27AE60",
    },

    footerRow: {
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: "12px",
      marginTop: "16px",
    },

    footerText: {
      fontSize: "13px",
      color: "#7B7B7B",
    },

    pagination: {
      display: "flex",
      alignItems: "center",
      gap: "8px",
    },

    // Page-number strip shows 5 buttons at a time (32px button + 8px gap
    // each) and scrolls horizontally for the rest, same as Transaction Data.
    pageNumberScroll: {
      display: "flex",
      alignItems: "center",
      gap: "8px",
      overflowX: "auto",
      scrollBehavior: "smooth",
      maxWidth: `${5 * 32 + 4 * 8}px`,
      scrollbarWidth: "thin",
    },

    pageArrow: {
      width: "34px",
      height: "34px",
      border: "1px solid #E5E7EB",
      background: "#FFFFFF",
      borderRadius: "8px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      cursor: "pointer",
      color: "#555555",
      flexShrink: 0,
    },

    pageNumber: (isActive) => ({
      width: "32px",
      height: "32px",
      flexShrink: 0,
      borderRadius: "6px",
      fontSize: "12px",
      fontWeight: 500,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      cursor: "pointer",
      background: isActive ? "#F3F4F6" : "transparent",
      color: isActive ? "#111827" : "#6B7280",
      border: "none",
    }),
  };

  return (
    <div style={styles.page}>
      <div style={styles.card}>
        <div style={styles.headerRow}>
          <div style={styles.title}>Scoring Table</div>

          <div style={styles.controls}>
            <div style={{ position: "relative" }}>
              <select
                disabled={isLoading}
                onChange={(event) => {
                  setYear(event.target.value);
                  // New filter -> back to page 1 (the old page may not exist).
                  setCurrentPage(1);
                }}
                style={{
                  ...styles.yearSelect,
                  ...(isLoading ? styles.controlsDisabled : {}),
                }}
                value={year}
              >
                <option value="">Year</option>
                <option value="2026">2026</option>
                <option value="2025">2025</option>
                <option value="2024">2024</option>
              </select>
              <FiChevronDown
                size={14}
                style={{
                  color: "#808080",
                  pointerEvents: "none",
                  position: "absolute",
                  right: "12px",
                  top: "50%",
                  transform: "translateY(-50%)",
                }}
              />
            </div>

            <div style={{ position: "relative" }}>
              <input
                onChange={(event) => {
                  setFromDate(event.target.value);
                  // New filter -> back to page 1 (the old page may not exist).
                  setCurrentPage(1);
                }}
                ref={fromInputRef}
                style={styles.hiddenDateInput}
                type="date"
                value={fromDate}
              />
              <button
                disabled={isLoading}
                onClick={() =>
                  fromInputRef.current?.showPicker
                    ? fromInputRef.current.showPicker()
                    : fromInputRef.current?.click()
                }
                style={{
                  ...styles.dateButton,
                  ...(isLoading ? styles.controlsDisabled : {}),
                }}
                type="button"
              >
                <span>{fromDate || "From"}</span>
                <CalendarDays size={15} />
              </button>
            </div>

            <div style={{ position: "relative" }}>
              <input
                onChange={(event) => {
                  setToDate(event.target.value);
                  // New filter -> back to page 1 (the old page may not exist).
                  setCurrentPage(1);
                }}
                ref={toInputRef}
                style={styles.hiddenDateInput}
                type="date"
                value={toDate}
              />
              <button
                disabled={isLoading}
                onClick={() =>
                  toInputRef.current?.showPicker
                    ? toInputRef.current.showPicker()
                    : toInputRef.current?.click()
                }
                style={{
                  ...styles.dateButton,
                  ...(isLoading ? styles.controlsDisabled : {}),
                }}
                type="button"
              >
                <span>{toDate || "To"}</span>
                <CalendarDays size={15} />
              </button>
            </div>

            <button
              disabled={isLoading}
              onClick={handleResetFilters}
              style={{
                ...styles.resetButton,
                ...(isLoading ? styles.controlsDisabled : {}),
              }}
              type="button"
            >
              <RotateCcw size={15} />
              Reset
            </button>

            <div style={{ position: "relative" }}>
              <button
                onClick={() => setShowExportMenu((open) => !open)}
                style={styles.exportButton}
                type="button"
              >
                <Download size={14} />
                Export
                <FiChevronDown size={13} />
              </button>

              {showExportMenu && (
                <div
                  style={{
                    position: "absolute",
                    right: 0,
                    marginTop: "6px",
                    width: "150px",
                    background: "#fff",
                    border: "1px solid #E5E7EB",
                    borderRadius: "8px",
                    boxShadow: "0 8px 20px rgba(0,0,0,.08)",
                    zIndex: 30,
                    overflow: "hidden",
                  }}
                >
                  <button
                    onClick={exportCSV}
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      fontSize: "13px",
                      color: "#3A3A3A",
                      background: "transparent",
                      border: "none",
                      textAlign: "left",
                      cursor: "pointer",
                    }}
                    type="button"
                  >
                    Export CSV
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <div style={styles.tableContainer}>
          <table style={styles.table}>
            <thead style={styles.thead}>
              <tr>
                {[
                  "Sr.no",
                  "Transaction ID",
                  "Total Risk Score",
                  "AI Risk Score",
                  "Combined Score",
                  "AI Reasoning",
                  "Status",
                  "Created By",
                  "Created date",
                  "Updated At",
                ].map((column, idx) => (
                  <th key={`${column}-${idx}`} style={styles.th}>
                    {column}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody
              style={{
                ...styles.tableBody,
                opacity: isLoading && currentRows.length ? 0.5 : 1,
                transition: "opacity 0.2s",
              }}
            >
              {errorMessage && (
                <tr style={styles.tr}>
                  <td
                    colSpan={10}
                    style={{ ...styles.td, color: "#FF4D4F", textAlign: "center" }}
                  >
                    {errorMessage}
                  </td>
                </tr>
              )}

              {!errorMessage && currentRows.length === 0 && (
                <tr style={styles.tr}>
                  <td colSpan={10} style={{ ...styles.td, textAlign: "center" }}>
                    {isLoading ? " " : "No scoring records found."}
                  </td>
                </tr>
              )}

              {!errorMessage && currentRows.map((row) => (
                <tr key={row.srNo} style={styles.tr}>
                  <td style={styles.td}>{row.srNo}</td>
                  <td style={styles.td}>{row.transactionId}</td>
                  <td style={styles.td}>{row.totalRiskScore}</td>
                  <td style={styles.td}>
                    {row.aiRiskScore === null ? (
                      <span style={{ color: "#A3A3A3", fontStyle: "italic" }}>Pending</span>
                    ) : (
                      row.aiRiskScore
                    )}
                  </td>
                  <td style={styles.td}>
                    {row.combinedRiskScore === null ? (
                      <span style={{ color: "#A3A3A3", fontStyle: "italic" }}>Pending</span>
                    ) : (
                      row.combinedRiskScore
                    )}
                  </td>
                  <td
                    style={{
                      ...styles.td,
                      whiteSpace: "normal",
                      maxWidth: "220px",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                    }}
                    title={row.aiReasoning || undefined}
                  >
                    {row.aiReasoning || (
                      <span style={{ color: "#A3A3A3", fontStyle: "italic" }}>Pending</span>
                    )}
                  </td>
                  <td style={styles.td}>
                    <span style={styles.statusPill(row.status === "Active")}>
                      <span>{row.status}</span>
                      <span style={styles.statusDot(row.status === "Active")} />
                    </span>
                  </td>
                  <td style={styles.td}>{row.createdBy}</td>
                  <td style={styles.td}>
                    <div style={{ display: "flex", flexDirection: "column" }}>
                      <span style={styles.dateTimeDate}>{row.createdDate}</span>
                      <span style={styles.dateTimeTime}>{row.createdTime}</span>
                    </div>
                  </td>
                  <td style={styles.td}>
                    <div style={{ display: "flex", flexDirection: "column" }}>
                      <span style={styles.dateTimeDate}>{row.updatedDate}</span>
                      <span style={styles.dateTimeTime}>{row.updatedTime}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* First load (nothing to show yet): the full loader. Reloads with
              rows on screen: the rows stay visible, dimmed, under a small
              spinner. */}
          {isLoading && currentRows.length === 0 && (
            <div style={styles.loadingOverlay}>
              <Loader label="Loading scoring table..." />
            </div>
          )}

          {isLoading && currentRows.length > 0 && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                zIndex: 10,
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "center",
                paddingTop: "64px",
                background: "rgba(255, 255, 255, 0.5)",
              }}
            >
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-[#D1D5DB] border-t-[#333333]" />
            </div>
          )}
        </div>

        <div style={styles.footerRow}>
          <div style={styles.footerText}>
            Showing <strong>{startRecord}-{endRecord}</strong> of{" "}
            <strong>{totalRecords}</strong> scoring records
          </div>

          <div style={styles.pagination}>
            <button
              onClick={() =>
                currentPage > 1 && setCurrentPage(currentPage - 1)
              }
              disabled={currentPage <= 1 || isLoading}
              style={styles.pageArrow}
              type="button"
            >
              <FiChevronLeft />
            </button>

            <div ref={pageScrollRef} style={styles.pageNumberScroll}>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                (page) => (
                  <button
                    key={page}
                    data-page={page}
                    onClick={() => setCurrentPage(page)}
                    style={styles.pageNumber(page === currentPage)}
                    type="button"
                  >
                    {page}
                  </button>
                )
              )}
            </div>

            <button
              onClick={() =>
                currentPage < totalPages && setCurrentPage(currentPage + 1)
              }
              disabled={currentPage >= totalPages || isLoading}
              style={styles.pageArrow}
              type="button"
            >
              <FiChevronRight />
            </button>
          </div>
        </div>
      </div>

    </div>
  );
}

function normalizeScoringResponse(responseData, currentPage, pageSize) {
  const payload = responseData?.responseData ?? responseData?.data ?? responseData;
  const rows = findFirstArray(payload).map((row, index) =>
    normalizeScoringRow(row, (currentPage - 1) * pageSize + index + 1),
  );
  const totalRecords =
    findFirstNumber(payload, ["totalElements", "totalRecords", "totalItems", "total"]) ??
    rows.length;
  const totalPages =
    findFirstNumber(payload, ["totalPages", "pages"]) ??
    Math.max(Math.ceil(totalRecords / pageSize), 1);

  return {
    rows,
    totalRecords,
    totalPages: Math.max(totalPages, 1),
  };
}

function normalizeScoringRow(row, srNo) {
  const created = splitDateTime(row.createdAt ?? row.createdDate);
  const updated = splitDateTime(row.updatedAt ?? row.updatedDate);

  return {
    srNo,
    transactionId:
      row.transactionId ??
      row.externalTransactionId ??
      row.txnId ??
      row.transaction?.id ??
      "-",
    totalRiskScore:
      row.totalRiskScore ??
      row.riskScore ??
      row.score ??
      row.totalScore ??
      "-",
    // Evaluation-only AI shadow score - null until the async call completes
    // after the row was first created, so "Pending" (not 0/blank) is the
    // honest state to show until then.
    aiRiskScore: row.aiRiskScore ?? null,
    combinedRiskScore: row.combinedRiskScore ?? null,
    aiReasoning: row.aiReasoning ?? "",
    status: normalizeScoringStatus(row.status ?? row.scoringStatus ?? row.isActive),
    createdBy: row.createdBy ?? "-",
    createdDate: created.date,
    createdTime: created.time,
    updatedDate: updated.date,
    updatedTime: updated.time,
  };
}

function normalizeScoringStatus(value) {
  if (typeof value === "boolean") {
    return value ? "Active" : "Inactive";
  }

  if (value === null || value === undefined || value === "") {
    return "-";
  }

  const normalized = String(value).trim().toLowerCase();

  if (["active", "success", "completed", "approved", "true"].includes(normalized)) {
    return "Active";
  }

  if (["inactive", "failed", "rejected", "false"].includes(normalized)) {
    return "Inactive";
  }

  return String(value);
}

function findFirstArray(value) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return [];

  const directKeys = ["content", "records", "items", "data", "list", "history", "scoringHistory"];
  for (const key of directKeys) {
    if (Array.isArray(value[key])) return value[key];
  }

  for (const nestedValue of Object.values(value)) {
    const result = findFirstArray(nestedValue);
    if (result.length > 0) return result;
  }

  return [];
}

function findFirstNumber(value, keys) {
  if (!value || typeof value !== "object") return null;

  for (const key of keys) {
    const numberValue = Number(value[key]);
    if (Number.isFinite(numberValue)) return numberValue;
  }

  return null;
}

function splitDateTime(value) {
  if (!value) return { date: "-", time: "-" };
  const dateValue = new Date(value);

  if (!Number.isNaN(dateValue.getTime())) {
    return {
      date: dateValue.toLocaleDateString("en-GB"),
      time: dateValue.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
  }

  const [date = "-", time = "-"] = String(value).split(/[T ]/);
  return {
    date,
    time: time ? time.slice(0, 5) : "-",
  };
}
