import * as dotenv from 'dotenv';

dotenv.config();

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) {
  throw new Error('TEST_DATABASE_URL is not set (see .env.example)');
}
if (!/test/i.test(new URL(testUrl).pathname)) {
  throw new Error(
    'The database name in TEST_DATABASE_URL must contain "test" - the e2e tests TRUNCATE all tables',
  );
}
process.env.DATABASE_URL = testUrl;
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
