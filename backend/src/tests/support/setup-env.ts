import { rateLimitConfig } from '../../config/rate-limits';
import { applyTestEnvironment } from './test-environment';

// Preloaded by `npm test` so it runs before any module reads backend/.env.
applyTestEnvironment();
// Every suite comes from the same address, and some share Redis
Object.assign(rateLimitConfig, { prefix: `attempts-test-${process.pid}-${Date.now()}`, newAccountsPerHour: 1_000 });
