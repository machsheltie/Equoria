import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WinnersStand, { type StandEntry } from '../WinnersStand';

const horse = (rank: number, overrides: Partial<StandEntry> = {}): StandEntry => ({
  rank,
  horseId: 100 + rank,
  horseName: 'Juniper Moonrise Sonata',
  ownerId: `owner-${rank}`,
  ownerName: 'MoonlitMeadowsStable',
  primaryStat: 98400,
  secondaryStats: {},
  isCurrentUser: false,
  imageUrl: '/images/breeds/morgan/goldenpalomino.webp',
  breedName: 'Morgan',
  ...overrides,
});

const threeHorses = [
  horse(1),
  horse(2, {
    horseName: 'Thunder',
    ownerName: 'Alder_Hollow',
    primaryStat: 87250,
    imageUrl: '/images/breeds/abyssinian/dapplegrey.webp',
    breedName: 'Abyssinian',
  }),
  horse(3, {
    horseName: 'Emberlight',
    ownerName: 'SaddlebredSue',
    primaryStat: 61900,
    imageUrl: '/images/breeds/american_saddlebred/bloodbay.webp',
    breedName: 'American Saddlebred',
  }),
];

const player = (rank: number, ownerName: string, primaryStat: number): StandEntry => ({
  rank,
  ownerId: ownerName,
  ownerName,
  primaryStat,
  secondaryStats: {},
  isCurrentUser: false,
});

const places = () =>
  within(screen.getByRole('list', { name: 'The first three' })).getAllByRole('listitem');

describe('WinnersStand', () => {
  it('shows first, second and third in reading order with name, owner and figure', () => {
    render(<WinnersStand champions={threeHorses} category="horse-earnings" />);
    const [first, second, third, ...rest] = places();
    expect(rest).toHaveLength(0);
    expect(first).toHaveTextContent(
      /1st place.*Juniper Moonrise Sonata.*MoonlitMeadowsStable.*98,400 EQ/
    );
    expect(second).toHaveTextContent(/2nd place.*Thunder.*Alder_Hollow.*87,250 EQ/);
    expect(third).toHaveTextContent(/3rd place.*Emberlight.*SaddlebredSue.*61,900 EQ/);
    expect(first.querySelector('img')).toHaveAttribute(
      'src',
      '/images/breeds/morgan/goldenpalomino.webp'
    );
  });

  it('leaves two plinths empty when only one horse has a place', () => {
    render(<WinnersStand champions={[horse(1)]} category="horse-earnings" />);
    const [first, second, third] = places();
    expect(first).toHaveTextContent('Juniper Moonrise Sonata');
    for (const [plinth, words] of [
      [second, '2nd place: nobody yet'],
      [third, '3rd place: nobody yet'],
    ] as const) {
      expect(plinth).toHaveTextContent(words);
      expect(plinth.querySelector('img')).toBeNull();
      expect(plinth).not.toHaveTextContent(/EQ/);
    }
  });

  it('keeps the third plinth empty when two horses have a place', () => {
    render(<WinnersStand champions={threeHorses.slice(0, 2)} category="horse-earnings" />);
    const [, second, third] = places();
    expect(second).toHaveTextContent('Thunder');
    expect(third).toHaveTextContent('3rd place: nobody yet');
  });

  it('waits with its cup when nobody has a place', () => {
    const { container } = render(<WinnersStand champions={[]} category="horse-earnings" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    const pictures = [...container.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    expect(pictures).toEqual(['/images/leaderboard/cup.webp']);
    expect(places()).toHaveLength(3);
  });

  it('opens the horse that is pressed, by mouse and by keyboard', async () => {
    const user = userEvent.setup();
    const onHorseClick = vi.fn();
    render(
      <WinnersStand champions={threeHorses} category="horse-earnings" onHorseClick={onHorseClick} />
    );
    await user.click(screen.getByRole('button', { name: /Emberlight/ }));
    expect(onHorseClick).toHaveBeenLastCalledWith(threeHorses[2]);
    screen.getByRole('button', { name: /Juniper Moonrise Sonata/ }).focus();
    await user.keyboard('{Enter}');
    expect(onHorseClick).toHaveBeenLastCalledWith(threeHorses[0]);
    expect(onHorseClick).toHaveBeenCalledTimes(2);
  });

  it('hangs the show halter for a horse whose painting is not made yet', () => {
    render(
      <WinnersStand
        champions={[horse(1, { imageUrl: null, breedName: 'Knabstrupper' })]}
        category="horse-earnings"
      />
    );
    const [first] = places();
    expect(first).toHaveTextContent('No painting yet');
    expect(first).toHaveTextContent('MoonlitMeadowsStable · Knabstrupper');
    expect(first.querySelector('img')).toHaveAttribute('src', '/images/leaderboard/halter.webp');
  });

  it('hangs the halter when a painting does not load, and tries the next horse afresh', () => {
    const { rerender } = render(<WinnersStand champions={threeHorses} category="horse-earnings" />);
    fireEvent.error(places()[0].querySelector('img') as Element);
    expect(places()[0]).toHaveTextContent('No painting yet');
    rerender(<WinnersStand champions={[threeHorses[1]]} category="horse-earnings" />);
    expect(places()[0].querySelector('img')).toHaveAttribute(
      'src',
      '/images/breeds/abyssinian/dapplegrey.webp'
    );
  });

  it('stands the cup and rosettes for players, who cannot be pressed', () => {
    const { container } = render(
      <WinnersStand
        champions={[
          player(1, 'SaddlebredSue', 98000),
          player(2, 'NorthwindFarm', 87500),
          player(3, 'Clover_Creek', 61200),
        ]}
        category="player-xp"
        onHorseClick={vi.fn()}
      />
    );
    const [first, second] = places();
    expect(first).toHaveTextContent(/SaddlebredSue.*98,000 XP/);
    expect(second).toHaveTextContent(/NorthwindFarm.*87,500 XP/);
    expect(first.querySelector('img')).toHaveAttribute('src', '/images/leaderboard/cup.webp');
    expect(container.querySelectorAll('img')).toHaveLength(1);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('names a club, what it is for and its size', () => {
    render(
      <WinnersStand
        champions={[
          {
            rank: 1,
            ownerId: null,
            ownerName: null,
            clubId: 4,
            clubName: 'Northern Dressage Circle',
            clubCategory: 'Dressage',
            memberCount: 1,
            primaryStat: 1,
            secondaryStats: {},
            isCurrentUser: true,
          },
        ]}
        category="club-wins"
      />
    );
    const [first] = places();
    expect(first).toHaveTextContent(/Northern Dressage Circle.*Dressage · 1 member.*1 win/);
    expect(first).toHaveTextContent('Your club');
  });

  it('marks only your own horse', () => {
    render(
      <WinnersStand
        champions={[threeHorses[0], { ...threeHorses[1], isCurrentUser: true }, threeHorses[2]]}
        category="horse-earnings"
      />
    );
    const marks = screen.getAllByText('You');
    expect(marks).toHaveLength(1);
    expect(places()[1]).toContainElement(marks[0]);
  });

  it('says how many shows the wins came from', () => {
    render(
      <WinnersStand
        champions={[horse(1, { primaryStat: 31, secondaryStats: { totalCompetitions: 58 } })]}
        category="discipline"
      />
    );
    expect(places()[0]).toHaveTextContent(/31 wins.*from 58 shows/);
  });
});

describe('WinnersStand with a horse to find (Equoria-yaagy.4)', () => {
  it('focuses and marks that horse’s plinth, again on each new press', () => {
    const stand = (mark: { horseId: number }) => (
      <WinnersStand
        champions={threeHorses}
        category="horse-earnings"
        onHorseClick={() => {}}
        mark={mark}
      />
    );
    const { rerender } = render(stand({ horseId: 102 }));
    const press = screen.getByRole('button', { name: /Thunder/ });

    expect(press).toHaveFocus();
    expect(places()[1]).toHaveClass('stand-winner--marked');
    expect(places()[0]).not.toHaveClass('stand-winner--marked');

    press.blur();
    rerender(stand({ horseId: 102 }));
    expect(press).toHaveFocus();
  });

  it('uses a press once: a stand drawn again takes no keyboard for it (Equoria-yaagy.5)', () => {
    const mark = { horseId: 102 };
    const stand = (
      <WinnersStand
        champions={threeHorses}
        category="horse-earnings"
        onHorseClick={() => {}}
        mark={mark}
      />
    );
    const first = render(stand);
    expect(screen.getByRole('button', { name: /Thunder/ })).toHaveFocus();
    first.unmount();

    render(stand);
    expect(screen.getByRole('button', { name: /Thunder/ })).not.toHaveFocus();
    expect(places()[1]).toHaveClass('stand-winner--marked');
  });
});
