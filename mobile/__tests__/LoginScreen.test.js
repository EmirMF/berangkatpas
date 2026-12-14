jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../src/components/Icon', () => () => null);
jest.mock('../src/components/Logo', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }) => children }));
const mockLogin = jest.fn();
const mockRegister = jest.fn();
jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ login: mockLogin, register: mockRegister }),
}));
jest.mock('../src/services/ApiService', () => ({ friendlyMessage: (e) => e.message }));

import renderer, { act } from 'react-test-renderer';
import LoginScreen from '../src/screens/LoginScreen';
import CustomInput from '../src/components/CustomInput';

function collect(node, out = []) {
  if (node == null) return out;
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => collect(n, out));
  else collect(node.children, out);
  return out;
}
const text = (t) => collect(t.toJSON()).join(' ');
const inputs = (t) => t.root.findAllByType(CustomInput);
const press = (t, label) => {
  const node = t.root.findAll((n) => typeof n.props.onPress === 'function' && collect(n.children).join(' ').includes(label))[0];
  return act(async () => {
    await node.props.onPress();
  });
};
const type = (input, value) => act(() => input.props.onChangeText(value));

async function mount() {
  let t;
  await act(async () => {
    t = renderer.create(<LoginScreen />);
  });
  return t;
}

beforeEach(() => jest.clearAllMocks());

describe('LoginScreen', () => {
  test('email tidak valid: pesan tampil dan login tidak dipanggil', async () => {
    const t = await mount();
    const [email, password] = inputs(t);
    type(email, 'bukan-email');
    type(password, 'password123');
    await press(t, 'Masuk');
    expect(text(t)).toContain('email');
    expect(mockLogin).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('masukan valid memanggil login dengan nilai yang diketik', async () => {
    mockLogin.mockResolvedValue();
    const t = await mount();
    const [email, password] = inputs(t);
    type(email, 'a@b.co');
    type(password, 'password123');
    await press(t, 'Masuk');
    expect(mockLogin).toHaveBeenCalledWith('a@b.co', 'password123');
    act(() => t.unmount());
  });

  test('galat dari server ditampilkan dalam spanduk dan tombol aktif kembali', async () => {
    mockLogin.mockRejectedValue(new Error('Email atau kata sandi tidak sesuai.'));
    const t = await mount();
    const [email, password] = inputs(t);
    type(email, 'a@b.co');
    type(password, 'password123');
    await press(t, 'Masuk');
    expect(text(t)).toContain('Email atau kata sandi tidak sesuai.');
    expect(text(t)).not.toContain('Memproses');
    act(() => t.unmount());
  });

  test('mode daftar: sandi pendek ditolak dan sandi tidak cocok ditolak', async () => {
    const t = await mount();
    await press(t, 'Belum punya akun');
    expect(text(t)).toContain('Ulangi kata sandi');
    let [email, password, ulang] = inputs(t);
    type(email, 'a@b.co');
    type(password, '12345');
    type(ulang, '12345');
    await press(t, 'Daftar');
    expect(mockRegister).not.toHaveBeenCalled();
    [email, password, ulang] = inputs(t);
    type(password, 'password123');
    type(ulang, 'password124');
    await press(t, 'Daftar');
    expect(mockRegister).not.toHaveBeenCalled();
    act(() => t.unmount());
  });

  test('mode daftar valid memanggil register', async () => {
    mockRegister.mockResolvedValue();
    const t = await mount();
    await press(t, 'Belum punya akun');
    const [email, password, ulang] = inputs(t);
    type(email, 'baru@b.co');
    type(password, 'password123');
    type(ulang, 'password123');
    await press(t, 'Daftar');
    expect(mockRegister).toHaveBeenCalledWith('baru@b.co', 'password123');
    act(() => t.unmount());
  });
});
