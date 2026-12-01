import type { Key, ReactNode } from "react";
import type { ContainerVariant } from "../containerVariant";
import "./GlassTable.css";

export interface GlassTableColumn<Row> {
  key: string;
  label: string;
  render: (row: Row) => ReactNode;
}

interface GlassTableProps<Row> {
  label: string;
  variant?: ContainerVariant;
  columns: GlassTableColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row) => Key;
  controls?: ReactNode;
  footer?: ReactNode;
  empty?: ReactNode;
}

export function GlassTable<Row>({
  label,
  variant = "container_compact_6xl",
  columns,
  rows,
  rowKey,
  controls,
  footer,
  empty,
}: GlassTableProps<Row>) {
  return (
    <section className={`glass container ${variant} audit-panel`}>
      {controls && (
        <header className="container__header audit-panel__header">
          {controls}
        </header>
      )}
      {/* The table scroll region needs a keyboard tab stop. */}
      <div
        className="audit-panel__body container-scroll-viewport custom-scrollbar scrollbar-inline-start"
        tabIndex={rows.length ? 0 : undefined}
        role="region"
        aria-label={label}
      >
        {rows.length ? (
          <div className="audit-panel__scroll-content">
            <table className="audit-table" aria-label={label}>
              <thead>
                <tr>
                  {columns.map((column) => (
                    <th key={column.key} scope="col">
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={rowKey(row)}>
                    {columns.map((column) => (
                      <td key={column.key}>{column.render(row)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          empty
        )}
      </div>
      {footer && (
        <footer className="container__footer audit-panel__footer">
          {footer}
        </footer>
      )}
    </section>
  );
}
