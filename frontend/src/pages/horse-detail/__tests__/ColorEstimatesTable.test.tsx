/**
 * Equoria-8xxnf.19: the two parts of a paid color test, kept apart. Tested
 * genes are facts; breeding estimates are Low, Average or High with a
 * confidence word (q419). No page uses the component before Equoria-8xxnf.42.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import ColorEstimatesTable from '../genetics/ColorEstimatesTable';
import type { ColorEstimate, HairDnaRow } from '../genetics/ColorEstimatesTable';

const estimates: ColorEstimate[] = [
  { label: 'Black spread', value: 'High', confidence: 'Moderate' },
  { label: 'Sooty', value: 'Average', confidence: 'Low' },
];
const dna: HairDnaRow[] = [
  { label: 'Curly Coat, fine-haired type', value: 'One copy' },
  { label: 'Brindle', value: 'Not found' },
];

const rowsOf = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .map((row) => Array.from(row.children, (cell) => cell.textContent));

describe('ColorEstimatesTable', () => {
  it('shows tested genes and breeding estimates under their own headings', () => {
    render(<ColorEstimatesTable estimates={estimates} dna={dna} />);
    expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
      'Tested genes',
      'Breeding estimates',
    ]);
    const tested = screen.getByRole('region', { name: 'Tested genes' });
    expect(rowsOf(within(tested).getByRole('table'))).toEqual([
      ['Gene', 'Result'],
      ['Curly Coat, fine-haired type', 'One copy'],
      ['Brindle', 'Not found'],
    ]);
    const estimated = screen.getByRole('region', { name: 'Breeding estimates' });
    expect(rowsOf(within(estimated).getByRole('table'))).toEqual([
      ['Trait', 'Estimate', 'Confidence'],
      ['Black spread', 'High', 'Moderate confidence'],
      ['Sooty', 'Average', 'Low confidence'],
    ]);
  });

  it('shows nothing for empty lists', () => {
    const { container } = render(<ColorEstimatesTable estimates={[]} dna={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('leaves out the part that has no rows', () => {
    const { rerender } = render(<ColorEstimatesTable estimates={estimates} dna={[]} />);
    expect(screen.queryByText('Tested genes')).toBeNull();
    expect(screen.getByText('Breeding estimates')).toBeInTheDocument();
    rerender(<ColorEstimatesTable estimates={[]} dna={dna} />);
    expect(screen.getByText('Tested genes')).toBeInTheDocument();
    expect(screen.queryByText('Breeding estimates')).toBeNull();
  });

  it('puts the gene table it is given under Tested genes, before the hair genes', () => {
    const geneTable = <p>gene table</p>;
    const { rerender } = render(
      <ColorEstimatesTable estimates={[]} dna={dna}>
        {geneTable}
      </ColorEstimatesTable>
    );
    const tested = screen.getByRole('region', { name: 'Tested genes' });
    const given = within(tested).getByText('gene table');
    expect(
      given.compareDocumentPosition(within(tested).getByRole('table')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    rerender(
      <ColorEstimatesTable estimates={[]} dna={[]}>
        {geneTable}
      </ColorEstimatesTable>
    );
    expect(screen.getByRole('heading', { name: 'Tested genes' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
