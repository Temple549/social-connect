import { CALENDAR_CAPTION_LENGTH } from '../contracts';

/** The start of a text, for lists. Cut by character, so an emoji is never cut in half. */
export function excerptOf(text: string): string {
  return [...text].slice(0, CALENDAR_CAPTION_LENGTH).join('');
}
