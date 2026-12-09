jest.mock('react-native-webview', () => ({ WebView: 'WebView' }), { virtual: true });

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import MapScreen, { buildMapHtml, isInternalUrl, parseNavigationUrl } from '../src/screens/MapScreen';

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

describe('MapScreen', () => {
  const nav = { goBack: jest.fn() };
  const render = (url) => {
    let tree;
    act(() => {
      tree = TestRenderer.create(<MapScreen navigation={nav} route={{ params: { url } }} />);
    });
    return tree;
  };
  it('renders the map for a valid route', () => {
    const tree = render(CAR);
    const web = tree.root.findByProps({ testID: 'map-webview' });
    expect(web.props.source.html).toContain('leaflet');
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Kembali' }).length).toBeGreaterThan(0);
  });
  it('shows a message when the route cannot be read', () => {
    const tree = render('https://www.openstreetmap.org/directions');
    expect(tree.root.findAllByProps({ testID: 'map-webview' })).toHaveLength(0);
    expect(JSON.stringify(tree.toJSON())).toContain('Lokasi rute tidak tersedia');
  });
});
