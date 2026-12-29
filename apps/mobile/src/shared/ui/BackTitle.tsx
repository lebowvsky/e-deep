import { Stack, useRoute } from 'expo-router';
import { useNavigationState } from 'expo-router/react-navigation';

/**
 * iOS: names what « back » leads to, by route of the stack. The pages of a dive and of a site keep
 * an empty bar title until they scroll, which the system would not know how to name.
 */
export function BackTitle({ titles }: { titles: Readonly<Record<string, string>> }) {
  const { key } = useRoute();
  const previous = useNavigationState(
    ({ routes }) => routes[routes.findIndex((route) => route.key === key) - 1]?.name,
  );
  const title = previous === undefined ? undefined : titles[previous];
  return title === undefined ? null : <Stack.Screen options={{ headerBackTitle: title }} />;
}
