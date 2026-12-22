/**
 * A small ready catalog for the dressing-room tests (Equoria-e31ko.1). The ids are
 * opaque on purpose, as the server's are; only the labels are meant for players.
 */

import type { AvatarAsset, AvatarCatalogReady, OwnAvatar } from '@/lib/api/avatar';

const mid = (id: string) => `/images/avatar/mid/${id}.png`;
const asset = (fileId: string, layer: AvatarAsset['layer']): AvatarAsset => ({
  fileId,
  layer,
  paths: { mid: mid(fileId) },
});

export const readyCatalog: AvatarCatalogReady = {
  assetRevision: 'rev1',
  ready: true,
  documentVersion: 1,
  drawOrder: [
    'hairBack',
    'body',
    'eyes',
    'brows',
    'legwearUpper',
    'legwearLowerTucked',
    'boots',
    'legwearLowerOver',
    'shirt',
    'hairShoulder',
    'jacket',
    'gloves',
    'shirtCuff',
    'jacketCuff',
    'eyewear',
    'hairFront',
    'hairCrown',
    'headwear',
  ],
  slots: [
    { slot: 'shirt', required: true, tiers: ['full', 'mid'] },
    { slot: 'legwear', required: true, tiers: ['full', 'mid'] },
    { slot: 'boots', required: true, tiers: ['full', 'mid'] },
    { slot: 'jacket', required: false, tiers: ['full', 'mid'] },
    { slot: 'headwear', required: false, tiers: ['full', 'mid'] },
  ],
  bases: [
    { id: 'baseQ1', label: 'Female' },
    { id: 'baseQ2', label: 'Male' },
  ],
  skinTones: [{ id: 'toneQ1', label: 'Honey', swatch: '#c68e5a' }],
  eyeColors: [
    { id: 'eyeQ1', label: 'Hazel', swatch: '#8a6b3a' },
    { id: 'eyeQ2', label: 'Storm Gray', swatch: '#7d8794' },
  ],
  hairStyles: [
    { id: 'styleQ1', label: 'Wavy' },
    { id: 'styleQ2', label: 'Straight' },
    { id: 'styleQ3', label: 'Braided' },
  ],
  hairLengths: [
    { id: 'lengthQ1', label: 'Shoulder-length', parts: ['hairBack', 'hairFront', 'hairCrown'] },
  ],
  hairColors: [{ id: 'hairQ1', label: 'Auburn', swatch: '#8b3a1e' }],
  garmentColors: [
    { id: 'colorQ1', label: 'Midnight Navy', swatch: '#1b2a4a' },
    { id: 'colorQ2', label: 'Barn Red', swatch: '#8c2a2a' },
  ],
  items: [
    {
      id: 'itemShirt',
      label: 'work shirt',
      slot: 'shirt',
      colors: ['colorQ1', 'colorQ2'],
      parts: ['main', 'cuff'],
      starter: true,
    },
    {
      id: 'itemJeans',
      label: 'jeans',
      slot: 'legwear',
      colors: ['colorQ1'],
      parts: ['upper', 'lower', 'detail'],
      starter: true,
      overBoots: true,
    },
    {
      id: 'itemBoots',
      label: 'paddock boots',
      slot: 'boots',
      colors: ['colorQ2'],
      parts: ['main', 'detail'],
      starter: true,
    },
    {
      id: 'itemJacket',
      label: 'barn jacket',
      slot: 'jacket',
      colors: ['colorQ2'],
      parts: ['main'],
      starter: true,
    },
    {
      id: 'itemHat',
      label: 'western hat',
      slot: 'headwear',
      colors: ['colorQ2'],
      parts: ['main'],
      starter: true,
    },
    {
      id: 'itemShow',
      label: 'show jacket',
      slot: 'jacket',
      colors: ['colorQ1'],
      parts: ['jacket'],
      starter: false,
    },
  ],
  incompatiblePairs: [],
  defaultLook: {
    version: 1,
    base: 'baseQ1',
    skinTone: 'toneQ1',
    eyeColor: 'eyeQ1',
    hairStyle: 'styleQ1',
    hairLength: 'lengthQ1',
    hairColor: 'hairQ1',
    outfit: {
      shirt: { item: 'itemShirt', color: 'colorQ1', entry: null },
      legwear: { item: 'itemJeans', color: 'colorQ1', entry: null },
      boots: { item: 'itemBoots', color: 'colorQ2', entry: null },
      jacket: null,
      headwear: null,
    },
  },
  assets: [
    asset('fileBody', { kind: 'body', base: 'baseQ1', tone: 'toneQ1' }),
    asset('fileEyes', { kind: 'eyes', base: 'baseQ1' }),
    asset('fileHairBack', {
      kind: 'hair',
      base: 'baseQ1',
      style: 'styleQ1',
      length: 'lengthQ1',
      part: 'hairBack',
    }),
    asset('fileHairCrown', {
      kind: 'hair',
      base: 'baseQ1',
      style: 'styleQ1',
      length: 'lengthQ1',
      part: 'hairCrown',
    }),
    asset('fileShirt', { kind: 'item', base: 'baseQ1', item: 'itemShirt', part: 'main' }),
    asset('fileShirtCuff', { kind: 'item', base: 'baseQ1', item: 'itemShirt', part: 'cuff' }),
    asset('fileJacket', { kind: 'item', base: 'baseQ1', item: 'itemJacket', part: 'main' }),
    asset('fileHat', { kind: 'item', base: 'baseQ1', item: 'itemHat', part: 'main' }),
  ],
};

export const emptyOwnAvatar: OwnAvatar = { avatar: null, entries: [] };
