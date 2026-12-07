/**
 * Largest value a Postgres Int column holds. An id above it would reach Prisma
 * and answer 500, so every id validator caps at this (Equoria-939jg, Equoria-16tb5,
 * Equoria-6xoa0). Shared here so modules never import another module's routes.
 */
export const maxPostgresInt = 2147483647;
