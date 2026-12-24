/**
 * HorseChapters: the horse page's twelve tabs under four carved signs
 * (Equoria-mz0at.13; Q-DESK-983 A). It is the tab list itself, so it goes
 * inside <Tabs>, and the arrow keys, Home and End cross all four signs.
 *
 * A sign's name is drawn over its tabs and hidden from screen readers: a tab
 * list may hold only tabs.
 */

import React from 'react';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { TabType } from './statHelpers';
import '@/styles/horsePage.css';
import './HorseChapters.css';

interface ChapterTab {
  id: TabType;
  label: string;
  /** Not shown to a visitor to another player's horse. */
  ownerOnly?: boolean;
}

const signs: ReadonlyArray<{ name: string; tabs: readonly ChapterTab[] }> = [
  {
    name: 'The Horse',
    tabs: [
      { id: 'overview', label: 'Overview' },
      { id: 'disciplines', label: 'Disciplines' },
      { id: 'genetics', label: 'Genetics' },
      { id: 'conformation', label: 'Conformation' },
      { id: 'gaits', label: 'Gaits' },
    ],
  },
  {
    name: 'Work',
    tabs: [
      { id: 'progression', label: 'Progression', ownerOnly: true },
      { id: 'training', label: 'Training', ownerOnly: true },
      { id: 'show-results', label: 'Show Results' },
    ],
  },
  {
    name: 'Family',
    tabs: [
      { id: 'pedigree', label: 'Pedigree' },
      { id: 'progeny', label: 'Progeny' },
    ],
  },
  {
    name: 'Tack Room',
    tabs: [
      { id: 'tack', label: 'Tack', ownerOnly: true },
      { id: 'stud-sale', label: 'Stud / Sale' },
    ],
  },
];

const ownerOnlyTabs: ReadonlySet<TabType> = new Set(
  signs.flatMap(({ tabs }) => tabs.filter((tab) => tab.ownerOnly).map(({ id }) => id))
);

/** Not on another player's horse: a link that names one opens Overview there. */
export const isOwnerOnlyTab = (tab: TabType) => ownerOnlyTabs.has(tab);

export function HorseChapters({ visitor }: { visitor: boolean }) {
  return (
    <TabsList aria-label="Horse details tabs" className="horse-chapters">
      {signs.map((sign) => {
        const tabs = sign.tabs.filter((tab) => !(visitor && tab.ownerOnly));
        if (tabs.length === 0) return null;
        return (
          <div key={sign.name} className="horse-chapters__sign">
            <span className="horse-chapters__name" aria-hidden="true">
              {sign.name}
            </span>
            <div className="horse-chapters__tabs">
              {tabs.map((tab) => (
                <TabsTrigger key={tab.id} value={tab.id} className="horse-chapters__tab">
                  {tab.label}
                </TabsTrigger>
              ))}
            </div>
          </div>
        );
      })}
    </TabsList>
  );
}
