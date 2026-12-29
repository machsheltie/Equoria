/** "1 piece", "3 pieces": a count of a themed material's pieces, in words players read. */
export function piecesLabel(count: number): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? 'piece' : 'pieces'}`;
}

/**
 * What a recipe the workshop cannot make yet says: how many more pieces open it
 * (Q-DESK-1074 A). An older server sends no count; its own words stand then.
 */
export function piecesToGoLine({
  piecesToGo,
  lockReason,
}: {
  piecesToGo?: number;
  lockReason?: string;
}): string | undefined {
  if (piecesToGo === undefined) return lockReason;
  const more = `${piecesToGo.toLocaleString('en-US')} more ${piecesToGo === 1 ? 'piece' : 'pieces'}`;
  return `Make ${more} of tack here and your workshop can make this.`;
}
