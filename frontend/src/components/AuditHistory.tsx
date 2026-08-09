import { Alert, Button, Icon, Label, Select, Tag } from "@trussworks/react-uswds";
import { useEffect, useState } from "react";
import { fetchAuditEvents, type AuditEvent } from "../api";
import { formatDateTime, formatDuration, formatLabel, shortId, statusTone } from "../format";

type Props = {
  onOpenCase?: (caseId: string) => void;
  onOpenBatch?: (batchId: string) => void;
};

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

export default function AuditHistory({ onOpenCase, onOpenBatch }: Props) {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [page, setPage] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));
  const firstVisibleRecord = totalCount === 0 ? 0 : page * pageSize + 1;
  const lastVisibleRecord = Math.min(totalCount, page * pageSize + events.length);

  async function refresh() {
    setIsRefreshing(true);
    setRefreshError(null);
    try {
      const response = await fetchAuditEvents({ limit: pageSize, offset: page * pageSize });
      setEvents(response.items);
      setTotalCount(response.total_count);
      setLastUpdatedAt(new Date().toISOString());
      if (response.items.length === 0 && response.total_count > 0 && page > 0) {
        setPage(Math.max(0, Math.ceil(response.total_count / pageSize) - 1));
      }
    } catch {
      setRefreshError("Activity could not be refreshed.");
    } finally {
      setIsRefreshing(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, [page, pageSize]);

  return (
    <section className="tool-pane activity-pane-inner">
      <header className="tool-header row-header">
        <div className="tool-header-copy">
          <h2 className="font-sans-lg margin-top-0 margin-bottom-05">Activity</h2>
          <p className="margin-0 font-sans-xs text-base">
            {totalCount === 0
              ? "No recent system or reviewer events"
              : `Showing ${firstVisibleRecord}-${lastVisibleRecord} of ${totalCount} system and reviewer events`}
          </p>
        </div>
        <div className="pane-controls">
          <div className="activity-display">
            <Label htmlFor="activity-page-size" className="margin-top-0">
              Display
            </Label>
            <Select
              id="activity-page-size"
              name="activity-page-size"
              value={String(pageSize)}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setPage(0);
              }}
            >
              {PAGE_SIZE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
          </div>
          <div className="activity-page-controls" aria-label="Activity pagination">
            <Button
              type="button"
              unstyled
              className="icon-button"
              title="Previous activity page"
              aria-label="Previous activity page"
              disabled={page === 0}
              onClick={() => setPage((current) => Math.max(0, current - 1))}
            >
              <Icon.NavigateBefore aria-hidden size={3} />
            </Button>
            <span>
              Page {page + 1} of {pageCount}
            </span>
            <Button
              type="button"
              unstyled
              className="icon-button"
              title="Next activity page"
              aria-label="Next activity page"
              disabled={page + 1 >= pageCount}
              onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}
            >
              <Icon.NavigateNext aria-hidden size={3} />
            </Button>
          </div>
          <Button
            type="button"
            outline
            className={`refresh-button font-sans-2xs${isRefreshing ? " is-loading" : ""}`}
            disabled={isRefreshing}
            onClick={() => void refresh()}
          >
            <Icon.Autorenew
              aria-hidden
              size={3}
              className={isRefreshing ? "refresh-spin" : undefined}
            />
            <span>{isRefreshing ? "Refreshing..." : "Refresh"}</span>
          </Button>
        </div>
      </header>

      {refreshError ? (
        <Alert type="error" slim headingLevel="h4" className="margin-bottom-2">
          {refreshError}
        </Alert>
      ) : lastUpdatedAt ? (
        <p className="refresh-status margin-top-0 margin-bottom-2" aria-live="polite">
          Updated {formatDateTime(lastUpdatedAt)}
        </p>
      ) : null}

      <div className="audit-list">
        {events.length === 0 ? (
          <p className="empty-message margin-y-2">No activity recorded yet.</p>
        ) : null}
        {events.map((event) => {
          const targetLabel = event.case
            ? `${event.case.brand_name} · ${event.case.display_label}`
            : event.case_id
              ? `Case ${shortId(event.case_id)}`
              : event.batch_id
                ? `Batch ${shortId(event.batch_id)}`
                : "System";
          const isCaseEvent = Boolean(event.case_id && onOpenCase);
          const isBatchEvent = Boolean(event.batch_id && onOpenBatch);
          const modelProcessingTime = formatModelProcessingTime(event.case);
          const openTarget = () => {
            if (isCaseEvent) onOpenCase?.(event.case_id ?? "");
            else if (isBatchEvent) onOpenBatch?.(event.batch_id ?? "");
          };
          const clickable = isCaseEvent || isBatchEvent;
          const rowContent = (
            <>
              <div className="data-row-main">
                <strong>{formatEventType(event.event_type)}</strong>
                <span>{targetLabel}</span>
                <p>{eventSummary(event)}</p>
              </div>
              <div className="data-row-meta">
                {event.case ? (
                  <Tag className={`tag-compact font-sans-3xs verdict-${statusTone(event.case.status)}`}>
                    {formatLabel(event.case.status)}
                  </Tag>
                ) : null}
                <time dateTime={event.created_at}>{formatDateTime(event.created_at)}</time>
                {modelProcessingTime ? (
                  <span className="audit-processing-time">{modelProcessingTime}</span>
                ) : null}
              </div>
            </>
          );

          if (clickable) {
            return (
              <button
                className="data-row data-row--button audit-row"
                key={event.id}
                type="button"
                onClick={openTarget}
              >
                {rowContent}
              </button>
            );
          }
          return (
            <article className="data-row audit-row" key={event.id}>
              {rowContent}
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function formatEventType(eventType: string): string {
  const labels: Record<string, string> = {
    batch_created: "Batch created",
    case_created: "Case created",
    human_decision_recorded: "Reviewer decision",
    label_image_replaced: "Label image replaced",
    sampled_review_selected: "Sampled for review",
    verification_completed: "Verification completed",
    verification_failed: "Verification failed",
    verification_queued: "Verification queued",
  };
  return labels[eventType] ?? formatLabel(eventType);
}

export function eventSummary(event: AuditEvent): string {
  const payload = event.payload ?? {};
  if (event.event_type === "human_decision_recorded") {
    const decision = typeof payload.decision === "string" ? formatLabel(payload.decision) : "Decision";
    const note = typeof payload.note === "string" && payload.note.trim() ? `: ${payload.note.trim()}` : "";
    return `${decision}${note}`;
  }
  if (event.event_type === "verification_completed") {
    const recommendation =
      typeof payload.recommendation === "string" ? payload.recommendation : "completed";
    const sampled = payload.sampled_review ? " and sampled for human review" : "";
    return `Machine recommendation: ${formatLabel(recommendation)}${sampled}`;
  }
  if (event.event_type === "label_image_replaced") {
    const imageKey = typeof payload.image_key === "string" ? formatLabel(payload.image_key) : "Label";
    const filename =
      typeof payload.filename === "string" && payload.filename ? ` from ${payload.filename}` : "";
    return `${imageKey} image replaced${filename}; verification queued`;
  }
  if (event.event_type === "batch_created") {
    const count = typeof payload.total_count === "number" ? payload.total_count : null;
    return count === null ? "Batch queued" : `${count} cases queued for verification`;
  }
  if (event.event_type === "sampled_review_selected") {
    const reason = typeof payload.reason === "string" ? payload.reason : "sampling policy";
    return `Selected by ${reason}`;
  }
  if (event.event_type === "verification_failed") {
    return typeof payload.error === "string" ? payload.error : "Verification worker reported an error";
  }
  if (event.case?.issue_summary) return event.case.issue_summary;
  return "Recorded for traceability";
}

function formatModelProcessingTime(caseInfo: AuditEvent["case"]): string | null {
  if (!caseInfo) return null;
  const providerMs = caseInfo.provider_latency_ms;
  return typeof providerMs === "number" ? `Model ${formatDuration(providerMs)}` : null;
}
