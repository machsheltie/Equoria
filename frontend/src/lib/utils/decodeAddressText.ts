/** An encoded piece of an address as it reads; as it was typed when it cannot be decoded. */
export function decodeAddressText(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
