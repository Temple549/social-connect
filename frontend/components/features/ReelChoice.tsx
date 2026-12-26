import { useId } from 'react';
import { REEL_LIMITS } from '@/lib/contracts';

interface ReelChoiceProps {
  asReel: boolean;
  onChange: (asReel: boolean) => void;
}

const CHOICES = [
  { asReel: false, name: 'Video', hint: 'Any shape, short or long' },
  { asReel: true, name: 'Reel', hint: `Upright, ${REEL_LIMITS.minSeconds} to ${REEL_LIMITS.maxSeconds} seconds` },
];

/** How a video appears on Facebook. Instagram offers no choice: a video is always a Reel there. */
export function ReelChoice({ asReel, onChange }: ReelChoiceProps) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-gray-700">Show it on Facebook as</legend>
      <div className="grid grid-cols-2 gap-3">
        {CHOICES.map((choice) => (
          <label
            key={choice.name}
            className={`flex cursor-pointer items-start gap-2 rounded-lg border-2 p-3 focus-within:ring-2 focus-within:ring-blue-500 ${
              asReel === choice.asReel ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-white hover:border-gray-300'
            }`}
          >
            <input
              type="radio"
              name={name}
              checked={asReel === choice.asReel}
              onChange={() => onChange(choice.asReel)}
              className="mt-0.5 h-4 w-4 border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-gray-900">{choice.name}</span>
              <span className="block text-xs text-gray-500">{choice.hint}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
