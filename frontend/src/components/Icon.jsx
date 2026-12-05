import { ICONS } from '../icons.js';

/** Inline SVG from the local icon set (static strings bundled at build time, never user input). */
export default function Icon({ n }) {
  return <span className="ico" dangerouslySetInnerHTML={{ __html: ICONS[n] }} />;
}
