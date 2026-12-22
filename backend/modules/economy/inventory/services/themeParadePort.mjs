/**
 * themeParadePort.mjs (Equoria-ni6lx)
 *
 * A month's theme says which event Parades the game opens, and the competition module opens
 * them. Competition imports this module (the ledger), so economy cannot import competition
 * back without a cycle; the application layer (backend/app/routers.mjs) fills this port at
 * start-up instead, as the crafted tack and Clothiers ports are filled.
 */
import logger from '../../../../utils/logger.mjs';

let port = null;

/**
 * Fill the port (once, at start-up).
 * @param {{ openThemeParades: () => Promise<{ monthKey: string, openedAt: Date|null }>,
 *   isParadeDiscipline: (discipline: unknown) => boolean }} tools
 */
export function registerThemeParades(tools) {
  port = tools;
}

function tools() {
  if (!port) {
    throw new Error('The theme Parades port was not registered at start-up');
  }
  return port;
}

export const isParadeDiscipline = discipline => tools().isParadeDiscipline(discipline);

/**
 * After a theme is published or saved: if its month has begun, open its Parades now instead
 * of at the next hourly run (Q-DESK-968: "once the theme is published"). The theme is already
 * stored, so a failure here is logged, not returned; seasonalThemeParadesJob opens the set.
 * @param {object} theme a described theme
 * @returns {Promise<object>} the theme, with the time its Parades opened
 */
export async function openParadesOfPublishedTheme(theme) {
  if (theme.status !== 'published') {
    return theme;
  }
  try {
    const { monthKey, openedAt } = await tools().openThemeParades();
    return monthKey === theme.monthKey
      ? { ...theme, parades: { ...theme.parades, openedAt } }
      : theme;
  } catch (error) {
    logger.error(`[themeParades] opening after a theme save failed: ${error.message}`);
    return theme;
  }
}
