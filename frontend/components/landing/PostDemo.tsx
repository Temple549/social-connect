'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import { PLATFORM_NAMES, PLATFORMS } from '@/lib/platforms';
import { Picture } from './Pictures';
import { PlatformMark } from './PlatformMark';

type Platform = (typeof PLATFORMS)[number];

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const TIME = '7:00 AM';
const MAX_LENGTH = 220;

interface PreviewProps {
  platform: Platform;
  text: string;
  isChosen: boolean;
  onChoose: (isChosen: boolean) => void;
}

/** The text of the visitor, the way each platform shows it. */
function Preview({ platform, text, isChosen, onChoose }: PreviewProps) {
  const faded = `transition-opacity duration-300 ${isChosen ? '' : 'opacity-30'}`;
  const words = (
    <div className={`px-3 py-2 ${faded}`}>
      <p className="line-clamp-3 min-h-[3.45rem] whitespace-pre-wrap break-words text-[13px] leading-[1.15rem] text-gray-900">
        {platform === 'instagram' && <span className="font-semibold">mamabakes </span>}
        {text}
      </p>
    </div>
  );
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-gray-200">
      <label className="flex min-h-[2.75rem] cursor-pointer items-center gap-2 px-3 text-sm font-semibold text-gray-900">
        <input
          type="checkbox"
          checked={isChosen}
          onChange={(event) => onChoose(event.target.checked)}
          className="h-4 w-4 flex-shrink-0 rounded border-gray-300 text-blue-600 focus:ring-2 focus:ring-blue-500"
        />
        <span className="min-w-0 flex-1 truncate">{PLATFORM_NAMES[platform]}</span>
        {/* The smallest phones have room for the name only */}
        <span className="hidden min-[360px]:block">
          <PlatformMark platform={platform} />
        </span>
      </label>
      {platform === 'facebook' && words}
      <Picture name="bread" className={`block aspect-[4/3] w-full ${faded}`} />
      {platform === 'instagram' && words}
    </div>
  );
}

/** What the product does, to try before having an account. Nothing leaves this page. */
export function PostDemo() {
  const id = useId();
  const [text, setText] = useState('Fresh bread every morning from 7. Come early, it goes fast.');
  const [chosen, setChosen] = useState<Record<Platform, boolean>>({ facebook: true, instagram: true });
  const [day, setDay] = useState(4);
  const [isPlanned, setIsPlanned] = useState(false);
  const targets = PLATFORMS.filter((platform) => chosen[platform]);
  /** Every change is a new post, which is not planned yet. */
  const change = (apply: () => void) => {
    apply();
    setIsPlanned(false);
  };

  return (
    <section aria-label="Try it" className="mx-auto max-w-lg rounded-2xl bg-white p-4 shadow-2xl sm:p-6">
      <label htmlFor={`${id}-text`} className="block text-sm font-medium text-gray-700">
        Write a post
      </label>
      <textarea
        id={`${id}-text`}
        rows={2}
        maxLength={MAX_LENGTH}
        value={text}
        onChange={(event) => change(() => setText(event.target.value))}
        className="mt-1.5 block w-full resize-none rounded-lg border border-gray-300 px-3 py-2 text-base focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500"
      />

      <fieldset className="mt-4">
        <legend className="sr-only">Where it goes</legend>
        <div className="grid grid-cols-2 gap-3">
          {PLATFORMS.map((platform) => (
            <Preview
              key={platform}
              platform={platform}
              text={text}
              isChosen={chosen[platform]}
              onChoose={(isChosen) => change(() => setChosen({ ...chosen, [platform]: isChosen }))}
            />
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-gray-700">When, at {TIME}</legend>
        <div className="mt-1.5 grid grid-cols-7 gap-1">
          {DAYS.map((name, index) => (
            <label
              key={name}
              className={`flex min-h-[2.75rem] cursor-pointer items-center justify-center rounded-lg text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-blue-500 ${
                day === index ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              <input type="radio" name={`${id}-day`} checked={day === index} onChange={() => change(() => setDay(index))} className="sr-only" aria-label={name} />
              <span aria-hidden>{name.slice(0, 3)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-4 flex min-h-[3.25rem] items-center" aria-live="polite">
        {isPlanned ? (
          <p className="text-sm text-gray-700">
            <span className="font-semibold text-gray-900">
              Planned for {DAYS[day]} at {TIME} on {targets.map((platform) => PLATFORM_NAMES[platform]).join(' and ')}.
            </span>{' '}
            This was a try.{' '}
            <Link href="/auth/register" className="font-semibold text-blue-600 underline underline-offset-2 hover:text-blue-700">
              Do it for real
            </Link>
          </p>
        ) : (
          <button
            type="button"
            disabled={targets.length === 0}
            onClick={() => setIsPlanned(true)}
            className="min-h-[2.75rem] w-full rounded-lg bg-blue-600 px-4 font-medium text-white transition-colors hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {targets.length === 0 ? 'Choose where it goes' : 'Schedule it'}
          </button>
        )}
      </div>
    </section>
  );
}
