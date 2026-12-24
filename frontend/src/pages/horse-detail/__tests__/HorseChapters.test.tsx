/**
 * The four signs over the horse page's twelve tabs (Equoria-mz0at.13;
 * Q-DESK-983 A): one tab list, today's names in today's order, and a sign's
 * name is drawn but never part of the tab list.
 */

import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Tabs } from '@/components/ui/tabs';
import { HorseChapters, isOwnerOnlyTab } from '../HorseChapters';

const ownerTabs = [
  'Overview',
  'Disciplines',
  'Genetics',
  'Conformation',
  'Gaits',
  'Progression',
  'Training',
  'Show Results',
  'Pedigree',
  'Progeny',
  'Tack',
  'Stud / Sale',
];

const visitorTabs = ownerTabs.filter((name) => !['Progression', 'Training', 'Tack'].includes(name));

function renderChapters(visitor = false, open = 'overview') {
  return render(
    <Tabs defaultValue={open}>
      <HorseChapters visitor={visitor} />
    </Tabs>
  );
}

const tabNames = () => screen.getAllByRole('tab').map((tab) => tab.textContent);
const tab = (name: string) => screen.getByRole('tab', { name });

function press(name: string, key: string) {
  const from = tab(name);
  from.focus();
  fireEvent.keyDown(from, { key });
}

/** The sign a tab hangs under, as drawn. */
const signOf = (name: string) =>
  tab(name).closest('.horse-chapters__sign')?.querySelector('.horse-chapters__name')?.textContent;

describe('HorseChapters', () => {
  it("gives the owner the twelve tabs in today's order", () => {
    renderChapters();
    expect(tabNames()).toEqual(ownerTabs);
  });

  it('gives a visitor nine', () => {
    renderChapters(true);
    expect(tabNames()).toEqual(visitorTabs);
  });

  it('says which three tabs are the owner’s, for the page to ask', () => {
    const ids = [
      'overview',
      'progression',
      'show-results',
      'training',
      'tack',
      'stud-sale',
    ] as const;
    expect(ids.filter(isOwnerOnlyTab)).toEqual(['progression', 'training', 'tack']);
  });

  it('hangs every tab under its sign', () => {
    renderChapters();
    expect(ownerTabs.map(signOf)).toEqual([
      ...Array(5).fill('The Horse'),
      ...Array(3).fill('Work'),
      ...Array(2).fill('Family'),
      ...Array(2).fill('Tack Room'),
    ]);
  });

  it('leaves a visitor only Show Results under Work', () => {
    renderChapters(true);
    expect(visitorTabs.filter((name) => signOf(name) === 'Work')).toEqual(['Show Results']);
  });

  it('is one tab list holding tabs and nothing else with a role', () => {
    renderChapters();
    const list = screen.getByRole('tablist', { name: 'Horse details tabs' });
    expect(screen.getAllByRole('tablist')).toHaveLength(1);
    expect(within(list).getAllByRole('tab')).toHaveLength(12);
    const others = [...list.querySelectorAll('*')].filter(
      (node) =>
        (node.hasAttribute('role') && node.getAttribute('role') !== 'tab') ||
        /^(H[1-6]|UL|OL|LI|NAV|SECTION|P|A|IMG|FIELDSET)$/.test(node.tagName)
    );
    expect(others).toEqual([]);
  });

  it("draws the signs' names without announcing them", () => {
    const { container } = renderChapters();
    const names = [...container.querySelectorAll('.horse-chapters__name')];
    expect(names.map((node) => node.textContent)).toEqual([
      'The Horse',
      'Work',
      'Family',
      'Tack Room',
    ]);
    names.forEach((node) => expect(node).toHaveAttribute('aria-hidden', 'true'));
  });

  it('crosses from one sign to the next with the arrow keys', () => {
    renderChapters(false, 'gaits');
    press('Gaits', 'ArrowRight');
    expect(tab('Progression')).toHaveFocus();
    expect(tab('Progression')).toHaveAttribute('aria-selected', 'true');
  });

  it('jumps to the last and first tab of all four signs', () => {
    renderChapters();
    press('Overview', 'End');
    expect(tab('Stud / Sale')).toHaveFocus();
    press('Stud / Sale', 'Home');
    expect(tab('Overview')).toHaveFocus();
  });
});
