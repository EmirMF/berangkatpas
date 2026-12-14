jest.mock('react-native-webview', () => ({ WebView: 'WebView' }), { virtual: true });
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(),
  watchPositionAsync: jest.fn(),
}));
jest.mock('../src/components/Icon', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }) => children }));
jest.mock('../src/services/ApiService', () => ({
  api: { reversePlace: jest.fn() },
  friendlyMessage: (e) => e.message,
}));

import renderer, { act } from 'react-test-renderer';
import * as Location from 'expo-location';
import MapPickerModal, { DEFAULT_CENTER, buildPickerHtml, isInternalUrl, parsePickMessage, positionScript } from '../src/components/MapPickerModal';
import { api } from '../src/services/ApiService';
import Button from '../src/components/Button';

function collect(node, out = []) {
  if (node == null) return out;
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => collect(n, out));
  else collect(node.children, out);
  return out;
}
const text = (t) => collect(t.toJSON()).join(' ').replace(/\s+/g, ' ');

const msg = (lat, lng) => JSON.stringify({ t: 'c', lat, lng });

const inject = jest.fn();
const remove = jest.fn();
let onPos;

async function mount(props = {}) {
  const onPick = jest.fn();
  const onClose = jest.fn();
  let t;
  await act(async () => {
    t = renderer.create(<MapPickerModal visible initial={null} onPick={onPick} onClose={onClose} {...props} />, {
      createNodeMock: () => ({ injectJavaScript: inject }),
    });
  });
  return { t, onPick, onClose };
}

const web = (t) => t.root.findByProps({ testID: 'picker-webview' });
const send = async (t, data) => {
  await act(async () => {
    web(t).props.onMessage({ nativeEvent: { data } });
  });
};
const confirmButton = (t) => t.root.findAllByType(Button).find((b) => b.props.title === 'Pilih titik ini');

beforeEach(() => {
  jest.clearAllMocks();
  onPos = null;
  Location.requestForegroundPermissionsAsync.mockReset().mockResolvedValue({ status: 'granted' });
  Location.watchPositionAsync.mockReset().mockImplementation(async (_o, cb) => {
    onPos = cb;
    return { remove };
  });
});

describe('parsePickMessage', () => {
  it('reads a valid center message', () => {
    expect(parsePickMessage(msg(-6.9, 107.6))).toEqual({ lat: -6.9, lng: 107.6 });
  });
  it('rejects malformed, foreign and out of range messages', () => {
    expect(parsePickMessage('ready')).toBeNull();
    expect(parsePickMessage('{')).toBeNull();
    expect(parsePickMessage(JSON.stringify({ t: 'x', lat: 1, lng: 1 }))).toBeNull();
    expect(parsePickMessage(msg(91, 107))).toBeNull();
    expect(parsePickMessage(msg(-6.9, 181))).toBeNull();
    expect(parsePickMessage(JSON.stringify({ t: 'c', lat: 'a', lng: 1 }))).toBeNull();
    expect(parsePickMessage(undefined)).toBeNull();
  });
});

describe('buildPickerHtml', () => {
  it('produces a script that parses', () => {
    const html = buildPickerHtml({ center: DEFAULT_CENTER, isDark: false });
    const script = html.split('<script>')[1].split('</script>')[0];
    expect(() => new Function(script)).not.toThrow();
  });
});

describe('positionScript', () => {
  it('builds a safe script from valid coordinates', () => {
    expect(positionScript(-6.89, 107.61, 12)).toBe('window.__pos&&window.__pos(-6.89,107.61,12);true;');
    expect(positionScript(-6.89, 107.61, 9999)).toContain(',500);');
  });
  it('rejects invalid coordinates', () => {
    expect(positionScript(NaN, 107)).toBeNull();
    expect(positionScript(999, 107)).toBeNull();
  });
});

describe('isInternalUrl', () => {
  it('keeps navigation inside the picker page', () => {
    expect(isInternalUrl('https://localhost/')).toBe(true);
    expect(isInternalUrl('about:blank')).toBe(true);
    expect(isInternalUrl('https://openstreetmap.org/copyright')).toBe(false);
  });
});

describe('MapPickerModal', () => {
  it('returns the chosen point with the reverse geocoded label', async () => {
    api.reversePlace.mockResolvedValue({ place: { label: 'Warung Mahmud, Dago' } });
    const { t, onPick } = await mount();
    await send(t, 'ready');
    await send(t, msg(-6.88, 107.61));
    await act(async () => {
      confirmButton(t).props.onPress();
    });
    expect(api.reversePlace).toHaveBeenCalledWith(-6.88, 107.61);
    expect(onPick).toHaveBeenCalledWith({ lat: -6.88, lng: 107.61, label: 'Warung Mahmud, Dago' });
  });

  it('uses the initial point until the map is moved', async () => {
    api.reversePlace.mockResolvedValue({ place: { label: 'Kampus' } });
    const { t, onPick } = await mount({ initial: { lat: -6.89, lng: 107.61 } });
    await send(t, 'ready');
    await act(async () => {
      confirmButton(t).props.onPress();
    });
    expect(onPick).toHaveBeenCalledWith({ lat: -6.89, lng: 107.61, label: 'Kampus' });
  });

  it('falls back to a generic label when reverse lookup fails', async () => {
    api.reversePlace.mockRejectedValue(Object.assign(new Error('x'), { code: 'NETWORK' }));
    const { t, onPick } = await mount();
    await send(t, 'ready');
    await act(async () => {
      confirmButton(t).props.onPress();
    });
    expect(onPick).toHaveBeenCalledWith({ lat: DEFAULT_CENTER.lat, lng: DEFAULT_CENTER.lng, label: 'Titik di peta' });
  });

  it('rejects points outside the service area', async () => {
    api.reversePlace.mockRejectedValue(Object.assign(new Error('Lokasi berada di luar area layanan (Bandung).'), { code: 'OUT_OF_AREA' }));
    const { t, onPick } = await mount();
    await send(t, 'ready');
    await send(t, msg(-7.5, 110.0));
    await act(async () => {
      confirmButton(t).props.onPress();
    });
    expect(onPick).not.toHaveBeenCalled();
    expect(text(t)).toContain('luar area layanan');
  });

  it('shows a retry state when the map cannot load', async () => {
    const { t } = await mount();
    await send(t, 'fail');
    expect(text(t)).toContain('Peta tidak bisa dimuat');
    expect(() => web(t)).toThrow();
  });

  it('closes from the back button', async () => {
    const { t, onClose } = await mount();
    act(() => t.root.findByProps({ accessibilityLabel: 'Tutup peta' }).props.onPress());
    expect(onClose).toHaveBeenCalled();
  });

  it('blocks external navigation inside the web view', async () => {
    const { t } = await mount();
    expect(web(t).props.onShouldStartLoadWithRequest({ url: 'https://localhost/' })).toBe(true);
    expect(web(t).props.onShouldStartLoadWithRequest({ url: 'https://evil.example/' })).toBe(false);
  });

  it('shows the position marker once the map is ready and a fix arrives', async () => {
    const { t } = await mount({ initial: { lat: -6.89, lng: 107.61 } });
    await act(async () => {
      onPos({ coords: { latitude: -6.9, longitude: 107.62, accuracy: 15 } });
    });
    expect(inject).not.toHaveBeenCalled();
    await send(t, 'ready');
    expect(inject).toHaveBeenCalledWith('window.__pos&&window.__pos(-6.9,107.62,15);true;');
    expect(inject).not.toHaveBeenCalledWith('window.__center&&window.__center();true;');
    expect(t.root.findAllByProps({ accessibilityLabel: 'Pusatkan ke posisiku' }).length).toBeGreaterThan(0);
  });

  it('centers on the user once when there is no initial point', async () => {
    const { t } = await mount();
    await send(t, 'ready');
    await act(async () => {
      onPos({ coords: { latitude: -6.9, longitude: 107.62, accuracy: 15 } });
    });
    const centers = () => inject.mock.calls.filter((c) => c[0] === 'window.__center&&window.__center();true;').length;
    expect(centers()).toBe(1);
    await act(async () => {
      onPos({ coords: { latitude: -6.91, longitude: 107.63, accuracy: 10 } });
    });
    expect(centers()).toBe(1);
  });

  it('recenters on demand', async () => {
    const { t } = await mount({ initial: { lat: -6.89, lng: 107.61 } });
    await send(t, 'ready');
    await act(async () => {
      onPos({ coords: { latitude: -6.9, longitude: 107.62, accuracy: 15 } });
    });
    inject.mockClear();
    act(() => t.root.findByProps({ accessibilityLabel: 'Pusatkan ke posisiku' }).props.onPress());
    expect(inject).toHaveBeenCalledWith('window.__center&&window.__center();true;');
  });

  it('explains when location permission is denied', async () => {
    Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' });
    const { t } = await mount();
    expect(Location.watchPositionAsync).not.toHaveBeenCalled();
    expect(text(t)).toContain('Izin lokasi belum diberikan');
    expect(t.root.findAllByProps({ accessibilityLabel: 'Pusatkan ke posisiku' })).toHaveLength(0);
  });

  it('stops tracking when the picker closes', async () => {
    const { t } = await mount();
    await act(async () => {
      t.update(<MapPickerModal visible={false} initial={null} onPick={jest.fn()} onClose={jest.fn()} />);
    });
    expect(remove).toHaveBeenCalled();
  });

  it('forgets a previously moved point when reopened', async () => {
    api.reversePlace.mockResolvedValue({ place: { label: 'Titik' } });
    const onPick = jest.fn();
    const onClose = jest.fn();
    let t;
    await act(async () => {
      t = renderer.create(<MapPickerModal visible initial={null} onPick={onPick} onClose={onClose} />);
    });
    await send(t, 'ready');
    await send(t, msg(-6.8, 107.5));
    await act(async () => {
      t.update(<MapPickerModal visible={false} initial={null} onPick={onPick} onClose={onClose} />);
    });
    await act(async () => {
      t.update(<MapPickerModal visible initial={null} onPick={onPick} onClose={onClose} />);
    });
    await send(t, 'ready');
    await act(async () => {
      confirmButton(t).props.onPress();
    });
    expect(onPick).toHaveBeenCalledWith({ lat: DEFAULT_CENTER.lat, lng: DEFAULT_CENTER.lng, label: 'Titik' });
  });
});
