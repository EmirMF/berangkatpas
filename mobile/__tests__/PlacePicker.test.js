jest.mock('../src/components/Icon', () => () => null);
jest.mock('expo-location', () => ({ requestForegroundPermissionsAsync: jest.fn(), getCurrentPositionAsync: jest.fn() }));
jest.mock('../src/services/ApiService', () => ({
  api: { searchPlaces: jest.fn(), reversePlace: jest.fn() },
  friendlyMessage: (e) => e.message,
}));
jest.mock('../src/components/MapPickerModal', () => {
  const React = require('react');
  return function MapPickerModalMock(props) {
    return React.createElement('MapPickerModalMock', props);
  };
});

import renderer, { act } from 'react-test-renderer';
import PlacePicker from '../src/components/PlacePicker';
import MapPickerModal from '../src/components/MapPickerModal';

function mount(props = {}) {
  const onChange = jest.fn();
  let t;
  act(() => {
    t = renderer.create(<PlacePicker label="KE" value={null} onChange={onChange} {...props} />);
  });
  return { t, onChange };
}

const button = (t, id) => t.root.findByProps({ testID: id });

describe('PlacePicker pilih dari peta', () => {
  it('menampilkan lokasi saya dan peta berdampingan untuk titik asal', () => {
    const { t } = mount({ allowGps: true });
    const gps = button(t, 'pick-gps');
    const map = button(t, 'pick-map');
    expect(gps.parent).toBe(map.parent);
    expect(JSON.stringify(gps.parent.props.style)).toContain('row');
  });

  it('hanya menampilkan tombol peta untuk tujuan', () => {
    const { t } = mount();
    expect(t.root.findAllByProps({ testID: 'pick-gps' })).toHaveLength(0);
    expect(t.root.findAllByProps({ testID: 'pick-map' }).length).toBeGreaterThan(0);
  });

  it('menampilkan tombol dan membuka peta', () => {
    const { t } = mount();
    expect(t.root.findByType(MapPickerModal).props.visible).toBe(false);
    act(() => button(t, 'pick-map').props.onPress());
    expect(t.root.findByType(MapPickerModal).props.visible).toBe(true);
  });

  it('meneruskan titik terpilih ke onChange dan menutup peta', () => {
    const { t, onChange } = mount();
    act(() => button(t, 'pick-map').props.onPress());
    act(() => t.root.findByType(MapPickerModal).props.onPick({ lat: -6.9, lng: 107.6, label: 'Titik di peta' }));
    expect(onChange).toHaveBeenCalledWith({ lat: -6.9, lng: 107.6, label: 'Titik di peta' });
    expect(t.root.findAllByType(MapPickerModal).every((m) => m.props.visible === false)).toBe(true);
  });

  it('menutup peta tanpa memilih', () => {
    const { t, onChange } = mount();
    act(() => button(t, 'pick-map').props.onPress());
    act(() => t.root.findByType(MapPickerModal).props.onClose());
    expect(t.root.findByType(MapPickerModal).props.visible).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });
});
