import { Outfit } from 'next/font/google';
import Link from 'next/link';
import { Conversation, Numbers, Week } from '@/components/landing/Parts';
import { PostDemo } from '@/components/landing/PostDemo';
import { Waves } from '@/components/landing/Waves';
import { Logo } from '@/components/ui/Logo';
import { APP_NAME } from '@/lib/contracts/brand';
import { VIDEO_UPLOAD } from '@/lib/contracts/post-checks';

/** The headings, as in the mobile app. */
const outfit = Outfit({ subsets: ['latin'], weight: ['500'], variable: '--font-outfit' });

const WIDTH = 'mx-auto w-full max-w-6xl px-4 sm:px-8';
const HEADING = 'font-display text-balance text-3xl font-medium leading-tight tracking-tight text-gray-900 sm:text-[2.6rem]';
const START =
  'inline-flex min-h-[3rem] items-center justify-center rounded-lg bg-brand-paper px-6 font-semibold text-brand-navy transition-colors hover:bg-brand-mist focus:outline-none focus:ring-2 focus:ring-white focus:ring-offset-2 focus:ring-offset-brand-navy';
const ON_NAVY = 'rounded text-white focus:outline-none focus:ring-2 focus:ring-white';

const FACTS = [
  {
    title: 'What you can connect',
    text: 'A Facebook Page you manage, and an Instagram business or creator account linked to it. Personal profiles cannot be connected.',
  },
  {
    title: 'What you can post',
    text: `Text, pictures, and videos of up to ${VIDEO_UPLOAD.maxBytes / 1024 / 1024} MB. On Facebook you choose whether a video becomes a Reel.`,
  },
  {
    title: 'What we never see',
    text: 'Your Facebook password. You sign in at Facebook itself, and you can disconnect at any time.',
  },
];

export default function HomePage() {
  return (
    <div className={`${outfit.variable} overflow-x-clip bg-white`}>
      <div className="relative isolate overflow-hidden bg-brand-navy">
        <header className={`${WIDTH} flex h-20 items-center justify-between gap-3`}>
          <p className="flex items-center gap-2.5 text-lg font-semibold text-white">
            <Logo />
            {APP_NAME}
          </p>
          <Link href="/auth/login" className={`${ON_NAVY} px-2 py-3 text-sm font-medium`}>
            Log in
          </Link>
        </header>

        <main className={`${WIDTH} grid items-center gap-32 pb-10 pt-6 sm:gap-36 lg:grid-cols-[minmax(0,1fr)_minmax(0,29rem)] lg:gap-16 lg:pb-16 lg:pt-10`}>
          <div className="lg:pb-40">
            <h1 className="font-display text-balance text-[2.6rem] font-medium leading-[1.05] tracking-tight text-white sm:text-6xl lg:text-[4.1rem]">
              <span className="block">Write it once.</span> Post it to Facebook and Instagram.
            </h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-brand-mist">
              For small businesses and creators. Plan your posts, answer comments and see what worked, all in one place.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link href="/auth/register" className={START}>
                Get started free
              </Link>
              <p className="text-sm text-brand-mist">No card needed</p>
            </div>
          </div>
          {/* On a phone the waves pass above the window, on a computer behind it */}
          <div className="relative lg:static">
            <Waves className="absolute -top-32 left-1/2 -z-10 h-56 w-screen -translate-x-1/2 sm:-top-36 sm:h-72 lg:bottom-0 lg:left-0 lg:top-auto lg:h-[26rem] lg:w-full lg:translate-x-0" />
            <PostDemo />
          </div>
        </main>
      </div>

      <section className={`${WIDTH} py-16 sm:pb-24`}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-16">
          <h2 className={`${HEADING} lg:max-w-md`}>Plan the week in one sitting</h2>
          <p className="max-w-md text-lg leading-relaxed text-gray-600">
            Pick a day and a time, and your posts go out by themselves. If plans change, move a post to another day.
          </p>
        </div>
        <div className="mt-10 sm:mt-14">
          <Week />
        </div>
      </section>

      <section className="bg-gray-50">
        <div className={`${WIDTH} grid gap-16 py-16 sm:py-24 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-24`}>
          <div>
            <h2 className={HEADING}>See who is still waiting for an answer</h2>
            <p className="mb-9 mt-4 max-w-md text-lg leading-relaxed text-gray-600">
              Your dashboard lists the open comments from both platforms. You answer without switching apps.
            </p>
            <Conversation />
          </div>
          <div>
            <h2 className={HEADING}>Know which posts worked</h2>
            <p className="mb-9 mt-4 max-w-md text-lg leading-relaxed text-gray-600">
              Views, reach and reactions for every post, so the next one is easier to choose.
            </p>
            <Numbers />
          </div>
        </div>
      </section>

      <section aria-label="Good to know" className={`${WIDTH} grid gap-10 py-16 sm:py-24 md:grid-cols-3 md:gap-12`}>
        {FACTS.map(({ title, text }) => (
          <div key={title}>
            <h2 className="font-display text-xl font-medium text-gray-900">{title}</h2>
            <p className="mt-2 leading-relaxed text-gray-600">{text}</p>
          </div>
        ))}
      </section>

      <div className="bg-brand-navy">
        <section className={`${WIDTH} flex flex-col items-start gap-8 py-16 sm:py-24 lg:flex-row lg:items-center lg:justify-between`}>
          <h2 className="font-display max-w-xl text-balance text-3xl font-medium leading-tight tracking-tight text-white sm:text-5xl">
            Your next post can be ready in a minute
          </h2>
          <Link href="/auth/register" className={START}>
            Get started free
          </Link>
        </section>
        <footer className={`${WIDTH} flex flex-wrap items-center justify-between gap-x-8 gap-y-2 pb-10 text-sm text-brand-mist`}>
          <p>
            © {new Date().getFullYear()} {APP_NAME}
          </p>
          <p>The bakery, its comments and its numbers are an example.</p>
        </footer>
      </div>
    </div>
  );
}
