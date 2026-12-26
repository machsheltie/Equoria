/**
 * The way back to a horse's page, the same words everywhere (Equoria-hxt2t). Owner ruling
 * 2026-12-25 (chat-1225-back-to-horse): "I should have the option to return to the horses
 * page." An option: nothing moves the player.
 */

import React from 'react';
import { Link } from 'react-router';
import type { HorseToReturnTo } from '@/hooks/useCameFromHorse';
import '@/styles/returningStaff.css';

const BackToHorse: React.FC<{ horse: HorseToReturnTo }> = ({ horse }) => (
  <Link to={`/horses/${horse.id}`} className="back-to-horse">
    Back to {horse.name ?? 'the horse'}
  </Link>
);

export default BackToHorse;
