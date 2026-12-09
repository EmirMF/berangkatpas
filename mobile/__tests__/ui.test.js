import renderer, { act } from 'react-test-renderer';
jest.mock('../src/components/Icon', () => () => null);

import Button from '../src/components/Button';
import Stepper from '../src/components/Stepper';
import StateView from '../src/components/StateView';
import Banner from '../src/components/Banner';
import Segmented from '../src/components/Segmented';
import Chip from '../src/components/Chip';
import Ring from '../src/components/Ring';

const texts = (tree) => JSON.stringify(tree.toJSON());
const make = (el) => {
  let t;
  act(() => {
    t = renderer.create(el);
  });
  return t;
};

describe('komponen UI', () => {
  test('Button memanggil onPress dan tidak saat disabled', () => {
    const onPress = jest.fn();
    const t = make(<Button title="Simpan" onPress={onPress} />);
    act(() => t.root.findByProps({ accessibilityRole: 'button' }).props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
    const d = make(<Button title="Simpan" onPress={onPress} disabled />);
    expect(d.root.findByProps({ accessibilityRole: 'button' }).props.disabled).toBe(true);
  });

  test('Stepper menaikkan, menurunkan, dan menjaga batas 0 sampai 120', () => {
    const onChange = jest.fn();
    const t = make(<Stepper value="15" onChange={onChange} />);
    act(() => t.root.findByProps({ accessibilityLabel: 'Tambah' }).props.onPress());
    expect(onChange).toHaveBeenLastCalledWith('20');
    act(() => t.root.findByProps({ accessibilityLabel: 'Kurangi' }).props.onPress());
    expect(onChange).toHaveBeenLastCalledWith('10');
    const lo = make(<Stepper value="0" onChange={onChange} />);
    expect(lo.root.findByProps({ accessibilityLabel: 'Kurangi' }).props.disabled).toBe(true);
    const hi = make(<Stepper value="120" onChange={onChange} />);
    expect(hi.root.findByProps({ accessibilityLabel: 'Tambah' }).props.disabled).toBe(true);
  });

  test('StateView: loading, error, kosong, dan konten', () => {
    expect(texts(make(<StateView loading />))).toContain('Memuat');
    const onRetry = jest.fn();
    const err = make(<StateView error="Server gangguan" onRetry={onRetry} />);
    expect(texts(err)).toContain('Server gangguan');
    expect(texts(err)).toContain('Coba lagi');
    const empty = make(<StateView empty emptyTitle="Belum ada jadwal" emptyText="x" emptyAction="Tambah jadwal" onEmptyAction={() => {}} />);
    expect(texts(empty)).toContain('Belum ada jadwal');
    expect(texts(empty)).toContain('Tambah jadwal');
    expect(texts(make(<StateView><></></StateView>))).toBeDefined();
  });

  test('Banner menampilkan judul, teks, dan aksi', () => {
    const t = make(<Banner tone="danger" title="Tidak terhubung" text="Data terakhir" actionLabel="Coba lagi" onAction={() => {}} />);
    const s = texts(t);
    expect(s).toContain('Tidak terhubung');
    expect(s).toContain('Data terakhir');
    expect(s).toContain('Coba lagi');
  });

  test('Segmented dan Chip melaporkan pilihan', () => {
    const onChange = jest.fn();
    const t = make(
      <Segmented
        value="walk"
        onChange={onChange}
        options={[
          { key: 'walk', label: 'Jalan kaki', icon: 'directions-walk' },
          { key: 'car', label: 'Mobil', icon: 'directions-car' },
        ]}
      />
    );
    const radios = t.root.findAllByProps({ accessibilityRole: 'radio' }).filter((n) => typeof n.props.onPress === 'function');
    act(() => radios[1].props.onPress());
    expect(onChange).toHaveBeenCalledWith('car');
    const onPress = jest.fn();
    const chip = make(<Chip label="Sen" round selected onPress={onPress} />);
    expect(chip.root.findByProps({ accessibilityRole: 'button' }).props.accessibilityState.selected).toBe(true);
  });

  test('Ring merender tanpa error untuk segmen kosong dan terisi', () => {
    expect(() => make(<Ring segments={[{ value: 0, color: '#000' }]} />)).not.toThrow();
    expect(() => make(<Ring segments={[{ value: 15, color: '#000' }, { value: 3, color: '#f00' }]} />)).not.toThrow();
  });
});
