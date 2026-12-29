import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { queryClient } from '@/shared/lib/query/queryClient';

import { SITE_ZOOM } from './camera';
import { BASEMAP_STYLE_URL } from './mapStyle';
import { MiniMap } from './MiniMap';

jest.mock('@maplibre/maplibre-react-native', (): object =>
  jest.requireActual('@/shared/ui/map/testing/maplibre'),
);
jest.mock('expo-router', () => ({ useIsFocused: () => true }));

const served = jest.spyOn(globalThis, 'fetch');
const STYLE = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
  layers: [{ id: 'background', type: 'background' }],
};
const REVELLATA = { latitude: 42.5836, longitude: 8.7252 };
const NAME = 'Carte, position du site';
const HIDDEN = { includeHiddenElements: true };

const miniMap = (position = REVELLATA) => (
  <QueryClientProvider client={queryClient}>
    <MiniMap position={position} />
  </QueryClientProvider>
);

beforeEach(() => {
  queryClient.clear();
  served.mockReset();
  served.mockResolvedValue(new Response(JSON.stringify(STYLE)));
});

it('shows where the site is, still, with who makes the map', async () => {
  const { rerender } = await render(miniMap());

  expect(await screen.findByRole('image', { name: NAME })).toBeOnTheScreen();
  expect(served.mock.lastCall?.[0]).toBe(BASEMAP_STYLE_URL);
  expect(screen.getByRole('link', { name: /OpenStreetMap/ })).toBeOnTheScreen();
  expect(screen.getByTestId('map', HIDDEN)).toHaveProp('dragPan', false);
  expect(screen.getByTestId('map', HIDDEN)).toHaveProp('touchZoom', false);
  const cameraStart = () => screen.getByTestId('camera', HIDDEN).props.initialViewState as unknown;
  expect(cameraStart()).toEqual({ center: [8.7252, 42.5836], zoom: SITE_ZOOM });

  // Moved on the web.
  await rerender(miniMap({ latitude: 43, longitude: 5 }));
  expect(cameraStart()).toEqual({ center: [5, 43], zoom: SITE_ZOOM });
});

it('is not there without a network', async () => {
  served.mockRejectedValue(new TypeError('Network request failed'));
  await render(miniMap());
  await waitFor(() => expect(screen.queryByTestId('mini-map')).toBeNull());
});

it('goes when the native map cannot draw it', async () => {
  await render(miniMap());
  await fireEvent(await screen.findByTestId('map', HIDDEN), 'didFailLoadingMap');
  expect(screen.queryByTestId('mini-map')).toBeNull();
});
