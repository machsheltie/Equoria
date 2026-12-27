/** The two breed registry reads (Equoria-2xni0.1), for any signed-in player. */
import { AppError, DatabaseError, NotFoundError, ValidationError } from '../../../errors/index.mjs';
import logger from '../../../utils/logger.mjs';
import { InvalidCursorError } from '../../../utils/paginationHelper.mjs';
import {
  getBreedRegistryBook,
  listRegistryBooksOfPlayer,
} from '../services/breedRegistryService.mjs';

/** GET /api/v1/breeds/registry/mine */
export async function getMyRegistryBooks(req, res, next) {
  try {
    res.json({ success: true, data: { books: await listRegistryBooksOfPlayer(req.user.id) } });
  } catch (error) {
    logger.error(`[breedRegistryController.getMyRegistryBooks] ${error.message}`);
    next(new DatabaseError('Failed to retrieve the breed registry', error));
  }
}

/** GET /api/v1/breeds/registry/:id?cursor= */
export async function getRegistryBook(req, res, next) {
  try {
    const breedId = Number(req.params.id);
    const book = await getBreedRegistryBook(breedId, { cursor: req.query.cursor || null });
    if (!book) {
      throw new NotFoundError('Breed', breedId);
    }
    res.json({ success: true, data: book });
  } catch (error) {
    if (error instanceof InvalidCursorError) {
      return next(new ValidationError(error.message, 'cursor'));
    }
    if (AppError.isAppError(error)) {
      return next(error);
    }
    logger.error(`[breedRegistryController.getRegistryBook] ${error.message}`);
    next(new DatabaseError('Failed to retrieve the breed registry', error));
  }
}
