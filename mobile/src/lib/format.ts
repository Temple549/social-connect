import { format, isToday, isTomorrow, isYesterday } from 'date-fns';
import type { Content, Platform } from './contracts';

export const platformName: Record<Platform, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
};

export function formatWhen(value: string | Date): string {
  const date = new Date(value);
  const time = format(date, 'p');
  if (isToday(date)) return `Today, ${time}`;
  if (isTomorrow(date)) return `Tomorrow, ${time}`;
  if (isYesterday(date)) return `Yesterday, ${time}`;
  return `${format(date, 'd MMM yyyy')}, ${time}`;
}

export function describeWhen(content: Content): string {
  return content.scheduledAt && content.status !== 'draft'
    ? formatWhen(content.scheduledAt)
    : `Created ${formatWhen(content.createdAt).replace(/^[TY]/, (letter) => letter.toLowerCase())}`;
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
