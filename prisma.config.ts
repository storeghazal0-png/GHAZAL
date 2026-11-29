import { defineConfig } from '@prisma/config';
import dotenv from 'dotenv';

// Local scripts need the same Supabase connection used by Next.js.
// Load .env.local first, then keep .env as a fallback for CI/builds.
dotenv.config({ path: '.env.local' });
dotenv.config();

export default defineConfig({
  schema: 'prisma/schema.prisma',
  earlyAccess: true,
  datasource: {
    url: process.env.DIRECT_URL || process.env.DATABASE_URL || '',
  },
});
