import { Alert, Button, ButtonGroup, Label, Tag, Textarea } from "@trussworks/react-uswds";
import { Fragment, useEffect, useState } from "react";
import {
  fetchCase,
  queueVerification,
  recordDecision,
  replaceCaseImage,
  type CaseDetailResponse,
} from "../api";
import {
  caseDisplayIdentifier,
  formatDateTime,
  formatDuration,
  formatLabel,
  formatTopBadge,
  isVerificationActive,
  statusTone,
} from "../format";
import { eventSummary, formatEventType } from "./AuditHistory";
import FieldResultTable from "./FieldResultTable";
import LabelImageViewer from "./LabelImageViewer";

type Props = {
  caseId: string | null;
  onDecisionRecorded: () => void;
  reviewTokenRequired: boolean;
  uploadNotice?: string | null;
};

const APPLICATION_FIELD_ROWS = [
  ["brand_name", "Brand"],
  ["class_type", "Class/type"],
  ["alcohol_content", "Alcohol"],
  ["net_contents", "Net contents"],
  ["cola_id", "COLA ID"],
  ["fanciful_name", "Fanciful name"],
  ["serial_number", "Serial number"],
  ["source_of_product", "Source"],
  ["formula", "Formula"],
  ["grape_varietals", "Grape varietals"],
  ["wine_appellation", "Wine appellation"],
  ["applicant_name_address", "Applicant"],
  ["producer", "Producer"],
  ["country_of_origin", "Country"],
] as const;

export default function CaseDetail({
  caseId,
  onDecisionRecorded,
  reviewTokenRequired,
  uploadNotice,
}: Props) {
  const [detail, setDetail] = useState<CaseDetailResponse | null>(null);
  const [note, setNote] = useState("");
  const [reviewerToken, setReviewerToken] = useState(
    () => window.localStorage.getItem("labelReviewerToken") ?? "",
  );
  const [error, setError] = useState<string | null>(null);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [imageReplaceError, setImageReplaceError] = useState<string | null>(null);
  const [isSubmittingDecision, setIsSubmittingDecision] = useState(false);

  useEffect(() => {
    if (!caseId) return;
    setError(null);
    setDetail(null);
    fetchCase(caseId).then(setDetail).catch((err: Error) => setError(err.message));
  }, [caseId]);

  useEffect(() => {
    window.localStorage.setItem("labelReviewerToken", reviewerToken);
  }, [reviewerToken]);

  useEffect(() => {
    if (!detail || !isVerificationActive(detail.status)) return;
    const timer = window.setTimeout(async () => {
      try {
        const refreshed = await fetchCase(detail.id);
        setDetail(refreshed);
        onDecisionRecorded();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to refresh case");
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [detail?.id, detail?.status, onDecisionRecorded]);

  if (!caseId) {
    return <section className="detail-pane empty-state">Select a case to review.</section>;
  }

  if (error) {
    return <section className="detail-pane empty-state">{error}</section>;
  }

  if (!detail) {
    return <section className="detail-pane empty-state">Loading case...</section>;
  }

  async function refresh() {
    if (!detail) return;
    const refreshed = await fetchCase(detail.id);
    setDetail(refreshed);
    onDecisionRecorded();
  }

  async function decide(decision: string) {
    if (!detail) return;
    setDecisionError(null);
    setIsSubmittingDecision(true);
    try {
      await recordDecision(detail.id, decision, note, reviewerToken.trim() || undefined);
      setNote("");
      await refresh();
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : "Unable to record decision");
    } finally {
      setIsSubmittingDecision(false);
    }
  }

  async function reprocess() {
    if (!detail) return;
    await queueVerification(detail.id);
    setDetail({
      ...detail,
      status: "queued",
      current_recommendation: null,
      tier_events: [],
      field_results: [],
      provider_usage: [],
    });
    onDecisionRecorded();
  }

  async function replaceActiveImage(imageKey: string, file: File) {
    if (!detail) return;
    setImageReplaceError(null);
    try {
      const updated = await replaceCaseImage(
        detail.id,
        imageKey,
        file,
        reviewerToken.trim() || undefined,
      );
      setDetail(updated);
      onDecisionRecorded();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to replace label image";
      setImageReplaceError(message);
      throw err;
    }
  }

  const displayedStatus = displayStatusForCase(detail);
  const shouldShowReviewerToken = reviewTokenRequired || decisionError === "Review token required";
  const applicationRows = APPLICATION_FIELD_ROWS.map(([fieldName, label]) => ({
    fieldName,
    label,
    value: detail.application_fields[fieldName],
  })).filter((row) => row.value);
  const modelProcessingMs = totalProviderLatencyMs(detail);

  return (
    <section className="detail-pane">
      <header className="detail-header display-flex flex-justify flex-align-start flex-wrap">
        <div>
          <h2 className="font-sans-lg margin-top-0 margin-bottom-05">
            {detail.application_fields.brand_name}
          </h2>
          <p className="margin-top-0 font-sans-xs text-base">
            {caseDisplayIdentifier(detail)} · {detail.application_fields.class_type}
          </p>
        </div>
        <div className="header-actions display-flex flex-align-center">
          <Tag className={`tag-compact font-sans-3xs verdict-${statusTone(displayedStatus)} margin-right-1`}>
            {formatTopBadge(displayedStatus)}
          </Tag>
          <Button
            type="button"
            outline
            disabled={isVerificationActive(detail.status)}
            onClick={() => void reprocess()}
          >
            Reprocess
          </Button>
        </div>
      </header>
      {uploadNotice ? (
        <Alert type="info" slim headingLevel="h3" className="margin-bottom-2">
          {uploadNotice}
        </Alert>
      ) : null}
      <div className="detail-grid">
        <div className="review-media-stack">
          <LabelImageViewer
            imageUrl={detail.image_url}
            images={detail.image_assets}
            onReplaceImage={replaceActiveImage}
            replaceDisabled={detail.status === "processing"}
            scanning={isVerificationActive(detail.status)}
          />
          {imageReplaceError ? (
            <Alert type="error" slim headingLevel="h3" className="margin-top-1">
              {imageReplaceError}
            </Alert>
          ) : null}
          <section className="verification-trail margin-top-2">
            <h3 className="font-sans-md margin-top-0">Verification Trail</h3>
            {modelProcessingMs > 0 ? (
              <p className="verification-model-time font-sans-xs">
                Model {formatDuration(modelProcessingMs)}
              </p>
            ) : null}
            <ol className="usa-list font-sans-xs">
              {detail.tier_events.length === 0 ? (
                <li>No verification layers have run yet.</li>
              ) : (
                detail.tier_events.map((event) => (
                  <li key={event.id}>
                    <strong>{formatLabel(event.layer)}</strong>{" "}
                    <Tag className={`tag-compact font-sans-3xs verdict-${statusTone(event.decision)}`}>
                      {formatLabel(event.decision)}
                    </Tag>{" "}
                    <span className="text-base font-sans-3xs">
                      {formatConfidence(event.confidence)}
                    </span>
                    <p className="margin-top-05 margin-bottom-1">{event.rationale}</p>
                  </li>
                ))
              )}
            </ol>
          </section>
        </div>
        <section className="review-side-panel">
          <div className="application-fields">
            <h3 className="font-sans-md margin-top-0">Application</h3>
            <dl className="font-sans-sm">
              {applicationRows.map((row) => (
                <Fragment key={row.fieldName}>
                  <dt>{row.label}</dt>
                  <dd>{row.value}</dd>
                </Fragment>
              ))}
              <dt>Status</dt>
              <dd>
                <Tag className={`tag-compact font-sans-3xs verdict-${statusTone(detail.status)}`}>
                  {formatLabel(detail.status)}
                </Tag>
              </dd>
            </dl>
          </div>
          <form className="decision-form" onSubmit={(event) => event.preventDefault()}>
            <Label htmlFor="decision-note">Decision note</Label>
            <Textarea
              id="decision-note"
              name="decision-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              disabled={isSubmittingDecision}
              rows={3}
            />
            {shouldShowReviewerToken ? (
              <>
                <Label htmlFor="reviewer-token">Reviewer token</Label>
                <input
                  className="usa-input"
                  id="reviewer-token"
                  name="reviewer-token"
                  type="password"
                  autoComplete="off"
                  value={reviewerToken}
                  onChange={(event) => setReviewerToken(event.target.value)}
                />
              </>
            ) : null}
            {decisionError ? (
              <Alert type="error" slim headingLevel="h4" className="margin-y-1">
                {decisionError}
              </Alert>
            ) : null}
            <ButtonGroup className="margin-top-2">
              <Button
                type="button"
                disabled={isSubmittingDecision}
                onClick={() => void decide("approved")}
              >
                Approve
              </Button>
              <Button
                type="button"
                secondary
                disabled={isSubmittingDecision}
                onClick={() => void decide("rejected")}
              >
                Reject
              </Button>
              <Button
                type="button"
                outline
                disabled={isSubmittingDecision}
                onClick={() => void decide("override_approved")}
              >
                Override
              </Button>
            </ButtonGroup>
          </form>
          <section className="case-activity">
            <details open>
              <summary className="font-sans-sm">
                <span>Activity</span> <strong>{detail.audit_events.length}</strong>
              </summary>
              <div className="case-activity-list font-sans-xs">
                {detail.audit_events.length === 0 ? (
                  <p>No activity recorded yet.</p>
                ) : (
                  detail.audit_events.map((event) => (
                    <article className="case-activity-row" key={event.id}>
                      <strong>{formatEventType(event.event_type)}</strong>
                      <span>{eventSummary(event)}</span>
                      <time>{formatDateTime(event.created_at)}</time>
                    </article>
                  ))
                )}
              </div>
            </details>
          </section>
        </section>
      </div>
      <section className="field-evidence-section margin-top-3">
        <h3 className="font-sans-md margin-top-0">Field Evidence</h3>
        <FieldResultTable rows={detail.field_results} />
      </section>
    </section>
  );
}

function formatConfidence(value: number | null) {
  return typeof value === "number" ? `${Math.round(value * 100)}%` : "n/a";
}

function displayStatusForCase(detail: CaseDetailResponse): string {
  if (isVerificationActive(detail.status)) return detail.status;
  if (detail.final_decision) return detail.status;
  if (
    detail.status === "approved" ||
    detail.status === "rejected" ||
    detail.status === "better_image_requested"
  ) {
    return detail.status;
  }
  return detail.current_recommendation ?? detail.status;
}

function totalProviderLatencyMs(detail: CaseDetailResponse): number {
  return detail.provider_usage.reduce((total, usage) => {
    const latency = usage.latency_ms;
    return total + (typeof latency === "number" ? latency : 0);
  }, 0);
}
