/**
 * ConformationScoreCard Component
 *
 * One conformation region as a ledger row (Equoria-mz0at.7):
 * - Region name, with its description on hover or keyboard focus
 * - Quality word, in its rating color
 * - Numeric score (XX/100) and a meter, since conformation has a real maximum
 * - Breed comparison indicator (optional)
 *
 * Story 3-5: Conformation Scoring UI - Task 2
 */

import { useEffect, useId, useState } from 'react';
import { Info } from 'lucide-react';
import {
  getQualityRating,
  formatScore,
  getBreedComparison,
  getRegionDescription,
  getRegionDisplayName,
} from '@/lib/utils/conformation-utils';
import '@/styles/horsePage.css';
import '@/styles/horseBody.css';

export interface ConformationScoreCardProps {
  region: string;
  score: number;
  breedAverage?: number;
  showComparison?: boolean;
  onRegionClick?: (_region: string) => void;
  className?: string;
}

const comparisonTone: Record<string, string> = {
  'Above Average': 'horse-page-tone--good',
  'Below Average': 'horse-page-tone--danger',
};

const ConformationScoreCard = ({
  region,
  score,
  breedAverage,
  showComparison = false,
  onRegionClick,
  className = '',
}: ConformationScoreCardProps) => {
  const tipId = useId();
  // The description shows on hover or focus (CSS). Escape dismisses it without
  // moving either (WCAG 1.4.13), until the pointer or focus comes back.
  const [tipInUse, setTipInUse] = useState(false);
  const [tipDismissed, setTipDismissed] = useState(false);
  useEffect(() => {
    if (!tipInUse) return undefined;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTipDismissed(true);
    };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [tipInUse]);
  const showTipAgain = () => {
    setTipInUse(true);
    setTipDismissed(false);
  };
  const releaseTip = () => setTipInUse(false);
  const qualityRating = getQualityRating(score);
  const ratingClass = `horse-body-rating--${qualityRating.label.toLowerCase().replace(' ', '-')}`;
  const displayName = getRegionDisplayName(region);
  const description = getRegionDescription(region);

  // Only show comparison if enabled and breed average is provided
  const shouldShowComparison = showComparison && breedAverage !== undefined;
  const comparison = shouldShowComparison ? getBreedComparison(score, breedAverage!) : null;

  const handleClick = () => {
    if (onRegionClick) {
      onRegionClick(region);
    }
  };

  // When interactive, render as a native <button> for correct WCAG semantics and
  // built-in keyboard/focus handling. Fall back to a plain <div> when read-only.
  // A button may not hold another button or a heading, so those differ too.
  const Tag = onRegionClick ? 'button' : 'div';
  const Name = onRegionClick ? 'span' : 'h4';
  const infoIcon = <Info className="horse-body-info__icon" aria-hidden="true" />;

  return (
    <Tag
      type={onRegionClick ? 'button' : undefined}
      className={[
        'horse-page-ledger__row',
        'horse-body-row',
        onRegionClick ? 'horse-body-row--interactive' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={handleClick}
      onFocus={showTipAgain}
      onBlur={releaseTip}
      aria-label={`${displayName} conformation score: ${formatScore(score)}, ${qualityRating.label}`}
      data-testid={`conformation-score-card-${region}`}
    >
      <span className="horse-body-name">
        <Name className="horse-body-name__words">{displayName}</Name>
        <span className="horse-body-info" onMouseEnter={showTipAgain} onMouseLeave={releaseTip}>
          {onRegionClick ? (
            <span className="horse-body-info__button">{infoIcon}</span>
          ) : (
            <button
              type="button"
              className="horse-body-info__button"
              aria-label={`About ${displayName}`}
              aria-describedby={tipId}
            >
              {infoIcon}
            </button>
          )}
          <span className="horse-body-tip" role="tooltip" id={tipId} hidden={tipDismissed}>
            {description}
          </span>
        </span>
      </span>

      <span className={`horse-body-word ${ratingClass}`} data-testid={`quality-badge-${region}`}>
        {qualityRating.label}
      </span>

      <span
        className="horse-page-ledger__value horse-body-score"
        data-testid={`score-display-${region}`}
      >
        <span className="horse-body-score__number">{Math.round(score)}</span>
        <span className="horse-body-score__scale">/100</span>
      </span>

      <span className="horse-page-ledger__detail horse-page-meter horse-body-meter">
        <span
          className={`horse-page-meter__fill horse-body-meter__fill ${ratingClass}`}
          style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
          role="progressbar"
          aria-valuenow={score}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${displayName} score progress`}
        />
      </span>

      {/* Breed Comparison (Optional) */}
      {shouldShowComparison && comparison && (
        <span
          className={`horse-body-compare ${comparisonTone[comparison.label] ?? 'horse-body-compare--level'}`}
          data-testid={`breed-comparison-${region}`}
        >
          <span aria-hidden="true">{comparison.icon}</span>
          <span>
            {comparison.label}
            {comparison.difference !== 0 &&
              ` (${comparison.difference > 0 ? '+' : ''}${comparison.difference.toFixed(1)})`}
          </span>
        </span>
      )}

      {/* Breed Average Display (when not showing comparison) */}
      {!shouldShowComparison && breedAverage !== undefined && (
        <span
          className="horse-body-compare horse-body-compare--level"
          data-testid={`breed-average-${region}`}
        >
          Breed avg: {formatScore(breedAverage)}
        </span>
      )}
    </Tag>
  );
};

export default ConformationScoreCard;
