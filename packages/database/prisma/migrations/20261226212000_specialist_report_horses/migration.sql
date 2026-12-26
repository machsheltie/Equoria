-- Equoria-omqzc.4: the mare and the stallion a Breeding Specialist's report is about. Apart from
-- 20261226211000 so that no file locks both "User" and "horses".

BEGIN;

-- AddForeignKey
ALTER TABLE "specialist_reports" ADD CONSTRAINT "specialist_reports_mareId_fkey" FOREIGN KEY ("mareId") REFERENCES "horses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "specialist_reports" ADD CONSTRAINT "specialist_reports_stallionId_fkey" FOREIGN KEY ("stallionId") REFERENCES "horses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
