/**
 * ConformationTab Component
 *
 * Main component for displaying horse conformation scores:
 * - 8 region score cards (Head, Neck, Shoulders, Back, Hindquarters, Legs, Hooves, Topline)
 *   — no Overall card and no percentile tile (owner request 2026-10-29, Equoria-oxbda)
 * - Breed comparison toggle
 * - A ledger of rows, two columns from 768 px (Equoria-mz0at.7)
 * - Loading and error states
 *
 * Story 3-5: Conformation Scoring UI - Task 5
 */

import { userMessageFor } from '@/lib/http/userMessage';
import { useState } from 'react';
import { AlertCircle, Info } from 'lucide-react';
import ConformationScoreCard from './ConformationScoreCard';
import { useHorseConformation, useBreedAverages } from '@/hooks/api/useConformation';
import { useHorseVisitData } from '@/pages/horse-detail/horseVisitContext';
import '@/styles/horsePage.css';
import '@/styles/horseBody.css';

export interface ConformationTabProps {
  horseId: number;
  breedId?: number;
}

const ConformationTab = ({ horseId, breedId }: ConformationTabProps) => {
  const [showComparison, setShowComparison] = useState(true);
  // Visitor mode (q205): the scores come from the visit; the owner-only reads
  // stay idle (an empty id disables them).
  const visit = useHorseVisitData();

  const {
    data: ownConformation,
    isLoading: ownConformationLoading,
    error: ownConformationError,
    refetch: refetchConformation,
  } = useHorseConformation(visit ? '' : horseId);
  const conformation = visit ? visit.conformation : ownConformation;
  const conformationLoading = !visit && ownConformationLoading;
  const conformationError = visit ? null : ownConformationError;

  const {
    data: breedData,
    isLoading: breedLoading,
    error: breedError,
  } = useBreedAverages(breedId || 0);

  // Loading state
  if (conformationLoading || (showComparison && breedId && breedLoading)) {
    return (
      <div className="horse-body" data-testid="conformation-loading">
        <p className="horse-page-loading" role="status">
          Loading conformation scores...
        </p>
      </div>
    );
  }

  // Error state
  if (conformationError) {
    return (
      <div
        className="horse-body horse-page-notice horse-page-notice--danger"
        data-testid="conformation-error"
      >
        <AlertCircle className="horse-page-notice__mark" aria-hidden="true" />
        <div className="horse-page-notice__body">
          <p className="horse-page-notice__title">Error Loading Conformation Data</p>
          <p>{userMessageFor(conformationError).message}</p>
          <div className="horse-page-actions">
            <button
              type="button"
              onClick={() => refetchConformation()}
              className="horse-page-button horse-page-button--quiet"
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  // No data state
  if (!conformation) {
    return (
      <div className="horse-body" data-testid="conformation-no-data">
        <p className="horse-page-quiet">No conformation data available for this horse.</p>
      </div>
    );
  }

  const regions = [
    { key: 'head', label: 'Head', score: conformation.head },
    { key: 'neck', label: 'Neck', score: conformation.neck },
    { key: 'shoulders', label: 'Shoulders', score: conformation.shoulders },
    { key: 'back', label: 'Back', score: conformation.back },
    { key: 'hindquarters', label: 'Hindquarters', score: conformation.hindquarters },
    { key: 'legs', label: 'Legs', score: conformation.legs },
    { key: 'hooves', label: 'Hooves', score: conformation.hooves },
    { key: 'topline', label: 'Topline', score: conformation.topline },
  ];

  const canShowComparison = showComparison && breedId && breedData && !breedError;

  return (
    <div className="horse-body" data-testid="conformation-tab">
      {/* Header with Comparison Toggle */}
      <div className="horse-body-head">
        <div className="horse-body-head__words">
          <h3 className="horse-page-title">Conformation Scores</h3>
          <p className="horse-page-quiet">Physical assessment across 8 body regions</p>
        </div>

        {breedId && (
          <div className="horse-body-toggle">
            <label htmlFor="breed-comparison-toggle">Show breed comparison</label>
            <button
              type="button"
              id="breed-comparison-toggle"
              onClick={() => setShowComparison(!showComparison)}
              className="horse-body-switch"
              role="switch"
              aria-checked={showComparison}
              aria-label="Toggle breed comparison"
              data-testid="breed-comparison-toggle"
            >
              <span className="horse-body-switch__track" aria-hidden="true">
                <span className="horse-body-switch__knob" />
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Breed Comparison Info Banner */}
      {canShowComparison && (
        <div className="horse-page-notice horse-body-banner" data-testid="breed-info-banner">
          <Info className="horse-page-notice__mark" aria-hidden="true" />
          <div className="horse-page-notice__body">
            <p className="horse-page-notice__title">
              Comparing to {breedData.breedName} Breed Average
            </p>
            <p className="horse-page-quiet">
              Scores are compared to typical {breedData.breedName} horses to show relative strengths
              and weaknesses.
            </p>
          </div>
        </div>
      )}

      {/* The ledger of body regions */}
      <ul className="horse-page-ledger horse-page-ledger--paired">
        {regions.map((region) => {
          const breedAverage = canShowComparison
            ? breedData.averages[region.key as keyof typeof breedData.averages]
            : undefined;

          return (
            <li key={region.key}>
              <ConformationScoreCard
                region={region.key}
                score={region.score}
                breedAverage={breedAverage}
                showComparison={canShowComparison}
              />
            </li>
          );
        })}
      </ul>

      {/* Educational Footer */}
      <div className="horse-page-section horse-body-about">
        <p className="horse-page-subtitle">About Conformation Scoring:</p>
        <ul className="horse-body-notes">
          <li>
            Conformation scores assess physical structure and balance across 8 key body regions
          </li>
          <li>Scores range from 0-100, with higher scores indicating better conformation</li>
          <li>Good conformation contributes to better movement quality and longevity</li>
          {canShowComparison && (
            <li>
              Breed comparisons help identify strengths relative to breed standards and show
              prospects
            </li>
          )}
        </ul>
      </div>
    </div>
  );
};

export default ConformationTab;
