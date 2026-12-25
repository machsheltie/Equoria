/** "1 piece", "3 pieces": a count of a themed material's pieces, in words players read. */
export function piecesLabel(count: number): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? 'piece' : 'pieces'}`;
}
