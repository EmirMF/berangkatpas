import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, View, Pressable, ActivityIndicator } from 'react-native';
import { WebView } from 'react-native-webview';
import * as Location from 'expo-location';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from './Text';
import Icon from './Icon';
import Button from './Button';
import { api, friendlyMessage } from '../services/ApiService';
import { dark, useStyles } from '../theme';
import { floatShadow } from '../theme/effects';

const BASE_URL = 'https://localhost/';
const LEAFLET = 'https://unpkg.com/leaflet@1.9.4/dist';

export const DEFAULT_CENTER = { lat: -6.9175, lng: 107.6191 };

const inRange = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

export function parsePickMessage(data) {
  try {
    const m = JSON.parse(data);
    if (!m || m.t !== 'c') return null;
    const lat = Number(m.lat);
    const lng = Number(m.lng);
    return inRange(lat, lng) ? { lat, lng } : null;
  } catch {
    return null;
  }
}

export function positionScript(lat, lng, accuracy) {
  const la = Number(lat);
  const ln = Number(lng);
  if (!inRange(la, ln)) return null;
  const acc = Number.isFinite(Number(accuracy)) ? Math.max(0, Math.min(Number(accuracy), 500)) : 0;
  return `window.__pos&&window.__pos(${la},${ln},${acc});true;`;
}

const CENTER_SCRIPT = 'window.__center&&window.__center();true;';

export function isInternalUrl(url) {
  return typeof url === 'string' && (url === BASE_URL || url.startsWith('about:'));
}

export function buildPickerHtml({ center, isDark }) {
  const cfg = JSON.stringify({ c: [center.lat, center.lng], dark: Boolean(isDark) });
  return `<!doctype html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="${LEAFLET}/leaflet.css">
<style>
html,body,#map{margin:0;height:100%;width:100%;background:${isDark ? '#0a1220' : '#e8eef5'}}
.leaflet-control-attribution{font:10px system-ui,sans-serif;background:rgba(255,255,255,.75)!important}
.night .leaflet-tile-pane{filter:invert(1) hue-rotate(180deg) brightness(.92) contrast(.92)}
.me{width:20px;height:20px;border-radius:50%;background:#1a73e8;border:3px solid #fff;box-sizing:border-box;box-shadow:0 0 0 0 rgba(26,115,232,.5);animation:pulse 2s infinite}
@keyframes pulse{70%{box-shadow:0 0 0 14px rgba(26,115,232,0)}100%{box-shadow:0 0 0 0 rgba(26,115,232,0)}}
#pin{position:absolute;left:50%;top:50%;width:34px;height:44px;margin-left:-17px;margin-top:-44px;z-index:1000;pointer-events:none;filter:drop-shadow(0 3px 5px rgba(0,0,0,.35))}
</style>
</head><body>
<div id="map"></div>
<svg id="pin" viewBox="0 0 34 44"><path d="M17 43C17 43 2 27 2 16A15 15 0 0 1 32 16C32 27 17 43 17 43Z" fill="#0272db" stroke="#fff" stroke-width="2"/><circle cx="17" cy="16" r="5.5" fill="#fff"/></svg>
<script src="${LEAFLET}/leaflet.js"></script>
<script>
(function () {
  var cfg = ${cfg};
  var post = function (m) { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(m); };
  if (typeof L === 'undefined') { post('fail'); return; }
  var map = L.map('map', { zoomControl: false, attributionControl: false }).setView(cfg.c, 16);
  if (cfg.dark) document.getElementById('map').classList.add('night');
  var layer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
  L.control.zoom({ position: 'topright' }).addTo(map);
  L.control.attribution({ prefix: false }).addAttribution('&copy; OpenStreetMap contributors').addTo(map);
  var send = function () {
    var c = map.getCenter();
    post(JSON.stringify({ t: 'c', lat: c.lat, lng: c.lng }));
  };
  map.on('moveend', send);
  var me = null;
  var meRing = null;
  window.__pos = function (lat, lng, acc) {
    var ll = [lat, lng];
    if (!me) {
      me = L.marker(ll, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }), zIndexOffset: 2000, interactive: false }).addTo(map);
      meRing = L.circle(ll, { radius: acc || 0, color: '#1a73e8', weight: 1, opacity: 0.4, fillColor: '#1a73e8', fillOpacity: 0.12, interactive: false }).addTo(map);
    } else {
      me.setLatLng(ll);
      meRing.setLatLng(ll);
      meRing.setRadius(acc || 0);
    }
  };
  window.__center = function () {
    if (me) map.setView(me.getLatLng(), Math.max(map.getZoom(), 17), { animate: true });
  };
  var done = false;
  var ready = function () { if (!done) { done = true; post('ready'); } };
  layer.on('load', ready);
  setTimeout(ready, 6000);
})();
</script>
</body></html>`;
}

export default function MapPickerModal({ visible, initial, onClose, onPick }) {
  const start = useMemo(
    () => (initial && inRange(Number(initial.lat), Number(initial.lng)) ? { lat: Number(initial.lat), lng: Number(initial.lng) } : DEFAULT_CENTER),
    [initial]
  );
  const [center, setCenter] = useState(start);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [locState, setLocState] = useState('idle');
  const webRef = useRef(null);
  const lastPos = useRef(null);
  const mapReady = useRef(false);
  const autoCentered = useRef(false);
  const hasInitial = start !== DEFAULT_CENTER;

  const sendPos = () => {
    const p = lastPos.current;
    if (!p || !mapReady.current || !webRef.current) return;
    const js = positionScript(p.latitude, p.longitude, p.accuracy);
    if (js) webRef.current.injectJavaScript(js);
    if (!hasInitial && !autoCentered.current) {
      autoCentered.current = true;
      webRef.current.injectJavaScript(CENTER_SCRIPT);
    }
  };

  useEffect(() => {
    if (!visible) return;
    setCenter(start);
    setLoading(true);
    setFailed(false);
    setError('');
    setBusy(false);
    setLocState('idle');
    lastPos.current = null;
    mapReady.current = false;
    autoCentered.current = false;
  }, [visible, start]);

  useEffect(() => {
    if (!visible) return undefined;
    let cancelled = false;
    let sub = null;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (cancelled) return;
        if (status !== 'granted') {
          setLocState('denied');
          return;
        }
        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, distanceInterval: 8, timeInterval: 3000 },
          (pos) => {
            lastPos.current = pos.coords;
            setLocState('active');
            sendPos();
          }
        );
        if (cancelled && sub) sub.remove();
      } catch {
        if (!cancelled) setLocState('denied');
      }
    })();
    return () => {
      cancelled = true;
      if (sub) sub.remove();
    };
  }, [visible, attempt]);

  const { c, s } = useStyles((c) => ({
    screen: { flex: 1, backgroundColor: c.bg },
    back: { position: 'absolute', top: 12, left: 16, width: 48, height: 48, borderRadius: 24, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center', ...floatShadow },
    locate: { position: 'absolute', top: 84, right: 16, width: 48, height: 48, borderRadius: 24, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center', ...floatShadow },
    loader: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg },
    footer: { position: 'absolute', left: 16, right: 16, bottom: 24, gap: 8, backgroundColor: c.surface, borderRadius: 24, borderWidth: 1, borderColor: c.border, padding: 16, ...floatShadow },
    hint: { fontSize: 13, lineHeight: 20, color: c.inkMuted, textAlign: 'center' },
    error: { fontSize: 13, lineHeight: 20, color: c.danger, textAlign: 'center' },
    err: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
    errText: { maxWidth: 280, fontSize: 14, lineHeight: 20, color: c.inkMuted, textAlign: 'center' },
  }));

  const html = useMemo(() => buildPickerHtml({ center: start, isDark: c === dark }), [start, c]);

  const close = () => {
    setError('');
    onClose();
  };

  const confirm = async () => {
    setBusy(true);
    setError('');
    let label = 'Titik di peta';
    try {
      const rev = await api.reversePlace(center.lat, center.lng);
      if (rev && rev.place && rev.place.label) label = rev.place.label;
    } catch (e) {
      if (e && e.code === 'OUT_OF_AREA') {
        setError(friendlyMessage(e));
        setBusy(false);
        return;
      }
    }
    setBusy(false);
    onPick({ lat: center.lat, lng: center.lng, label });
  };

  const handleMessage = (data) => {
    if (data === 'ready') {
      setLoading(false);
      mapReady.current = true;
      sendPos();
      return;
    }
    if (data === 'fail') {
      setFailed(true);
      return;
    }
    const p = parsePickMessage(data);
    if (p) {
      setCenter(p);
      setError('');
    }
  };

  const backButton = (
    <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Tutup peta" style={s.back}>
      <Icon name="arrow-back" size={24} color={c.primaryText} />
    </Pressable>
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <SafeAreaView style={s.screen} edges={['top', 'bottom']}>
        {failed ? (
          <View style={{ flex: 1 }}>
            <View style={s.err}>
              <Text style={s.errText}>Peta tidak bisa dimuat. Periksa koneksi internetmu lalu coba lagi.</Text>
              <Button
                title="Coba lagi"
                icon="refresh"
                onPress={() => {
                  setFailed(false);
                  setLoading(true);
                  setAttempt((n) => n + 1);
                }}
              />
            </View>
            {backButton}
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <WebView
              key={attempt}
              ref={webRef}
              testID="picker-webview"
              source={{ html, baseUrl: BASE_URL }}
              originWhitelist={['*']}
              onShouldStartLoadWithRequest={(req) => isInternalUrl(req.url)}
              onMessage={(e) => handleMessage(e.nativeEvent.data)}
              onError={() => setFailed(true)}
              onHttpError={() => setFailed(true)}
              onLoadStart={() => {
                mapReady.current = false;
              }}
              setSupportMultipleWindows={false}
              javaScriptEnabled
              domStorageEnabled
              bounces={false}
              overScrollMode="never"
              style={{ flex: 1, backgroundColor: c.bg }}
            />
            {loading ? (
              <View style={s.loader} pointerEvents="none">
                <ActivityIndicator size="large" color={c.primary} />
              </View>
            ) : null}
            {locState === 'active' ? (
              <Pressable
                onPress={() => webRef.current && webRef.current.injectJavaScript(CENTER_SCRIPT)}
                accessibilityRole="button"
                accessibilityLabel="Pusatkan ke posisiku"
                style={s.locate}
              >
                <Icon name="my-location" size={24} color={c.primaryText} />
              </Pressable>
            ) : null}
            <View style={s.footer}>
              <Text style={s.hint}>
                {locState === 'denied'
                  ? 'Izin lokasi belum diberikan, jadi posisimu tidak ditampilkan. Geser peta sampai pin berada di titik yang kamu inginkan.'
                  : 'Geser peta sampai pin berada di titik yang kamu inginkan. Titik biru adalah posisimu.'}
              </Text>
              {error ? <Text style={s.error}>{error}</Text> : null}
              <Button title={busy ? 'Memproses…' : 'Pilih titik ini'} icon="place" onPress={confirm} disabled={busy || loading} />
            </View>
            {backButton}
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}
