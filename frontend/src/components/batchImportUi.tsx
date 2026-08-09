import { Button } from "@trussworks/react-uswds";
import type { BatchImportSummary } from "../api";

export type BatchDetailKey = "rear" | "ignored" | "rejected";

export function BatchMetricButton({
  count,
  isOpen,
  label,
  onClick,
}: {
  count: number;
  isOpen: boolean;
  label: string;
  onClick: () => void;
}) {
  const disabled = count === 0;
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {disabled ? (
          <span>{count}</span>
        ) : (
          <Button
            unstyled
            aria-label={`${label}: ${count}`}
            aria-expanded={isOpen}
            className="batch-metric-button"
            onClick={onClick}
            type="button"
          >
            {count}
          </Button>
        )}
      </dd>
    </div>
  );
}

export function BatchDetailPanel({
  ignoredImages,
  inferredBackImages,
  openDetail,
  rejectedRows,
}: {
  ignoredImages: string[];
  inferredBackImages: BatchImportSummary["inferred_back_images"];
  openDetail: BatchDetailKey | null;
  rejectedRows: BatchImportSummary["rejected_rows"];
}) {
  if (openDetail === "ignored") {
    return (
      <section className="batch-detail-panel" aria-label="Ignored image files">
        <h4>Ignored files</h4>
        <ul>
          {ignoredImages.map((filename) => (
            <li key={filename}>{filename}</li>
          ))}
        </ul>
      </section>
    );
  }

  if (openDetail === "rejected") {
    return (
      <section className="batch-detail-panel" aria-label="Rejected manifest rows">
        <h4>Rejected rows</h4>
        <ul>
          {rejectedRows.map((item) => (
            <li key={`${item.row_number}-${item.filename}-${item.reason}`}>
              <strong>
                Row {item.row_number}
                {item.filename ? ` - ${item.filename}` : ""}
              </strong>
              <span>{item.reason}</span>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  if (openDetail === "rear") {
    return (
      <section className="batch-detail-panel" aria-label="Attached rear labels">
        <h4>Attached rear labels</h4>
        <ul>
          {inferredBackImages.map((item) => (
            <li key={`${item.filename}-${item.back_filename}`}>
              <strong>{item.filename}</strong>
              <span>{item.back_filename}</span>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return null;
}
