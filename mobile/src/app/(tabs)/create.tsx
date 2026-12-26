import { Redirect } from 'expo-router';

/** The centre tab opens the composer instead; this only handles a direct link to it. */
export default function Create() {
  return <Redirect href="/compose" />;
}
