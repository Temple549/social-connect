import type { PostIssue } from '@/lib/contracts';

/** What stops a post, and what is only worth knowing. The words carry the meaning, not the colour. */
export function PostIssues({ issues }: { issues: PostIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <ul className="space-y-1">
      {issues.map(({ platform, code, severity, message }) => (
        <li key={`${platform}-${code}`} className={`text-sm ${severity === 'stop' ? 'text-red-700' : 'text-yellow-800'}`}>
          <span className="font-semibold">{severity === 'stop' ? 'Fix this: ' : 'Note: '}</span>
          {message}
        </li>
      ))}
    </ul>
  );
}
