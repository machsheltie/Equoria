/**
 * PedigreeTab — the horse's five-generation pedigree in an open book
 * (Equoria-kvaii).
 *
 * Owner ruling BF-05-06 (2026-12-04): horse pages are public and read-only for
 * every player, and the Pedigree tab is a five-generation pedigree laid across
 * an open two-page book, styled after studbook.jpg, inside the horse page.
 * Owner ruling 2026-12-07: no separate stud-book page for the horse; the tree
 * itself uses BOTH pages. The left page holds the horse (the tree's root, with
 * its real honors), its parents and grandparents; the right page the
 * great-grandparents to the fifth generation (62 ancestor places in all).
 * Each recorded ancestor links to that horse's page; an unrecorded one is an
 * empty place. The data is the public GET /horses/:id/pedigree, the same for
 * the owner and a visitor.
 *
 * Old contract: two boxes linking the sire and dam from the horse's own parent
 * ids (Equoria-kdduk). The offspring list below the book is unchanged
 * (Equoria-oey96.55): real foals, each a link to that horse.
 */

import React from 'react';
import { SectionLoading, ErrorState } from '@/components/ui/state';
import { useHorsePedigree } from '@/hooks/api/useHorses';
import { userMessageFor } from '@/lib/http/userMessage';
import { colorWithShade } from '@/lib/coatColor';
import { formatDate } from '@/lib/formatDate';
import type { HorsePedigreeEntry } from '@/lib/api/horses';
import type { Horse } from './HorseDetailPageTypes';
import HorseOffspringList from './HorseOffspringList';
import StudbookEntry, { StudbookMedallion, StudbookSeal } from './StudbookEntry';
import {
  studbookGenerationNames,
  studbookLeftPageLastGeneration,
  repeatedAncestorNames,
  studbookPlaces,
  type StudbookPage,
  type StudbookPlace,
} from './studbookLayout';
import './PedigreeTab.css';

/** A gilt corner flourish; the four corners are this one, mirrored. */
const Flourish: React.FC<{ corner: 'tl' | 'tr' | 'bl' | 'br' }> = ({ corner }) => (
  <svg
    viewBox="0 0 64 64"
    className={`studbook-flourish studbook-flourish--${corner}`}
    aria-hidden="true"
    focusable="false"
  >
    <path d="M4 60V22C4 11 11 4 22 4h38" strokeWidth="1.6" />
    <path d="M9 60V25C9 15.5 15.5 9 25 9h35" strokeWidth="0.7" />
    <path d="M22 4c-6 6-3 13 3 14 6 1 7 8 2 11-4 2.5-9 0-8-4" strokeWidth="1.2" />
    <path d="M4 22c6-6 13-3 14 3" strokeWidth="1.2" />
    <circle cx="19" cy="25" r="1.8" />
  </svg>
);

/** The horse itself: the root of the tree, in the left page's first column. */
const HorseRoot: React.FC<{ root: HorsePedigreeEntry }> = ({ root }) => {
  const honors = [
    root.title ? { kind: 'title' as const, label: root.title, note: 'Conformation title' } : null,
    root.hallOfFame
      ? { kind: 'hall' as const, label: 'Hall of Fame', note: 'Inducted by the players' }
      : null,
  ].filter((honor) => honor !== null);
  const sexAndBreed = [root.sex, root.breed].filter(Boolean).join(' · ');

  return (
    <div className="studbook-root" data-testid="studbook-horse">
      <StudbookMedallion entry={root} className="studbook-medallion--plate" />
      <h4 className="studbook-root__name">{root.name}</h4>
      <p className="studbook-root__coat">{colorWithShade(root.colorName, root.shade)}</p>
      {sexAndBreed && <p className="studbook-root__line">{sexAndBreed}</p>}
      {root.dateOfBirth && (
        <p className="studbook-root__line">Foaled {formatDate(root.dateOfBirth)}</p>
      )}
      <div className="studbook-rule" aria-hidden="true" />
      {honors.length > 0 ? (
        <ul className="studbook-honors" aria-label={`${root.name}'s honors`}>
          {honors.map((honor) => (
            <li key={honor.kind} className="studbook-honors__item">
              <StudbookSeal kind={honor.kind} />
              <span className="studbook-honors__words">
                <span className="studbook-honors__label">{honor.label}</span>
                <span className="studbook-honors__note">{honor.note}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="studbook-honors__none">No honors recorded yet.</p>
      )}
    </div>
  );
};

/** One page's part of the chart: its column headings and its places. */
const ChartPage: React.FC<{
  page: StudbookPage;
  places: StudbookPlace[];
  label: string;
  root?: HorsePedigreeEntry;
}> = ({ page, places, label, root }) => {
  const generations =
    page === 'left'
      ? studbookGenerationNames.slice(0, studbookLeftPageLastGeneration)
      : studbookGenerationNames.slice(studbookLeftPageLastGeneration);
  const firstColumn = page === 'left' ? 2 : 1;
  return (
    <>
      <p className="studbook-chart__hint" aria-hidden="true">
        Scroll sideways to see the whole page.
      </p>
      <div className="studbook-chart__scroll" role="region" aria-label={label} tabIndex={0}>
        <div className={`studbook-chart studbook-chart--${page}`}>
          {generations.map((name, index) => (
            <p
              key={name}
              className="studbook-chart__heading"
              style={{ gridColumn: firstColumn + index }}
              aria-hidden="true"
            >
              {name}
            </p>
          ))}
          <div className="studbook-chart__places">
            {root && <HorseRoot root={root} />}
            {places.map((place) => (
              <StudbookEntry key={place.key} place={place} />
            ))}
          </div>
        </div>
      </div>
    </>
  );
};

/** The open book: the whole tree across both pages. */
const PedigreeBook: React.FC<{ root: HorsePedigreeEntry }> = ({ root }) => {
  const places = studbookPlaces(root);
  const noParents = !root.sire && !root.dam;
  const repeats = repeatedAncestorNames(places);
  return (
    <div className="studbook" data-testid="studbook-spread">
      <section className="studbook__page studbook__page--left" aria-labelledby="studbook-title">
        <Flourish corner="tl" />
        <Flourish corner="bl" />
        <header className="studbook__header">
          <h3 id="studbook-title" className="studbook__title">
            Pedigree
          </h3>
        </header>
        {noParents && (
          <p className="studbook__note">
            No parents are recorded for {root.name}: the line begins here.
          </p>
        )}
        {repeats.length > 0 && (
          <p className="studbook__note studbook__repeats">
            {repeats.join(', ')} {repeats.length === 1 ? 'appears' : 'appear'} more than once in
            these five generations.
          </p>
        )}
        <ChartPage
          page="left"
          root={root}
          places={places.filter((place) => place.page === 'left')}
          label={`${root.name}, parents and grandparents`}
        />
      </section>
      <section className="studbook__page studbook__page--right" aria-labelledby="studbook-older">
        <Flourish corner="tr" />
        <Flourish corner="br" />
        <header className="studbook__header">
          <h3 id="studbook-older" className="studbook__title">
            Five Generations
          </h3>
        </header>
        <ChartPage
          page="right"
          places={places.filter((place) => place.page === 'right')}
          label={`${root.name}'s great-grandparents to the fifth generation`}
        />
      </section>
      <span className="studbook__ribbon" aria-hidden="true" />
    </div>
  );
};

const PedigreeTab: React.FC<{ horse: Horse }> = ({ horse }) => {
  const pedigree = useHorsePedigree(horse.id);

  let book: React.ReactNode;
  if (pedigree.isPending) {
    book = <SectionLoading label="Opening the pedigree" minHeight="320px" />;
  } else if (pedigree.isError) {
    book = (
      <ErrorState
        title="Couldn't open the pedigree"
        message={userMessageFor(pedigree.error).message}
        retry={{ label: 'Try Again', onClick: () => void pedigree.refetch() }}
        focusOnMount={false}
      />
    );
  } else {
    book = <PedigreeBook root={pedigree.data} />;
  }

  return (
    <div className="studbook-tab" data-testid="pedigree-tab">
      {book}

      {/* Offspring — real foals from GET /horses/:id/offspring (Equoria-oey96.55) */}
      <section
        className="studbook-foals"
        data-testid="pedigree-offspring"
        aria-labelledby="studbook-foals"
      >
        <h4 id="studbook-foals" className="studbook-foals__heading">
          Offspring
        </h4>
        <HorseOffspringList horse={horse} />
      </section>
    </div>
  );
};

export default PedigreeTab;
