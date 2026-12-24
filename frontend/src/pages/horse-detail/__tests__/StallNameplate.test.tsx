/**
 * The nameplate on the stall door (Equoria-mz0at.12). The real rename hook and
 * name policy; no request is made: every form here closes or refuses locally.
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { gameDayIndex } from '@/lib/gameTime';
import { unnamedHorseName } from '@/lib/horseNamePolicy';
import { StallNameplate } from '../StallNameplate';
import { useHorseRename } from '../useHorseRename';

// A birth date is a calendar date in the game's own Eastern days. Taken from the UTC clock it is
// already tomorrow after 7 pm Eastern, and the horse reads a day too young.
const daysAgo = (days: number) =>
  new Date((gameDayIndex(Date.now()) - days) * 86_400_000).toISOString();

type PlateProps = Omit<React.ComponentProps<typeof StallNameplate>, 'rename'>;

const thunder: PlateProps = {
  name: 'Thunder',
  breed: 'Thoroughbred',
  sex: 'Stallion',
  ageYears: 5,
  dateOfBirth: '2020-03-15',
};

function OwnerPlate(props: PlateProps) {
  const [isEditing, setIsEditing] = React.useState(false);
  const [editName, setEditName] = React.useState('');
  const rename = useHorseRename({
    horseId: 1,
    currentName: props.name,
    isEditing,
    editName,
    onStartEdit: () => {
      setEditName(props.name);
      setIsEditing(true);
    },
    onCancelEdit: () => setIsEditing(false),
    onChangeEditName: setEditName,
    refetch: () => {},
  });
  return <StallNameplate {...props} rename={rename} />;
}

const renderOwner = (props: Partial<PlateProps> = {}) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OwnerPlate {...thunder} {...props} />
    </QueryClientProvider>
  );

const renderVisitor = (props: Partial<PlateProps> = {}) =>
  render(<StallNameplate {...thunder} {...props} rename={null} />);

/** The facts as shown, then as spoken. */
function facts(container: HTMLElement) {
  return {
    shown: container.querySelector('[aria-hidden="true"].stall-nameplate__facts')?.textContent,
    spoken: container.querySelector('.horse-page-spoken')?.textContent,
  };
}

describe('StallNameplate: what it says', () => {
  it('names the horse alone in the heading, with breed, age and sex beneath', () => {
    const { container } = renderVisitor();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Thunder');
    expect(facts(container)).toEqual({
      shown: 'Thoroughbred\u00a0· 5 yrs\u00a0· Stallion',
      spoken: 'Thoroughbred, aged 5, Stallion',
    });
  });

  it.each([
    [{ ageYears: 0, dateOfBirth: daysAgo(4) }, '4 days', 'aged 4 days'],
    [{ ageYears: 1, dateOfBirth: daysAgo(9) }, '1 year (9 days)', 'aged 1 year (9 days)'],
    [{ ageYears: 1, dateOfBirth: undefined }, '1 yr', 'aged 1'],
    [{ ageYears: 0, dateOfBirth: undefined }, 'under 1 yr', 'aged under 1'],
  ])('gives a young horse an honest age: %j', (age, shown, spoken) => {
    const { container } = renderVisitor({ breed: '', sex: 'Filly', ...age });
    expect(facts(container)).toEqual({
      shown: `${shown}\u00a0· Filly`,
      spoken: `${spoken}, Filly`,
    });
  });

  it('leaves out what is not known, with no stray dots', () => {
    const nothing = { breed: '', sex: '', ageYears: undefined, dateOfBirth: undefined };
    const { container, unmount } = renderVisitor({ ...nothing, sex: 'Mare' });
    expect(facts(container)).toEqual({ shown: 'Mare', spoken: 'Mare' });
    unmount();
    expect(facts(renderVisitor(nothing).container)).toEqual({
      shown: undefined,
      spoken: undefined,
    });
  });

  it('prints a 40-character name whole, lettered smaller', () => {
    const name = 'Moonflower of the Quiet Silver River Bay';
    expect(name).toHaveLength(40);
    renderVisitor({ name });
    const heading = screen.getByRole('heading', { level: 1, name });
    expect(heading).toHaveClass('stall-nameplate__name--long');
  });

  it.each([
    ['Thunder', '7', '0'],
    ['Moonlight on Water', '9', '1'],
    ['Mammamia', '8', '4'],
    ['BUCEPHALUS', '10', '9'],
    ['Thunder-and-Lightning', '9', '0'],
  ])('tells the lettering how wide the longest word of %s is', (name, letters, wide) => {
    renderVisitor({ name });
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.style.getPropertyValue('--longest-word')).toBe(letters);
    expect(heading.style.getPropertyValue('--wide-letters')).toBe(wide);
  });

  it('hangs the tags it is given', () => {
    renderVisitor({ children: <span>Excellent</span> });
    expect(screen.getByText('Excellent')).toBeInTheDocument();
  });
});

describe('StallNameplate: owner and visitor', () => {
  it('shows a visitor whose horse it is, and nothing to press', () => {
    renderVisitor({ name: unnamedHorseName, ownerName: 'Marigold' });
    expect(screen.getByTestId('horse-owner-line')).toHaveTextContent('Owned by Marigold');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/the pencil is yours/)).toBeNull();
  });

  it.each(['Stallion', 'Mare', 'Colt', 'Filly'])(
    'invites the owner to name a %s in words true of any horse',
    (sex) => {
      const { container } = renderOwner({ name: unnamedHorseName, sex });
      const invitation = container.querySelector('.stall-nameplate__invitation');
      expect(invitation).toHaveTextContent(/^No name yet — the pencil is yours\.$/);
    }
  );

  it('invites the owner to name an unnamed horse', () => {
    renderOwner({ name: unnamedHorseName });
    expect(screen.getByRole('button', { name: 'Name this horse' })).toBeInTheDocument();
    expect(screen.getByTestId('horse-unnamed-title')).toHaveTextContent('unnamed');
    expect(screen.getByText(/the pencil is yours/)).toBeInTheDocument();
    expect(screen.queryByTestId('horse-owner-line')).toBeNull();
  });

  it('opens the form in the field, says why a name is refused, and gives focus back', () => {
    renderOwner();
    fireEvent.click(screen.getByRole('button', { name: 'Edit horse name' }));

    const field = screen.getByLabelText('Horse name');
    expect(field).toHaveFocus();
    expect(field).toHaveValue('Thunder');
    expect(field).toHaveAttribute('maxLength', '40');
    expect(screen.getByTestId('horse-rename-counter')).toHaveTextContent(
      '33 of 40 characters left'
    );
    // The breed stays on the plate while she writes.
    expect(screen.getByText('Thoroughbred, aged 5, Stallion')).toBeInTheDocument();

    fireEvent.change(field, { target: { value: 'Fred <3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent('cannot contain the "<"');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(/characters left.*cannot contain/);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Edit horse name' })).toHaveFocus();
  });
});
