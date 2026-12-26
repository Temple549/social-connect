import { Picture, type PictureName } from './Pictures';
import { PlatformMark } from './PlatformMark';

type Platform = 'facebook' | 'instagram';

const WEEK: Array<{ day: string; posts: Array<{ picture: PictureName; time: string; on: Platform[] }> }> = [
  { day: 'Mon', posts: [{ picture: 'bread', time: '7 AM', on: ['facebook', 'instagram'] }] },
  { day: 'Tue', posts: [] },
  { day: 'Wed', posts: [{ picture: 'cake', time: '12 PM', on: ['instagram'] }] },
  { day: 'Thu', posts: [] },
  { day: 'Fri', posts: [{ picture: 'bread', time: '7 AM', on: ['facebook', 'instagram'] }, { picture: 'cake', time: '5 PM', on: ['facebook'] }] },
  { day: 'Sat', posts: [{ picture: 'shop', time: '10 AM', on: ['facebook', 'instagram'] }] },
  { day: 'Sun', posts: [] },
];

export function Week() {
  return (
    <ol aria-label="Example of a week" className="grid grid-cols-7 border-t border-gray-200">
      {WEEK.map(({ day, posts }) => (
        <li key={day} className="min-h-[11rem] min-w-0 border-l border-gray-200 px-1 pb-4 pt-3 first:border-l-0 sm:min-h-[15rem] sm:px-3">
          <p className="text-[13px] font-medium text-gray-600 sm:text-sm">{day}</p>
          {posts.map(({ picture, time, on }) => (
            <div key={time} className="mt-3">
              <Picture name={picture} className="block aspect-square w-full rounded-md sm:aspect-[4/3] sm:rounded-lg" />
              <p className="mt-1 text-[13px] text-gray-900 sm:text-sm">{time}</p>
              <p className="mt-0.5 flex gap-px sm:gap-1">
                {on.map((platform) => (
                  <PlatformMark key={platform} platform={platform} named />
                ))}
              </p>
            </div>
          ))}
        </li>
      ))}
    </ol>
  );
}

const COMMENTS: Array<{ on: Platform; from: string; text: string; answer?: string }> = [
  { on: 'instagram', from: 'chidi.eats', text: 'Do you deliver on Sundays?', answer: 'Yes, until 2 PM. Tell us your street!' },
  { on: 'facebook', from: 'Ngozi A.', text: 'How much is the big one?' },
];

export function Conversation() {
  return (
    <ul aria-label="Example of comments" className="space-y-5">
      {COMMENTS.map(({ on, from, text, answer }) => (
        <li key={from}>
          <p className="flex items-center gap-2 text-sm font-semibold text-gray-900">
            <PlatformMark platform={on} named />
            {from}
          </p>
          <p className="mt-1.5 w-fit max-w-full rounded-2xl rounded-tl-sm bg-gray-100 px-4 py-2.5 text-gray-900">{text}</p>
          {answer ? (
            <p className="ml-auto mt-2 w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-blue-600 px-4 py-2.5 text-white">{answer}</p>
          ) : (
            <p className="mt-2 text-sm font-medium text-blue-600">Waiting for your answer</p>
          )}
        </li>
      ))}
    </ul>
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
    <ul aria-label="Example of views" className="space-y-5">
      {NUMBERS.map(({ picture, name, views }) => (
        <li key={name} className="flex items-center gap-4">
          <Picture name={picture} className="h-14 w-14 flex-shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1">
            <p className="flex justify-between gap-3 text-sm">
              <span className="truncate font-medium text-gray-900">{name}</span>
              <span className="tabular-nums text-gray-700">{views.toLocaleString('en-US')} views</span>
            </p>
            <div className="mt-2 h-2.5 rounded-full bg-blue-600" style={{ width: `${(views / most) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
