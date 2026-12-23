import { createHmac } from 'node:crypto';
import env from '../config/env';

/**
 * Prove to Meta that a call comes from our server, not from someone with a stolen token.
 * The optional appsecret_time is left out: Meta refuses it when our clock is even seconds ahead.
 */
export function signRequest(url: URL, accessToken: string): void {
  const proof = createHmac('sha256', env.META_APP_SECRET).update(accessToken).digest('hex');
  url.searchParams.set('appsecret_proof', proof);
}
