/**
 * How many letters a priced button of the ring holds (Equoria-aqxv4.6). The button has one
 * size for every price, and ringPanel.css draws a long one smaller, on the one line.
 */
import type { CSSProperties } from 'react';

export const priceLetters = (label: string) =>
  ({ '--ring-letters': label.length }) as CSSProperties;
