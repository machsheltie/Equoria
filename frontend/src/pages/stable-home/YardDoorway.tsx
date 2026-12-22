/**
 * The lit barn door: the way into the Horse Roster (Equoria-7ho8q.5). The whole
 * doorway and its step are one link, with its two words on the dark step.
 */
import { Link } from 'react-router';

export function YardDoorway() {
  return (
    <Link to="/stable" className="yard-door yard-place--door">
      <span className="yard-door__glow" aria-hidden="true" />
      <span className="yard-door__sparks" aria-hidden="true" />
      <span className="yard-door__step">
        <span className="yard-door__words">View Horses</span>
      </span>
    </Link>
  );
}
