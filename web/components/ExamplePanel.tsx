/**
 * A clearly labelled panel of made-up numbers, shown beside a real zero so a visitor can see what a
 * number will look like. Never mixed into real figures; the dashed frame and the tag mark it out.
 */
export default function ExamplePanel({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <aside className="example-panel" aria-label={`Example, not real: ${title}`}>
      <p className="example-panel-head"><span className="tag">Example</span> {title}</p>
      {children}
      <p className="muted small">{note ?? 'Made-up numbers that show how this will look once people take part. Not real activity.'}</p>
    </aside>
  );
}

/** "All of Base (not Tropa Club users)": the label on every Base-wide number. */
export function BaseWide({ className }: { className?: string }) {
  return <span className={`base-wide${className ? ` ${className}` : ''}`}>All of Base (not Tropa Club users)</span>;
}
