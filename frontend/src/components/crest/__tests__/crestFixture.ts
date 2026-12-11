/**
 * A small ready catalog for the crest workshop tests (Equoria-e31ko.2). The ids are opaque
 * on purpose, as the server's are; only the labels are meant for players.
 */

import type { CrestCatalogReady, CrestDocument, OwnCrest } from '@/lib/api/crest';

const art = (tier: string, id: string) => `/images/crest/${tier}/${id}.png`;
const paths = (id: string) => ({
  full: art('full', id),
  mid: art('mid', id),
  badge: art('badge', id),
});
const bannerPaths = (id: string) => ({ full: art('full', id), mid: art('mid', id) });

export const readyCatalog: CrestCatalogReady = {
  assetRevision: 'rev1',
  ready: true,
  tierFormats: { full: 'png', mid: 'png', badge: 'png' },
  placeholderShield: paths('plc001'),
  documentVersion: 1,
  minimumContrast: 4.5,
  shapes: [
    {
      id: 'shapeQ1',
      label: 'Classic shield',
      layers: { field: paths('fld001'), border: paths('brd001'), shade: paths('shd001') },
      patternMasks: { patternQ2: paths('msk001') },
    },
    {
      id: 'shapeQ2',
      label: 'Oval',
      layers: { field: paths('fld002'), border: paths('brd002'), shade: paths('shd002') },
      patternMasks: { patternQ2: paths('msk002') },
    },
  ],
  fieldPatterns: [
    { id: 'patternQ1', label: 'Plain', plain: true },
    { id: 'patternQ2', label: 'Down the middle', plain: false },
  ],
  emblems: [
    {
      id: 'emblemQ1',
      label: 'Crescent moon',
      layers: { emblem: paths('emb001'), emblemDetail: bannerPaths('det001') },
    },
    { id: 'emblemQ2', label: 'Horseshoe', layers: { emblem: paths('emb002') } },
  ],
  bannerCuts: [
    {
      id: 'cutQ1',
      label: 'Swallowtail',
      layers: {
        hardware: bannerPaths('hwr001'),
        cloth: bannerPaths('clo001'),
        trim: bannerPaths('trm001'),
        shade: bannerPaths('bsh001'),
      },
    },
    { id: 'cutQ2', label: 'Pointed', layers: { cloth: bannerPaths('clo002') } },
  ],
  colors: [
    { id: 'colorQ1', label: 'Midnight Navy', swatch: '#14213d' },
    { id: 'colorQ2', label: 'Gold', swatch: '#d4af37' },
    { id: 'colorQ3', label: 'Ivory', swatch: '#fffff0' },
  ],
  unreadableOn: {
    colorQ1: ['colorQ1'],
    colorQ2: ['colorQ2', 'colorQ3'],
    colorQ3: ['colorQ2', 'colorQ3'],
  },
};

export const storedCrest: CrestDocument = {
  version: 1,
  shape: 'shapeQ1',
  fieldPattern: 'patternQ1',
  emblem: 'emblemQ1',
  crestColor: 'colorQ1',
  borderColor: 'colorQ2',
  textColor: 'colorQ3',
  bannerCut: 'cutQ1',
};

export const ownWithCrest: OwnCrest = { crest: storedCrest };
export const ownWithoutCrest: OwnCrest = { crest: null };
