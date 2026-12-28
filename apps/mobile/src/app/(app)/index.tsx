import { Redirect } from 'expo-router';

/** `/`, where the sign-in leads: the first tab. */
export default function HomeRoute() {
  return <Redirect href="/dives" />;
}
