import { Redirect } from 'expo-router';

// No session yet: every launch goes to the sign-in (M0, phase 6 decides with the stored token).
export default function Index() {
  return <Redirect href="/login" />;
}
