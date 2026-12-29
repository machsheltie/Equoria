import { existsSync } from 'node:fs';
import path from 'node:path';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DISCIPLINES } from '@/lib/utils/training-utils';
import BoardSigns, { type BoardSignsProps } from '../BoardSigns';
import type { LeaderboardCategory } from '../LeaderboardCategorySelector';

const show = (overrides: Partial<BoardSignsProps> = {}) => {
  const props: BoardSignsProps = {
    category: 'horse-earnings',
    onCategoryChange: vi.fn(),
    onDisciplineChange: vi.fn(),
    ...overrides,
  };
  render(<BoardSigns {...props} />);
  return props;
};

/** The signs as a page holds them: like today's page, it forgets the discipline elsewhere. */
function Page({ spy }: { spy: (_category: string, _discipline?: string) => void }) {
  const [category, setCategory] = useState<LeaderboardCategory>('player-xp');
  const [discipline, setDiscipline] = useState<string>();
  return (
    <BoardSigns
      category={category}
      discipline={discipline}
      onCategoryChange={(next, itsDiscipline) => {
        spy(next, itsDiscipline);
        setCategory(next);
        setDiscipline(itsDiscipline);
      }}
      onDisciplineChange={setDiscipline}
    />
  );
}

const sign = (name: string) => screen.getByRole('tab', { name });

describe('BoardSigns', () => {
  it('hangs four signs and lights the one whose board is open', () => {
    show();
    const signs = within(screen.getByRole('tablist', { name: 'Leaderboards' })).getAllByRole('tab');
    expect(signs.map((s) => s.textContent)).toEqual(['Players', 'Horses', 'Disciplines', 'Clubs']);
    expect(signs.filter((s) => s.getAttribute('aria-selected') === 'true')).toEqual([signs[1]]);
    expect(screen.getByRole('tabpanel', { name: 'Horses' })).toBeInTheDocument();
  });

  it('reaches all ten boards', async () => {
    const user = userEvent.setup();
    const spy = vi.fn();
    render(<Page spy={spy} />);
    for (const name of ['Horses', 'Disciplines', 'Clubs', 'Players']) {
      await user.click(sign(name));
      for (const plate of within(screen.getByRole('tabpanel')).queryAllByRole('button')) {
        await user.click(plate);
      }
    }
    expect(new Set(spy.mock.calls.map(([category]) => category))).toEqual(
      new Set([
        'player-xp',
        'player-earnings',
        'player-wins',
        'player-win-rate',
        'horse-points',
        'horse-earnings',
        'horse-wins',
        'horse-win-rate',
        'discipline',
        'club-wins',
      ])
    );
  });

  it.each([
    ['Players', 'player-xp'],
    ['Disciplines', 'discipline'],
    ['Clubs', 'club-wins'],
  ])('opens the first board of %s', async (name, category) => {
    const props = show();
    await userEvent.setup().click(sign(name));
    expect(props.onCategoryChange).toHaveBeenCalledTimes(1);
    expect(props.onCategoryChange).toHaveBeenCalledWith(category, undefined);
  });

  it('stays on the open board when its own sign is pressed', async () => {
    const props = show();
    await userEvent.setup().click(sign('Horses'));
    expect(props.onCategoryChange).not.toHaveBeenCalled();
  });

  it('shows what can be counted, with the open one pressed in', async () => {
    const props = show();
    const plates = within(screen.getByRole('group', { name: 'What is counted' }));
    expect(plates.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Points',
      'Earnings',
      'Wins',
      'Win %',
    ]);
    expect(plates.getByRole('button', { pressed: true })).toHaveTextContent('Earnings');
    await userEvent.setup().click(plates.getByRole('button', { name: 'Win %' }));
    expect(props.onCategoryChange).toHaveBeenCalledTimes(1);
    expect(props.onCategoryChange).toHaveBeenCalledWith('horse-win-rate', undefined);
  });

  it('moves along the signs with the arrow keys, Home and End, and opens each', async () => {
    const user = userEvent.setup();
    const spy = vi.fn();
    render(<Page spy={spy} />);
    await user.tab();
    expect(sign('Players')).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(sign('Horses')).toHaveFocus();
    expect(sign('Horses')).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(sign('Clubs')).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(sign('Players')).toHaveFocus();
    await user.keyboard('{End}');
    expect(sign('Clubs')).toHaveFocus();
    await user.keyboard('{Home}');
    expect(sign('Players')).toHaveFocus();
    expect(spy).toHaveBeenLastCalledWith('player-xp', undefined);
    await user.tab();
    expect(screen.getByRole('button', { name: 'XP' })).toHaveFocus();
  });

  it('offers all 24 disciplines and hands back the one chosen', async () => {
    const props = show({ category: 'discipline', discipline: 'dressage' });
    const choice = screen.getByRole('combobox', { name: 'Choose a discipline' });
    expect(choice).toHaveValue('dressage');
    expect(within(choice).getAllByRole('option')).toHaveLength(24);
    await userEvent.setup().selectOptions(choice, 'reining');
    expect(props.onDisciplineChange).toHaveBeenCalledTimes(1);
    expect(props.onDisciplineChange).toHaveBeenCalledWith('reining');
  });

  it('comes back to the discipline chosen last', async () => {
    const user = userEvent.setup();
    const spy = vi.fn();
    render(<Page spy={spy} />);
    await user.click(sign('Disciplines'));
    await user.selectOptions(screen.getByRole('combobox'), 'polo');
    await user.click(sign('Horses'));
    await user.click(sign('Disciplines'));
    expect(spy).toHaveBeenLastCalledWith('discipline', 'polo');
    expect(screen.getByRole('combobox')).toHaveValue('polo');
  });

  it('asks for a choice, with no broken picture, when the address names no discipline', async () => {
    const user = userEvent.setup();
    const props = show({ category: 'discipline', discipline: 'bogus' });
    const choice = screen.getByRole('combobox', { name: 'Choose a discipline' });
    expect(choice).toHaveDisplayValue('Choose a discipline');
    expect(screen.getByRole('tabpanel').querySelector('img')).toBeNull();
    // The first discipline is a real change from here, so it can be chosen.
    await user.selectOptions(choice, DISCIPLINES[0].id);
    expect(props.onDisciplineChange).toHaveBeenCalledWith(DISCIPLINES[0].id);
  });

  it('has the small picture of every saddle it shows, and none for the driving disciplines', () => {
    const without: string[] = [];
    for (const { id } of DISCIPLINES) {
      const { container, unmount } = render(
        <BoardSigns
          category="discipline"
          discipline={id}
          onCategoryChange={vi.fn()}
          onDisciplineChange={vi.fn()}
        />
      );
      const src = container.querySelector('[role="tabpanel"] img')?.getAttribute('src');
      if (src) {
        expect(existsSync(path.resolve('public', src.slice(1))), src).toBe(true);
      } else {
        without.push(id);
      }
      unmount();
    }
    expect(without).toEqual([
      'combined-driving',
      'fine-harness',
      'pleasure-driving',
      'harness-racing',
    ]);
  });
});
