import { Alert, Button, Icon, Tag } from "@trussworks/react-uswds";
import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchBatches, type BatchImportSummary, type BatchSummary } from "../api";
import { formatDateTime, formatLabel, statusTone } from "../format";
import { BatchDetailPanel, BatchMetricButton, type BatchDetailKey } from "./batchImportUi";

type Props = {
  highlightedBatchId?: string | null;
  onHighlightedBatchComplete?: (batchId: string) => void;
  onReviewBatch?: (batchId: string) => void;
  refreshKey?: number;
};

const ACTIVE_BATCH_STATUSES = new Set(["queued", "processing"]);

export default function BatchMonitor({
  highlightedBatchId,
  onHighlightedBatchComplete,
  onReviewBatch,
  refreshKey = 0,
}: Props) {
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [expandedBatchId, setExpandedBatchId] = useState<string | null>(null);

  const hasActiveBatch = batches.some((batch) => isActiveBatch(batch));
  const featuredBatch = useMemo(
    () =>
      batches.find((batch) => batch.id === highlightedBatchId) ??
      batches.find((batch) => isActiveBatch(batch)) ??
      batches[0] ??
      null,
    [batches, highlightedBatchId],
  );
  const displayedBatches = useMemo(
    () => batches.filter((batch) => batch.id !== featuredBatch?.id),
    [batches, featuredBatch?.id],
  );

  const refresh = useCallback(async (showBusy = false) => {
    if (showBusy) setIsRefreshing(true);
    setRefreshError(null);
    try {
      const response = await fetchBatches();
      setBatches(response.items);
      setLastUpdatedAt(new Date().toISOString());
    } catch {
      setRefreshError("Batch progress could not be refreshed.");
    } finally {
      if (showBusy) setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (highlightedBatchId) setExpandedBatchId(highlightedBatchId);
  }, [highlightedBatchId]);

  useEffect(() => {
    void refresh();
  }, [refresh, refreshKey]);

  useEffect(() => {
    const intervalMs = hasActiveBatch ? 3000 : 10000;
    const intervalId = window.setInterval(() => {
      void refresh();
    }, intervalMs);
    return () => window.clearInterval(intervalId);
  }, [hasActiveBatch, refresh]);

  useEffect(() => {
    if (
      highlightedBatchId &&
      featuredBatch?.id === highlightedBatchId &&
      featuredBatch.status === "completed"
    ) {
      onHighlightedBatchComplete?.(highlightedBatchId);
    }
  }, [featuredBatch, highlightedBatchId, onHighlightedBatchComplete]);

  return (
    <section className="tool-pane">
      <header className="tool-header row-header">
        <div className="tool-header-copy">
          <h2 className="font-sans-lg margin-top-0 margin-bottom-05">Batches</h2>
          <p className="margin-0 font-sans-xs text-base">
            {batches.length} batch uploads
            {hasActiveBatch ? " — auto-refreshing active work" : ""}
          </p>
        </div>
        <div className="pane-controls">
          {refreshError ? (
            <Alert type="error" slim headingLevel="h4" className="margin-0">
              {refreshError}
            </Alert>
          ) : lastUpdatedAt ? (
            <span className="refresh-status" aria-live="polite">
              Updated {formatDateTime(lastUpdatedAt)}
            </span>
          ) : null}
          <Button
            type="button"
            outline
            className={`refresh-button font-sans-2xs${isRefreshing ? " is-loading" : ""}`}
            disabled={isRefreshing}
            onClick={() => void refresh(true)}
          >
            <Icon.Autorenew
              aria-hidden
              size={3}
              className={isRefreshing ? "refresh-spin" : undefined}
            />
            <span>{isRefreshing ? "Refreshing..." : "Refresh progress"}</span>
          </Button>
        </div>
      </header>
      {featuredBatch ? (
        <BatchProgressCallout batch={featuredBatch} onReviewBatch={onReviewBatch} />
      ) : null}
      <div className="batch-list">
        {batches.length === 0 ? (
          <div className="empty-message">No batch uploads recorded yet.</div>
        ) : null}
        {displayedBatches.map((batch) => (
          <BatchProgressRow
            batch={batch}
            isExpanded={expandedBatchId === batch.id}
            isHighlighted={batch.id === highlightedBatchId}
            key={batch.id}
            onToggle={() =>
              setExpandedBatchId((current) => (current === batch.id ? null : batch.id))
            }
          />
        ))}
      </div>
    </section>
  );
}

function BatchProgressCallout({
  batch,
  onReviewBatch,
}: {
  batch: BatchSummary;
  onReviewBatch?: (batchId: string) => void;
}) {
  const isActive = isActiveBatch(batch);
  const isComplete = batch.status === "completed";
  return (
    <div className="status-callout batch-progress-callout" data-status={batch.status}>
      <div className="batch-progress-callout__header">
        <span>{isActive ? "Processing batch" : isComplete ? "Batch complete" : "Batch issue"}</span>
        <strong>{formatProgressPercent(batch)}%</strong>
      </div>
      <progress
        aria-label={`${batchDisplayName(batch)} progress`}
        value={batch.processed_count}
        max={Math.max(batch.total_count, 1)}
      />
      <p>
        {batchDisplayName(batch)} - {batchProgressText(batch)}. Source file: {batch.filename}.
        {isActive
          ? " The worker is verifying these cases in the background."
          : isComplete
            ? " Automatic verification has finished."
            : " This batch needs attention."}
      </p>
      {isComplete && onReviewBatch ? (
        <Button
          type="button"
          className="batch-review-button"
          onClick={() => onReviewBatch(batch.id)}
        >
          Go to review
        </Button>
      ) : null}
    </div>
  );
}

function BatchProgressRow({
  batch,
  isExpanded,
  isHighlighted,
  onToggle,
}: {
  batch: BatchSummary;
  isExpanded: boolean;
  isHighlighted: boolean;
  onToggle: () => void;
}) {
  const importSummary = batch.import_summary ?? null;
  return (
    <article
      className={`data-row batch-row ${isHighlighted ? "is-highlighted" : ""}`}
      data-status={batch.status}
    >
      <div className="data-row-main batch-row-main">
        <strong>{batchDisplayName(batch)}</strong>
        {importSummary ? (
          <span>{batchImportSummaryText(importSummary)}</span>
        ) : (
          <span>Import details unavailable for this batch</span>
        )}
      </div>
      <Tag className={`tag-compact batch-row-status font-sans-3xs verdict-${statusTone(batch.status)}`}>
        {formatLabel(batch.status)}
      </Tag>
      <progress
        aria-label={`${batchDisplayName(batch)} progress`}
        value={batch.processed_count}
        max={Math.max(batch.total_count, 1)}
      />
      <small className="batch-row-progress">{batchProgressText(batch)}</small>
      <div className="data-row-meta batch-row-meta">
        <small className="batch-row-source">Source file: {batch.filename}</small>
        {importSummary ? (
          <Button
            type="button"
            outline
            className="batch-details-toggle font-sans-3xs"
            aria-expanded={isExpanded}
            onClick={onToggle}
          >
            {isExpanded ? "Hide details" : "Details"}
          </Button>
        ) : null}
      </div>
      {batch.error ? <p className="batch-row-error">{batch.error}</p> : null}
      {importSummary && isExpanded ? <BatchImportDetails summary={importSummary} /> : null}
    </article>
  );
}

function BatchImportDetails({ summary }: { summary: BatchImportSummary }) {
  const [openDetail, setOpenDetail] = useState<BatchDetailKey | null>(null);
  const ignoredImages = summary.ignored_images ?? [];
  const rejectedRows = summary.rejected_rows ?? [];
  const inferredBackImages = summary.inferred_back_images ?? [];
  const hasDetails =
    ignoredImages.length > 0 || rejectedRows.length > 0 || inferredBackImages.length > 0;

  function toggleDetail(detail: BatchDetailKey) {
    setOpenDetail((current) => (current === detail ? null : detail));
  }

  return (
    <div className="batch-import-detail">
      <dl className="batch-import-metrics">
        <div>
          <dt>Selected</dt>
          <dd>{summary.selected_image_count}</dd>
        </div>
        <div>
          <dt>Used images</dt>
          <dd>{summary.accepted_image_count}</dd>
        </div>
        <BatchMetricButton
          count={inferredBackImages.length}
          isOpen={openDetail === "rear"}
          label="Rear labels"
          onClick={() => toggleDetail("rear")}
        />
        <BatchMetricButton
          count={ignoredImages.length}
          isOpen={openDetail === "ignored"}
          label="Ignored"
          onClick={() => toggleDetail("ignored")}
        />
        <BatchMetricButton
          count={rejectedRows.length}
          isOpen={openDetail === "rejected"}
          label="Rejected"
          onClick={() => toggleDetail("rejected")}
        />
      </dl>
      <p>
        Ignored files were selected for upload but not used by an accepted case. Files from
        rejected manifest rows are also ignored.
      </p>
      {hasDetails ? (
        <BatchDetailPanel
          ignoredImages={ignoredImages}
          inferredBackImages={inferredBackImages}
          openDetail={openDetail}
          rejectedRows={rejectedRows}
        />
      ) : null}
    </div>
  );
}

function batchDisplayName(batch: BatchSummary): string {
  const caseLabel = batch.total_count === 1 ? "case" : "cases";
  return `Batch ${formatDateTime(batch.created_at)} - ${batch.total_count} ${caseLabel}`;
}

function batchProgressText(batch: BatchSummary): string {
  return `${batch.processed_count} of ${batch.total_count} cases processed`;
}

function batchImportSummaryText(summary: BatchImportSummary): string {
  const ignoredCount = summary.ignored_images.length;
  const rejectedCount = summary.rejected_rows.length;
  const rearCount = summary.inferred_back_images.length;
  const parts = [
    `${summary.selected_image_count} selected`,
    `${summary.accepted_image_count} used`,
  ];
  if (ignoredCount > 0) parts.push(`${ignoredCount} ignored`);
  if (rejectedCount > 0) parts.push(`${rejectedCount} rejected rows`);
  if (rearCount > 0) parts.push(`${rearCount} rear attached`);
  return parts.join(" · ");
}

function formatProgressPercent(batch: BatchSummary): number {
  if (batch.total_count <= 0) return 0;
  return Math.min(100, Math.round((batch.processed_count / batch.total_count) * 100));
}

function isActiveBatch(batch: BatchSummary): boolean {
  return ACTIVE_BATCH_STATUSES.has(batch.status);
}
