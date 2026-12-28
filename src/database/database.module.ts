import {
  Global,
  Inject,
  Injectable,
  Logger,
  Module,
  OnModuleDestroy,
} from '@nestjs/common';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

export const DATABASE = Symbol('DATABASE');
const POOL = Symbol('POOL');

export type Database = NodePgDatabase;

@Injectable()
class PoolCloser implements OnModuleDestroy {
  constructor(@Inject(POOL) private readonly pool: Pool) {}

  async onModuleDestroy() {
    await this.pool.end();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: POOL,
      useFactory: () => {
        const logger = new Logger('Database');
        const connectionString = process.env.DATABASE_URL;
        if (!connectionString) {
          logger.warn('DATABASE_URL is not set, so the tasks API will fail');
        }
        // The pool connects on first use, so the rest of the app can start
        // without a database.
        const pool = new Pool({ connectionString });
        pool.on('error', (error) => logger.error(error.message, error.stack));
        return pool;
      },
    },
    {
      provide: DATABASE,
      inject: [POOL],
      useFactory: (pool: Pool): Database => drizzle(pool),
    },
    PoolCloser,
  ],
  exports: [DATABASE],
})
export class DatabaseModule {}
