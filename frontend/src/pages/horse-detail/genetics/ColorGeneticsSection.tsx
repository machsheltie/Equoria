/**
 * ColorGeneticsSection: the horse's color genotype, locus by locus.
 *
 * Owner ruling 2026-10-26 (q72): color genetics stay hidden until the player
 * pays for the Veterinarian's Genetic Testing. The server withholds the
 * genotype for an untested horse (Equoria-8tz7p); this section shows an
 * invitation instead. Locus names are authored labels, never stored codes.
 */

import React from 'react';
import { Link } from 'react-router';
import { ErrorState } from '@/components/ui/state';
import { useHorseCoatGenetics } from '@/hooks/useHorseCoatGenetics';
import '@/styles/horsePage.css';
import '@/styles/horseGenetics.css';

/** Authored name and meaning for each locus, keyed by the stored locus id. */
const LOCI: Record<string, { label: string; meaning: string }> = {
  E_Extension: {
    label: 'Extension',
    meaning: 'Controls black versus red base coat (E dominant, e recessive).',
  },
  A_Agouti: {
    label: 'Agouti',
    meaning: 'Restricts black pigment to mane, tail and legs (wild bay, bay, seal brown or black).',
  },
  Cr_Cream: {
    label: 'Cream',
    meaning: 'Dilutes red and black pigment (palomino, buckskin, cremello).',
  },
  D_Dun: { label: 'Dun', meaning: 'Primitive markings with body dilution.' },
  Z_Silver: { label: 'Silver', meaning: 'Dilutes black pigment only.' },
  Ch_Champagne: {
    label: 'Champagne',
    meaning: 'Soft body dilution with mottled skin and light eyes.',
  },
  G_Gray: { label: 'Grey', meaning: 'A grey coat that covers the color underneath (dominant).' },
  Rn_Roan: {
    label: 'Roan',
    meaning: 'White hairs mixed through the body; head and legs stay dark.',
  },
  W_DominantWhite: {
    label: 'Dominant White',
    meaning: 'Large patches of unpigmented skin and hair.',
  },
  TO_Tobiano: { label: 'Tobiano', meaning: 'Vertical white spotting that crosses the topline.' },
  O_FrameOvero: {
    label: 'Frame Overo',
    meaning: 'Horizontal white spotting on the sides and neck that rarely crosses the topline.',
  },
  SB1_Sabino1: {
    label: 'Sabino',
    meaning: 'Irregular white edges, belly spots and leg markings.',
  },
  SW_SplashWhite: { label: 'Splash White', meaning: 'A dipped-in-paint pattern with blue eyes.' },
  LP_LeopardComplex: { label: 'Leopard Complex', meaning: 'The Appaloosa spotting base gene.' },
  PATN1_Pattern1: { label: 'Leopard Pattern', meaning: 'Changes the extent of leopard spotting.' },
  EDXW: { label: 'Extreme White', meaning: 'A variant giving large white coverage.' },
  MFSD12_Mushroom: { label: 'Mushroom', meaning: 'A sepia-toned recessive dilution of red.' },
  Sdp_Snowdrop: {
    label: 'Snowdrop',
    meaning: 'A recessive dilution; with one sunshine copy it shows as snowdrop sunshine.',
  },
  Sun_Sunshine: {
    label: 'Sunshine',
    meaning: 'A recessive dilution; with one snowdrop copy it shows as snowdrop sunshine.',
  },
};

/** A locus this table does not know reads as its name with the code prefix dropped. */
function locusLabel(locus: string): string {
  return (
    LOCI[locus]?.label ?? locus.replace(/^[A-Za-z0-9]+_/, '').replace(/([a-z])([A-Z])/g, '$1 $2')
  );
}

const ColorGeneticsSection: React.FC<{ horseId: number | string }> = ({ horseId }) => {
  const query = useHorseCoatGenetics(horseId);
  // The server sends a genotype only once tested (to the owner), or to the game
  // admin, who sees all colour genetics tested or not (owner ruling 2026-10-29 q294).
  const genotype = query.data?.colorGenotype;

  return (
    <section data-testid="color-genetics-section">
      <h3 className="horse-page-title">Color Genetics</h3>
      {query.isLoading && (
        <div role="status" className="horse-page-loading">
          <span>Loading color genetics...</span>
        </div>
      )}
      {query.isError && (
        <div className="horse-genetics__error">
          <ErrorState
            message="Could not load color genetics."
            retry={{ label: 'Try Again', onClick: () => query.refetch() }}
          />
        </div>
      )}
      {query.isSuccess && query.data === null && (
        <p className="horse-page-quiet">No color genetics are recorded for this horse.</p>
      )}
      {query.isSuccess && query.data && !genotype && (
        <p data-testid="color-genetics-untested" className="horse-page-text">
          This horse&apos;s color genetics are a secret until they are tested. The Veterinarian
          offers Genetic Testing.{' '}
          <Link to="/vet" className="horse-page-link">
            Visit the Vet Clinic
          </Link>
        </p>
      )}
      {query.isSuccess && genotype && (
        <div className="horse-genetics__table-scroll">
          {/* The roles are written out: below 560 px the cells are laid out as
              blocks, which drops table semantics in Safari before 17. */}
          <table className="horse-page-table" role="table" data-testid="color-genotype-table">
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader">Gene</th>
                <th role="columnheader">Alleles</th>
                <th role="columnheader">What it does</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {Object.entries(genotype).map(([locus, alleles]) => (
                <tr key={locus} role="row">
                  <th scope="row" role="rowheader">
                    {locusLabel(locus)}
                  </th>
                  <td role="cell" className="horse-page-notation horse-genetics__alleles">
                    {String(alleles)}
                  </td>
                  <td role="cell" className="horse-genetics__meaning">
                    {LOCI[locus]?.meaning ?? ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

export default ColorGeneticsSection;
