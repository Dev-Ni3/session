require('dotenv/config');

/** @type {import('drizzle-kit').Config} */
module.exports = {
  dialect: 'postgresql',
  schema: './src/tasks/tasks.schema.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL },
};
