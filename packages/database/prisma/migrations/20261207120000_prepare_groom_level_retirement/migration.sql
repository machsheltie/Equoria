-- Keep the old Prisma client working during Railway's rolling deployment.
-- The new client ignores the two legacy columns, so new inserts use defaults.
ALTER TABLE "grooms" ALTER COLUMN "speciality" SET DEFAULT 'general';
