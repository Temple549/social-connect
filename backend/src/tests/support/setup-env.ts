import { applyTestEnvironment } from './test-environment';

// Preloaded by `npm test` so it runs before any module reads backend/.env.
applyTestEnvironment();
