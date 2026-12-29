/** The prices a player can ask for a horse, when listing it and when changing the price. */
const lowestSalePrice = 100;
const highestSalePrice = 9_999_999;

export const isSalePriceInRange = price => price >= lowestSalePrice && price <= highestSalePrice;

export const salePriceRangeMessage = 'Price must be between 100 and 9,999,999 EQ';
