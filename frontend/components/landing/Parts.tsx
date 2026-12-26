import { CountUp, Entrance, WhileSeen } from './motion';
import { Picture, type PictureName } from './Pictures';
import { PlatformMark } from './PlatformMark';
import { step } from './step';

type Platform = 'facebook' | 'instagram';

interface PlannedPost {
  picture: PictureName;
  time: string;
  on: Platform[];
  /** This one is dragged to the next day and back, as long as somebody looks. */
  isDragged?: boolean;
}
const WEEK: Array<{ day: string; posts: PlannedPost[] }> = [
  { day: 'Mon', posts: [{ picture: 'bread', time: '7 AM', on: ['facebook', 'instagram'] }] },
  { day: 'Tue', posts: [] },
  { day: 'Wed', posts: [{ picture: 'cake', time: '12 PM', on: ['instagram'], isDragged: true }] },
  { day: 'Thu', posts: [] },
  { day: 'Fri', posts: [{ picture: 'bread', time: '7 AM', on: ['facebook', 'instagram'] }, { picture: 'cake', time: '5 PM', on: ['facebook'] }] },
  { day: 'Sat', posts: [{ picture: 'shop', time: '10 AM', on: ['facebook', 'instagram'] }] },
  { day: 'Sun', posts: [] },
];

export function Week() {
  return (
    <WhileSeen>
      <Entrance>
        <ol aria-label="Example of a week" className="grid grid-cols-7 border-t border-gray-200">
          {WEEK.map(({ day, posts }, column) => (
            <li key={day} className="min-h-[11rem] min-w-0 border-l border-gray-200 px-1 pb-4 pt-3 first:border-l-0 sm:min-h-[15rem] sm:px-3">
              <p className="text-[13px] font-medium text-gray-600 sm:text-sm">{day}</p>
              {posts.map(({ picture, time, on, isDragged }, row) => (
                <div key={time} className="pops mt-3" style={step(column + row * 2)}>
                  <div className={isDragged ? 'dragged' : undefined}>
                    <Picture name={picture} className="block aspect-square w-full rounded-md sm:aspect-[4/3] sm:rounded-lg" />
                    <p className="mt-1 text-[13px] text-gray-900 sm:text-sm">{time}</p>
                    <p className="mt-0.5 flex gap-px sm:gap-1">
                      {on.map((platform) => (
                        <PlatformMark key={platform} platform={platform} named />
                      ))}
                    </p>
                    {isDragged && (
                      <svg aria-hidden viewBox="0 0 24 24" className="hand h-6 w-6 sm:h-7 sm:w-7">
                        <path d="M5 2.5v17l4.6-4.2 3 6.6 3-1.4-2.9-6.4 6.3-.5z" fill="#111827" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
                      </svg>
                    )}
                  </div>
                </div>
              ))}
            </li>
          ))}
        </ol>
      </Entrance>
    </WhileSeen>
  );
}

const COMMENTS: Array<{ on: Platform; from: string; text: string; answer?: string }> = [
  { on: 'instagram', from: 'chidi.eats', text: 'Do you deliver on Sundays?', answer: 'Yes, until 2 PM. Tell us your street!' },
  { on: 'facebook', from: 'Ngozi A.', text: 'How much is the big one?' },
];

export function Conversation() {
  return (
    <Entrance>
      <ul aria-label="Example of comments" className="space-y-5">
        {COMMENTS.map(({ on, from, text, answer }, n) => (
          // The second question comes when the first one is answered
          <li key={from} className="pops" style={step(n * 22)}>
            <p className="flex items-center gap-2 text-sm font-semibold text-gray-900">
              <PlatformMark platform={on} named />
              {from}
            </p>
            <p className="mt-1.5 w-fit max-w-full rounded-2xl rounded-tl-sm bg-gray-100 px-4 py-2.5 text-gray-900">{text}</p>
            {answer ? (
              <div className="relative mt-2">
                <p className="pops ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-blue-600 px-4 py-2.5 text-white" style={step(18)}>
                  {answer}
                </p>
                <span aria-hidden className="dots absolute right-0 top-0 items-center gap-1.5 rounded-2xl rounded-br-sm bg-blue-600 px-4 py-[1.05rem]">
                  {[0, 1, 2].map((dot) => (
                    <i key={dot} className="block h-1.5 w-1.5 rounded-full bg-brand-paper" style={step(dot)} />
                  ))}
                </span>
              </div>
            ) : (
              <p className="soft-pulse mt-2 text-sm font-medium text-blue-600">Waiting for your answer</p>
            )}
          </li>
        ))}
      </ul>
    </Entrance>
  );
}

const NUMBERS: Array<{ picture: PictureName; name: string; views: number }> = [
  { picture: 'cake', name: 'Birthday cakes', views: 1240 },
  { picture: 'bread', name: 'Fresh bread', views: 860 },
  { picture: 'shop', name: 'Open on Saturday', views: 410 },
];

export function Numbers() {
  const most = Math.max(...NUMBERS.map(({ views }) => views));
  return (
    <Entrance>
      <ul aria-label="Example of views" className="space-y-5">
        {NUMBERS.map(({ picture, name, views }, n) => (
          <li key={name} className="flex items-center gap-4">
            <div className="pops flex-shrink-0" style={step(n)}>
              <Picture name={picture} className="h-14 w-14 rounded-lg" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="flex justify-between gap-3 text-sm">
                <span className="truncate font-medium text-gray-900">{name}</span>
                <span className="tabular-nums text-gray-700">
                  <CountUp to={views} /> views
                </span>
              </p>
              <div className="grows mt-2 h-2.5 rounded-full bg-blue-600" style={{ width: `${(views / most) * 100}%`, ...step(n) }} />
            </div>
          </li>
        ))}
      </ul>
    </Entrance>
  );
}
