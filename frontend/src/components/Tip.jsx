/**
 * A short explanation that appears above a control on hover or keyboard focus.
 * The control should point at it with aria-describedby={id} so screen readers read it too.
 */
export default function Tip({ id, title, children, control, hidden = false }) {
  return (
    <span className="tip-wrap">
      {control}
      {!hidden && (
        <span className="tip" role="tooltip" id={id}>
          <b>{title}</b>
          <span>{children}</span>
        </span>
      )}
    </span>
  );
}
