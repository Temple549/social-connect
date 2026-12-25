import type { Content, Platform } from './contracts';
import { dayAfter, dayIn, formatInZone } from './contracts/zoned-time';

export const platformName: Record<Platform, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
};

/** For example "Today, 3:21 PM" or "Jan 12, 2027, 9:00 AM", in the given zone. */
export function whenIn(zone: string, value: string | Date, now = new Date()): string {
  const day = dayIn(zone, value);
  const today = dayIn(zone, now);
  const name =
    day === today
      ? 'Today'
      : day === dayAfter(today)
        ? 'Tomorrow'
        : dayAfter(day) === today
          ? 'Yesterday'
          : null;
  return name ? `${name}, ${formatInZone(zone, value, 'time')}` : formatInZone(zone, value, 'dateTime');
}

export function captionPreview(content: Content): string {
  return content.caption?.replace(/\s+/g, ' ').trim() || 'No caption';
}

/** Asks Cloudinary for a small square version instead of downloading the full photo. */
export function thumbnailUrl(url: string): string {
  return url.includes('res.cloudinary.com')
    ? url.replace('/upload/', '/upload/c_fill,w_240,h_240,q_auto,f_auto/')
    : url;
}

export const formatNumber = (value: number) => value.toLocaleString();

/** Money in the ad account's own currency; a plain number when Meta did not say which. */
export function formatMoney(value: number, currency: string | null): string {
  return currency
    ? new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency,
        currencyDisplay: 'narrowSymbol',
      }).format(value)
    : value.toFixed(2);
}
