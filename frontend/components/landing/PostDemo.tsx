'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { PLATFORM_NAMES, PLATFORMS } from '@/lib/platforms';
import { canMove, useOnScreen } from './motion';
import { Picture, type PictureName } from './Pictures';
import { PlatformMark } from './PlatformMark';

type Platform = (typeof PLATFORMS)[number];

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const TIME = '7:00 AM';
const MAX_LENGTH = 220;

interface Example {
  picture: PictureName;
  text: string;
  day: number;
}
const EXAMPLES: Example[] = [
  { picture: 'bread', text: 'Fresh bread every morning from 7. Come early, it goes fast.', day: 4 },
  { picture: 'cake', text: 'Birthday this week? Order your cake by Tuesday.', day: 0 },
  { picture: 'shop', text: 'We are open this Saturday. Come in and say hello!', day: 5 },
];

/** How long each part of the show takes. */
const SHOW = { read: 1_900, press: 220, planned: 3_200, letters: 65, pause: 650 };
/** Written at once. One by one would keep a cheap phone too busy. */
const LETTERS = 2;

interface PreviewProps {
  platform: Platform;
  picture: PictureName;
  text: string;
  isChosen: boolean;
  isPlanned: boolean;
  onChoose: (isChosen: boolean) => void;
}

/** The text of the visitor, the way each platform shows it. */
function Preview({ platform, picture, text, isChosen, isPlanned, onChoose }: PreviewProps) {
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
      <div className={`relative ${faded}`}>
        <div key={picture} className="pop">
          <Picture name={picture} className="block aspect-[4/3] w-full" />
        </div>
        {isPlanned && isChosen && (
          <span aria-hidden className="pop absolute inset-0 m-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
        )}
      </div>
      {platform === 'instagram' && words}
    </div>
  );
}

/**
 * What the product does, to try before having an account. Nothing leaves this page. It plays by
 * itself until the visitor touches it, and then belongs to the visitor.
 */
export function PostDemo() {
  const id = useId();
  const frame = useRef<HTMLElement>(null);
  const isOnScreen = useOnScreen(frame);
  const [example, setExample] = useState(0);
  const [text, setText] = useState(EXAMPLES[0].text);
  const [chosen, setChosen] = useState<Record<Platform, boolean>>({ facebook: true, instagram: true });
  const [day, setDay] = useState(EXAMPLES[0].day);
  const [isPlanned, setIsPlanned] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPressed, setIsPressed] = useState(false);
  const targets = PLATFORMS.filter((platform) => chosen[platform]);

  useEffect(() => setIsPlaying(canMove()), []);

  useEffect(() => {
    if (!isPlaying || !isOnScreen) return;
    let timer: ReturnType<typeof setTimeout>;
    let isOver = false;
    const wait = (ms: number) => new Promise<void>((resolve) => (timer = setTimeout(resolve, ms)));
    const play = async () => {
      let current = example;
      // Off screen the show stops anywhere, so it goes on from a finished post
      setText(EXAMPLES[current].text);
      setDay(EXAMPLES[current].day);
      while (!isOver) {
        await wait(SHOW.read);
        setIsPressed(true);
        await wait(SHOW.press);
        setIsPressed(false);
        setIsPlanned(true);
        await wait(SHOW.planned);
        current = (current + 1) % EXAMPLES.length;
        const next = EXAMPLES[current];
        setIsPlanned(false);
        setExample(current);
        for (let length = 0; length < next.text.length + LETTERS; length += LETTERS) {
          setText(next.text.slice(0, length));
          await wait(SHOW.letters);
        }
        await wait(SHOW.pause);
        setDay(next.day);
      }
    };
    void play();
    // A step that waits is never finished, so nothing is changed after this
    return () => {
      isOver = true;
      clearTimeout(timer);
      setIsPressed(false);
    };
    // Only starting and stopping begins a new show, not its own steps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, isOnScreen]);

  /** From the first touch on, it belongs to the visitor. A half-written example is completed. */
  const takeOver = () => {
    if (!isPlaying) return;
    setIsPlaying(false);
    setText(EXAMPLES[example].text);
  };
  /** Every change is a new post, which is not planned yet. */
  const change = (apply: () => void) => {
    apply();
    setIsPlanned(false);
  };

  return (
    <section
      ref={frame}
      aria-label="Try it"
      onPointerDownCapture={takeOver}
      onFocusCapture={takeOver}
      // Changes inside never concern the rest of the page, so the browser need not look there
      className="mx-auto max-w-lg rounded-2xl bg-white p-4 shadow-2xl [contain:layout_paint] sm:p-6"
    >
      <div className="flex min-h-[1.5rem] items-baseline justify-between gap-3">
        <label htmlFor={`${id}-text`} className="text-sm font-medium text-gray-700">
          Write a post
        </label>
        {isPlaying && (
          <button type="button" className="rounded text-sm font-semibold text-blue-600 hover:text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500">
            Try it yourself
          </button>
        )}
      </div>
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
              picture={EXAMPLES[example].picture}
              text={text}
              isChosen={chosen[platform]}
              isPlanned={isPlanned}
              onChoose={(isChosen) => change(() => setChosen({ ...chosen, [platform]: isChosen }))}
            />
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-gray-700">When, at {TIME}</legend>
        <div className="relative mt-1.5 grid grid-cols-7 gap-1">
          {/* Slides to the chosen day */}
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 w-[calc((100%-1.5rem)/7)] rounded-lg bg-blue-600 transition-transform duration-500 ease-out"
            style={{ transform: `translateX(calc(${day} * (100% + 0.25rem)))` }}
          />
          {DAYS.map((name, index) => (
            <label
              key={name}
              className={`relative flex min-h-[2.75rem] cursor-pointer items-center justify-center rounded-lg text-sm font-medium transition-colors duration-300 focus-within:ring-2 focus-within:ring-blue-500 ${
                day === index ? 'text-white' : 'text-gray-700 hover:bg-gray-100'
              }`}
            >
              <input type="radio" name={`${id}-day`} checked={day === index} onChange={() => change(() => setDay(index))} className="sr-only" aria-label={name} />
              <span aria-hidden>{name.slice(0, 3)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {/* While it plays by itself, screen readers are not told about every step */}
      <div className="mt-4 flex min-h-[3.25rem] items-center" aria-live={isPlaying ? 'off' : 'polite'}>
        {isPlanned ? (
          <p className="pop text-sm text-gray-700">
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
            className={`min-h-[2.75rem] w-full rounded-lg bg-blue-600 px-4 font-medium text-white transition duration-200 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
              isPressed ? 'pressed' : ''
            }`}
          >
            {targets.length === 0 ? 'Choose where it goes' : 'Schedule it'}
          </button>
        )}
      </div>
    </section>
  );
}
