/**
 * The Friends view for a player with no friends yet (Equoria-korit.3, owner ruling Q-DESK-883):
 * how to be ranked together, in place of a board of one.
 */
import { Link } from 'react-router';
import './FriendsBoard.css';

export default function FriendsInvitation() {
  return (
    <section className="friends-invitation" aria-label="Friends leaderboard">
      <img
        className="friends-invitation__horse"
        src="/images/leaderboard/friends-horse.webp"
        alt=""
        width={190}
        height={165}
      />
      <p className="friends-invitation__words">
        Add a friend and you will be ranked here together.
      </p>
      <Link to="/players" className="friends-invitation__link">
        Find a player
      </Link>
    </section>
  );
}
