/** Words from the example files. A real key does not contain them. */
const SAMPLE = /your[-_ ]|change[-_ ](this|in|me)|generate-a|example\.|yourdomain|dev-secret|placeholder|@resend\.dev/i;
/** Hosts that give every customer a name below their own. Browsers treat each as a website of its own. */
const SHARED_HOST = /\.(railway\.app|onrender\.com|vercel\.app|fly\.dev|herokuapp\.com|netlify\.app)$/;

const REQUIRED = [
  'MONGODB_URI',
  'JWT_ACCESS_SECRET',
  'META_TOKEN_ENCRYPTION_KEY',
  'META_APP_ID',
  'META_APP_SECRET',
  'META_OAUTH_REDIRECT_URI',
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
  'RESEND_API_KEY',
  'MAIL_FROM',
  'ALERT_EMAIL',
  'FRONTEND_URL',
  'REDIS_HOST',
  'TRUSTED_PROXIES',
] as const;

const urlOf = (value: string): URL | null => (URL.canParse(value) ? new URL(value) : null);
/** For example "example.com" of "api.example.com". */
const mainDomain = (host: string): string => host.split('.').slice(-2).join('.');

/**
 * What is wrong with the settings of a public server, for the person who starts it. It names the
 * settings and never shows a value, because this ends up in a log.
 */
export function productionProblems(settings: Readonly<Record<string, string | undefined>>): string[] {
  const problems: string[] = [];
  const read = (name: string) => settings[name]?.trim() ?? '';
  const missing = new Set<string>(REQUIRED.filter((name) => !read(name)));
  for (const name of REQUIRED) {
    if (missing.has(name)) problems.push(`${name} is missing.`);
    else if (SAMPLE.test(read(name))) problems.push(`${name} still has the value from the example.`);
  }
  const check = (name: string, isRight: (value: string) => boolean, problem: string) => {
    if (!missing.has(name) && !isRight(read(name))) problems.push(`${name} ${problem}`);
  };

  check('JWT_ACCESS_SECRET', (value) => value.length >= 32, 'must have at least 32 characters.');
  check('TRUSTED_PROXIES', (value) => /^[0-5]$/.test(value), 'must be the number of proxies before this server, from 0 to 5.');
  check('ALERT_EMAIL', (value) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value), 'must be one email address.');
  check('MAIL_FROM', (value) => /^(?:[^<>]+<[^\s@<>]+@[^\s@<>]+>|[^\s@<>]+@[^\s@<>]+)$/.test(value), 'must be an email address, with or without a name before it.');

  // Without a name MongoDB silently uses a database called "test"
  check('MONGODB_URI', (value) => /^mongodb(\+srv)?:\/\/[^/]+\/[^/?]+/.test(value), 'must name the database, as in mongodb+srv://…/socialconnect.');
  const password = /^mongodb(?:\+srv)?:\/\/[^:/]+:([^@]*)@/.exec(read('MONGODB_URI'))?.[1];
  if (password === undefined ? !missing.has('MONGODB_URI') : password.length < 12) {
    problems.push('MONGODB_URI needs a user with a password of at least 12 characters.');
  }

  const website = urlOf(read('FRONTEND_URL'));
  check('FRONTEND_URL', (value) => website?.protocol === 'https:' && website.origin === value, 'must be the https address of the website, without anything after the name.');
  const callback = urlOf(read('META_OAUTH_REDIRECT_URI'));
  const callbackPath = `/api/${read('API_VERSION') || 'v1'}/social-accounts/meta/callback`;
  check(
    'META_OAUTH_REDIRECT_URI',
    () => callback?.protocol === 'https:' && callback.pathname === callbackPath && !callback.search,
    `must be the https address of this server, followed by ${callbackPath}.`
  );
  // The sign-in cookie is sent only between addresses of one main domain
  if (
    website &&
    callback &&
    website.hostname !== callback.hostname &&
    (mainDomain(website.hostname) !== mainDomain(callback.hostname) || SHARED_HOST.test(website.hostname))
  ) {
    problems.push('FRONTEND_URL and META_OAUTH_REDIRECT_URI must be on the same main domain, or nobody stays signed in.');
  }
  return problems;
}
