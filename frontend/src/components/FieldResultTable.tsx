import { Table, Tag } from "@trussworks/react-uswds";
import type { FieldResult } from "../api";
import { formatLabel, statusTone } from "../format";

type Props = {
  rows: FieldResult[];
};

export default function FieldResultTable({ rows }: Props) {
  if (rows.length === 0) {
    return <p className="empty-message">No extraction evidence recorded yet.</p>;
  }

  return (
    <Table
      bordered
      fullWidth
      caption="Field evidence"
      className="usa-table--compact field-evidence-table"
    >
      <thead>
        <tr>
          <th scope="col">Field</th>
          <th scope="col">Expected</th>
          <th scope="col">Extracted</th>
          <th scope="col">Verdict</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <th scope="row">
              {formatLabel(row.field_name)}
              <div className="font-sans-3xs text-base">{formatLabel(row.source_layer)}</div>
            </th>
            <td>{row.expected_value}</td>
            <td>{row.extracted_value ?? "Not found"}</td>
            <td>
              <Tag className={`tag-compact font-sans-3xs verdict-${statusTone(row.verdict)}`}>
                {formatLabel(row.verdict)}
              </Tag>
              <div className="font-sans-3xs text-base">{formatConfidence(row.confidence)}</div>
              {row.rationale ? <div className="font-sans-3xs margin-top-05">{row.rationale}</div> : null}
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

function formatConfidence(value: number | null) {
  return typeof value === "number" ? `${Math.round(value * 100)}% confidence` : "n/a";
}
