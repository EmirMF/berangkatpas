jest.mock('react-native-webview', () => ({ WebView: 'WebView' }), { virtual: true });
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(),
  watchPositionAsync: jest.fn(),
}));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import * as Location from 'expo-location';
import MapScreen, { buildMapHtml, isInternalUrl, parseNavigationUrl, positionScript } from '../src/screens/MapScreen';

const CAR = 'https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=-6.8915%2C107.6107%3B-6.9175%2C107.6191';
const FOOT = 'https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=-6.8915%2C107.6107%3B-6.9175%2C107.6191';

describe('parseNavigationUrl', () => {
  it('reads coordinates and mode from the backend navigation url', () => {
    expect(parseNavigationUrl(CAR)).toEqual({
      origin: { lat: -6.8915, lng: 107.6107 },
      destination: { lat: -6.9175, lng: 107.6191 },
      mode: 'car',
    });
    expect(parseNavigationUrl(FOOT).mode).toBe('walk');
  });
  it('rejects missing or invalid routes', () => {
    expect(parseNavigationUrl('')).toBeNull();
    expect(parseNavigationUrl(undefined)).toBeNull();
    expect(parseNavigationUrl('https://www.openstreetmap.org/directions')).toBeNull();
    expect(parseNavigationUrl('https://x.org/?route=abc%3Bdef')).toBeNull();
    expect(parseNavigationUrl('https://x.org/?route=999%2C107%3B-6%2C107')).toBeNull();
  });
});

describe('buildMapHtml', () => {
  const base = parseNavigationUrl(CAR);
  it('embeds coordinates and picks tiles by theme', () => {
    const light = buildMapHtml({ ...base, isDark: false });
    expect(light).toContain('[-6.8915,107.6107]');
    expect(light).toContain('tile.openstreetmap.org');
    expect(light).toContain('routed-car');
    const night = buildMapHtml({ ...base, isDark: true });
    expect(night).toContain('"dark":true');
  });
  it('uses the foot profile for walking', () => {
    expect(buildMapHtml({ ...parseNavigationUrl(FOOT), isDark: false })).toContain('"walk":true');
  });
  it('produces a script that parses', () => {
    const html = buildMapHtml({ ...base, isDark: false });
    const script = html.split('<script>')[1].split('</script>')[0];
    expect(() => new Function(script)).not.toThrow();
  });
});

describe('isInternalUrl', () => {
  it('keeps navigation inside the map page', () => {
    expect(isInternalUrl('https://localhost/')).toBe(true);
    expect(isInternalUrl('about:blank')).toBe(true);
    expect(isInternalUrl('https://openstreetmap.org/copyright')).toBe(false);
    expect(isInternalUrl('intent://maps')).toBe(false);
  });
});

describe('positionScript', () => {
  it('builds a safe script from valid coordinates', () => {
    expect(positionScript(-6.89, 107.61, 12)).toBe('window.__pos&&window.__pos(-6.89,107.61,12);true;');
    expect(positionScript(-6.89, 107.61, 9999)).toContain(',500);');
    expect(positionScript(-6.89, 107.61, undefined)).toContain(',0);');
  });
  it('rejects invalid coordinates', () => {
    expect(positionScript(NaN, 107)).toBeNull();
    expect(positionScript(999, 107)).toBeNull();
    expect(positionScript('abc', 'def')).toBeNull();
  });
});

describe('MapScreen', () => {
  const nav = { goBack: jest.fn() };
  const inject = jest.fn();
  const remove = jest.fn();
  let onPos;
  beforeEach(() => {
    inject.mockClear();
    remove.mockClear();
    onPos = null;
    Location.requestForegroundPermissionsAsync.mockReset().mockResolvedValue({ status: 'granted' });
    Location.watchPositionAsync.mockReset().mockImplementation(async (_o, cb) => {
      onPos = cb;
      return { remove };
    });
  });
  const render = async (url) => {
    let tree;
    await act(async () => {
      tree = TestRenderer.create(<MapScreen navigation={nav} route={{ params: { url } }} />, {
        createNodeMock: () => ({ injectJavaScript: inject }),
      });
    });
    return tree;
  };
  it('renders the map for a valid route', async () => {
    const tree = await render(CAR);
    const web = tree.root.findByProps({ testID: 'map-webview' });
    expect(web.props.source.html).toContain('leaflet');
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Kembali' }).length).toBeGreaterThan(0);
  });
  it('shows a message when the route cannot be read', async () => {
    const tree = await render('https://www.openstreetmap.org/directions');
    expect(Location.watchPositionAsync).not.toHaveBeenCalled();
    expect(tree.root.findAllByProps({ testID: 'map-webview' })).toHaveLength(0);
    expect(JSON.stringify(tree.toJSON())).toContain('Lokasi rute tidak tersedia');
  });
  it('moves the position marker once the map is ready and a fix arrives', async () => {
    const tree = await render(CAR);
    const web = tree.root.findByProps({ testID: 'map-webview' });
    expect(Location.watchPositionAsync).toHaveBeenCalledTimes(1);
    await act(async () => {
      onPos({ coords: { latitude: -6.9, longitude: 107.61, accuracy: 15 } });
    });
    expect(inject).not.toHaveBeenCalled();
    await act(async () => {
      web.props.onMessage({ nativeEvent: { data: 'ready' } });
    });
    expect(inject).toHaveBeenCalledWith('window.__pos&&window.__pos(-6.9,107.61,15);true;');
    inject.mockClear();
    await act(async () => {
      onPos({ coords: { latitude: -6.91, longitude: 107.62, accuracy: 10 } });
    });
    expect(inject).toHaveBeenCalledWith('window.__pos&&window.__pos(-6.91,107.62,10);true;');
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Pusatkan ke posisiku' }).length).toBeGreaterThan(0);
  });
  it('stops tracking when the screen closes', async () => {
    const tree = await render(CAR);
    await act(async () => {
      tree.unmount();
    });
    expect(remove).toHaveBeenCalled();
  });
  it('explains when location permission is denied and does not track', async () => {
    Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' });
    const tree = await render(CAR);
    expect(Location.watchPositionAsync).not.toHaveBeenCalled();
    expect(JSON.stringify(tree.toJSON())).toContain('Izin lokasi belum diberikan');
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Pusatkan ke posisiku' })).toHaveLength(0);
  });
});
