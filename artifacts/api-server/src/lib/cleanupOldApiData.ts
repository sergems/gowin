import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { logger } from "./logger";

const RETENTION_DAYS = 60;

export async function cleanupOldApiData(): Promise<{ deletedFixtures: number }> {
  try {
    // Delete old finished/cancelled fixtures that have no bet selections.
    // Markets and odds are removed by FK cascades from fixtures.
    const result = await db.execute(sql`
      WITH deletable AS (
        SELECT f.id
        FROM fixtures f
        WHERE f.status IN ('finished', 'cancelled')
          AND f.start_time < NOW() - make_interval(days => ${RETENTION_DAYS})
          AND NOT EXISTS (
            SELECT 1 FROM bet_selections bs WHERE bs.fixture_id = f.id
          )
        ORDER BY f.start_time ASC
        LIMIT 5000
      )
      DELETE FROM fixtures f
      USING deletable d
      WHERE f.id = d.id
      RETURNING f.id
    `);

    const deletedFixtures = result.rows?.length ?? 0;
    if (deletedFixtures > 0) {
      logger.info({ deletedFixtures, retentionDays: RETENTION_DAYS }, "Old API fixture data cleanup complete");
    }
    return { deletedFixtures };
  } catch (err) {
    logger.error({ err }, "Old API fixture data cleanup failed");
    return { deletedFixtures: 0 };
  }
}
