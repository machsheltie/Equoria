/**
 * ColorEstimatesTable: what a paid color test shows besides the gene letters
 * (Equoria-8xxnf.19). Two kinds of result, never mixed: "Tested genes" are
 * facts, "Breeding estimates" are Low, Average or High with a confidence word
 * (owner rulings q274, q419). Every label comes authored from the server.
 *
 * No page uses it yet: Equoria-8xxnf.42 connects it and passes the gene table
 * as children, so that table sits under "Tested genes" too.
 */

import React, { useId } from 'react';
import '@/styles/horsePage.css';
import '@/styles/horseGenetics.css';

export interface ColorEstimate {
  label: string;
  value: 'Low' | 'Average' | 'High';
  confidence: 'Low' | 'Moderate' | 'High';
}

export interface HairDnaRow {
  label: string;
  value: 'Not found' | 'One copy' | 'Two copies';
}

interface ColorEstimatesTableProps {
  estimates: ColorEstimate[];
  dna: HairDnaRow[];
  /** The gene table, shown first under "Tested genes". */
  children?: React.ReactNode;
}

const ResultPart: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId}>
      <h4 id={titleId} className="horse-page-subtitle">
        {title}
      </h4>
      {children}
    </section>
  );
};

/** The roles are written out for the same reason as in ColorGeneticsSection. */
const ResultTable: React.FC<{ columns: string[]; children: React.ReactNode }> = ({
  columns,
  children,
}) => (
  <div className="horse-genetics__table-scroll">
    <table className="horse-page-table" role="table">
      <thead role="rowgroup">
        <tr role="row">
          {columns.map((column) => (
            <th key={column} role="columnheader">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup">{children}</tbody>
    </table>
  </div>
);

const ColorEstimatesTable: React.FC<ColorEstimatesTableProps> = ({ estimates, dna, children }) => (
  <>
    {(children || dna.length > 0) && (
      <ResultPart title="Tested genes">
        {children}
        {dna.length > 0 && (
          <ResultTable columns={['Gene', 'Result']}>
            {dna.map(({ label, value }) => (
              <tr key={label} role="row">
                <th scope="row" role="rowheader">
                  {label}
                </th>
                <td role="cell">{value}</td>
              </tr>
            ))}
          </ResultTable>
        )}
      </ResultPart>
    )}
    {estimates.length > 0 && (
      <ResultPart title="Breeding estimates">
        <ResultTable columns={['Trait', 'Estimate', 'Confidence']}>
          {estimates.map(({ label, value, confidence }) => (
            <tr key={label} role="row">
              <th scope="row" role="rowheader">
                {label}
              </th>
              <td role="cell">{value}</td>
              {/* On a phone this column's heading is hidden, so the cell says what it is. */}
              <td role="cell" className="horse-genetics__meaning">
                {confidence} confidence
              </td>
            </tr>
          ))}
        </ResultTable>
      </ResultPart>
    )}
  </>
);

export default ColorEstimatesTable;
