import { Icon, InputGroup, InputPrefix, Label, Tag, TextInput } from "@trussworks/react-uswds";
import { useMemo, useState } from "react";
import type { CaseSummary } from "../api";
import { formatLabel, statusTone } from "../format";

type Props = {
  cases: CaseSummary[];
  statusFilter: string | null;
  selectedCaseId: string | null;
  onSelect: (caseId: string) => void;
};

export default function ReviewQueue({
  cases,
  statusFilter,
  selectedCaseId,
  onSelect,
}: Props) {
  const [query, setQuery] = useState("");
  const visibleCases = useMemo(
    () => filterCases(cases, statusFilter, query),
    [cases, statusFilter, query],
  );

  return (
    <aside className="queue-pane" aria-label="Label review queue">
      <div className="queue-header">
        <h1 className="font-sans-md margin-top-0 margin-bottom-1">Label Review Queue</h1>
        <Label htmlFor="queue-search" className="font-sans-xs">
          Search cases
        </Label>
        <InputGroup className="queue-search">
          <InputPrefix>
            <Icon.Search aria-hidden size={3} />
          </InputPrefix>
          <TextInput
            id="queue-search"
            name="queue-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </InputGroup>
      </div>
      <div className="case-list">
        {visibleCases.length === 0 ? (
          <div className="empty-message font-sans-xs">No matching cases.</div>
        ) : null}
        {visibleCases.map((item) => (
          <button
            className={`case-row ${item.id === selectedCaseId ? "is-selected" : ""}`}
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
          >
            <span className={`case-icon case-icon--${statusTone(item.status)}`} aria-hidden>
              {iconForStatus(item.status)}
            </span>
            <span className="case-main font-sans-xs">
              <strong>{item.application_fields.brand_name}</strong>
              <span className="font-sans-2xs">{item.application_fields.class_type}</span>
            </span>
            <span className="case-issue font-sans-3xs">{item.issue_summary}</span>
            <span className="case-status">
              <Tag className={`tag-compact font-sans-3xs verdict-${statusTone(item.status)}`}>
                {formatLabel(item.status)}
              </Tag>
            </span>
          </button>
        ))}
      </div>
    </aside>
  );
}

export function filterCases(cases: CaseSummary[], statusFilter: string | null, query: string) {
  const normalizedQuery = query.trim().toLowerCase();

  return cases.filter((item) => {
    if (statusFilter && item.status !== statusFilter) return false;
    if (!normalizedQuery) return true;

    const fieldValues = Object.values(item.application_fields).join(" ");
    return `${item.id} ${item.status} ${item.current_recommendation ?? ""} ${item.issue_summary} ${fieldValues}`
      .toLowerCase()
      .includes(normalizedQuery);
  });
}

function iconForStatus(status: string) {
  const tone = statusTone(status);
  if (tone === "fail") return <Icon.Error size={3} aria-hidden />;
  if (tone === "pass") return <Icon.CheckCircle size={3} aria-hidden />;
  return <Icon.Schedule size={3} aria-hidden />;
}
