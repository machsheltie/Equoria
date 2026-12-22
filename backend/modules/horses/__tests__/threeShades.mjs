// A combined coat's row in the American breeds' shade tables: light, standard and dark at 30, 40 and 30 in a hundred
// (the standard shade is the bare name). [color, the loci that make it, shade shares].
export const threeShades = (color, loci) => [
  color,
  loci,
  { [`${color} / light`]: 30, [color]: 40, [`${color} / dark`]: 30 },
];
