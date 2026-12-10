import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Pressable, ActivityIndicator } from 'react-native';
import { WebView } from 'react-native-webview';
import * as Location from 'expo-location';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import Icon from '../components/Icon';
import Button from '../components/Button';
import { dark, useStyles } from '../theme';
import { floatShadow } from '../theme/effects';

const BASE_URL = 'https://localhost/';
const LEAFLET = 'https://unpkg.com/leaflet@1.9.4/dist';

const inRange = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

export function parseNavigationUrl(url) {
  try {
    const u = new URL(url);
    const raw = u.searchParams.get('route');
    if (!raw) return null;
    const [a, b] = raw.split(';');
    const [lat1, lng1] = (a || '').split(',').map(Number);
    const [lat2, lng2] = (b || '').split(',').map(Number);
    if (!inRange(lat1, lng1) || !inRange(lat2, lng2)) return null;
    const engine = u.searchParams.get('engine') || '';
    return {
      origin: { lat: lat1, lng: lng1 },
      destination: { lat: lat2, lng: lng2 },
      mode: engine.includes('foot') ? 'walk' : 'car',
    };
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

export function isInternalUrl(url) {
  return typeof url === 'string' && (url === BASE_URL || url.startsWith('about:'));
}

export function buildMapHtml({ origin, destination, mode, isDark }) {
  const cfg = JSON.stringify({
    o: [origin.lat, origin.lng],
    d: [destination.lat, destination.lng],
    walk: mode === 'walk',
    dark: Boolean(isDark),
    line: isDark ? '#3b9bff' : '#0272db',
    halo: isDark ? '#0a1220' : '#ffffff',
  });
  return `<!doctype html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="${LEAFLET}/leaflet.css">
<style>
html,body,#map{margin:0;height:100%;width:100%;background:${isDark ? '#0a1220' : '#e8eef5'}}
.leaflet-control-attribution{font:10px system-ui,sans-serif;background:rgba(255,255,255,.75)!important}
.night .leaflet-tile-pane{filter:invert(1) hue-rotate(180deg) brightness(.92) contrast(.92)}
.dot{width:20px;height:20px;border-radius:50%;background:#fff;border:5px solid #0272db;box-sizing:border-box;box-shadow:0 2px 8px rgba(0,0,0,.35)}
.me{width:20px;height:20px;border-radius:50%;background:#1a73e8;border:3px solid #fff;box-sizing:border-box;box-shadow:0 0 0 0 rgba(26,115,232,.5);animation:pulse 2s infinite}
@keyframes pulse{70%{box-shadow:0 0 0 14px rgba(26,115,232,0)}100%{box-shadow:0 0 0 0 rgba(26,115,232,0)}}
.pin{width:34px;height:44px;filter:drop-shadow(0 3px 5px rgba(0,0,0,.35))}
</style>
</head><body>
<div id="map"></div>
<script src="${LEAFLET}/leaflet.js"></script>
<script>
(function () {
  var cfg = ${cfg};
  var post = function (m) { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(m); };
  var map = L.map('map', { zoomControl: false, attributionControl: false });
  var tiles = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  if (cfg.dark) document.getElementById('map').classList.add('night');
  var layer = L.tileLayer(tiles, { maxZoom: 19 }).addTo(map);
  L.control.attribution({ prefix: false }).addAttribution('&copy; OpenStreetMap contributors').addTo(map);
  var from = L.marker(cfg.o, { icon: L.divIcon({ className: '', html: '<div class="dot"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }) }).addTo(map);
  var pinSvg = '<svg class="pin" viewBox="0 0 34 44"><path d="M17 43C17 43 2 27 2 16A15 15 0 0 1 32 16C32 27 17 43 17 43Z" fill="#0272db" stroke="#fff" stroke-width="2"/><circle cx="17" cy="16" r="5.5" fill="#fff"/></svg>';
  var to = L.marker(cfg.d, { icon: L.divIcon({ className: '', html: pinSvg, iconSize: [34, 44], iconAnchor: [17, 43] }) }).addTo(map);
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
  var pad = { paddingTopLeft: [40, 90], paddingBottomRight: [40, 40], maxZoom: 17 };
  map.fitBounds(L.latLngBounds([cfg.o, cfg.d]), pad);
  var done = false;
  var ready = function () { if (!done) { done = true; post('ready'); } };
  layer.on('load', ready);
  setTimeout(ready, 6000);
  var profile = cfg.walk ? 'routed-foot' : 'routed-car';
  var url = 'https://routing.openstreetmap.de/' + profile + '/route/v1/driving/' + cfg.o[1] + ',' + cfg.o[0] + ';' + cfg.d[1] + ',' + cfg.d[0] + '?overview=full&geometries=geojson';
  var ctrl = new AbortController();
  var timer = setTimeout(function () { ctrl.abort(); }, 10000);
  fetch(url, { signal: ctrl.signal })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      clearTimeout(timer);
      if (!j.routes || !j.routes.length) throw new Error('none');
      var pts = j.routes[0].geometry.coordinates.map(function (c) { return [c[1], c[0]]; });
      var dash = cfg.walk ? '1 11' : null;
      L.polyline(pts, { color: cfg.halo, weight: cfg.walk ? 10 : 11, opacity: 0.95, lineCap: 'round', lineJoin: 'round', dashArray: dash }).addTo(map);
      L.polyline(pts, { color: cfg.line, weight: cfg.walk ? 6 : 7, opacity: 1, lineCap: 'round', lineJoin: 'round', dashArray: dash }).addTo(map);
      from.setZIndexOffset(1000);
      to.setZIndexOffset(1000);
      map.fitBounds(L.latLngBounds(pts), pad);
    })
    .catch(function () {
      clearTimeout(timer);
      post('noroute');
    });
})();
</script>
</body></html>`;
}

export default function MapScreen({ navigation, route }) {
  const { url } = route.params || {};
  const parsed = useMemo(() => parseNavigationUrl(url), [url]);
  const [loading, setLoading] = useState(true);
  const [noRoute, setNoRoute] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [locState, setLocState] = useState('idle');
  const webRef = useRef(null);
  const lastPos = useRef(null);
  const mapReady = useRef(false);

  const sendPos = () => {
    const p = lastPos.current;
    if (!p || !mapReady.current || !webRef.current) return;
    const js = positionScript(p.latitude, p.longitude, p.accuracy);
    if (js) webRef.current.injectJavaScript(js);
  };

  useEffect(() => {
    if (!parsed) return undefined;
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
  }, [parsed, attempt]);

  const { c, s } = useStyles((c) => ({
    screen: { flex: 1, backgroundColor: c.bg },
    back: { position: 'absolute', top: 12, left: 16, width: 48, height: 48, borderRadius: 24, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center', ...floatShadow },
    loader: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg },
    locate: { position: 'absolute', top: 12, right: 16, width: 48, height: 48, borderRadius: 24, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center', ...floatShadow },
    note: { position: 'absolute', left: 16, right: 16, bottom: 24, backgroundColor: c.surface, borderRadius: 20, borderWidth: 1, borderColor: c.border, paddingHorizontal: 16, paddingVertical: 12, ...floatShadow },
    noteText: { fontSize: 13, lineHeight: 20, color: c.inkMuted, textAlign: 'center' },
    err: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
    errText: { maxWidth: 280, fontSize: 14, lineHeight: 20, color: c.inkMuted, textAlign: 'center' },
  }));

  const html = useMemo(
    () => (parsed ? buildMapHtml({ ...parsed, isDark: c === dark }) : null),
    [parsed, c]
  );

  const backButton = (
    <Pressable onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Kembali" style={s.back}>
      <Icon name="arrow-back" size={24} color={c.primaryText} />
    </Pressable>
  );

  if (!parsed || failed) {
    return (
      <SafeAreaView style={s.screen} edges={['top', 'bottom']}>
        <View style={{ flex: 1 }}>
          <View style={s.err}>
            <Text style={s.errText}>
              {parsed ? 'Peta tidak bisa dimuat. Periksa koneksi internetmu lalu coba lagi.' : 'Lokasi rute tidak tersedia untuk ditampilkan.'}
            </Text>
            {parsed ? (
              <Button
                title="Coba lagi"
                icon="refresh"
                onPress={() => {
                  setFailed(false);
                  setNoRoute(false);
                  setLoading(true);
                  setAttempt((n) => n + 1);
                }}
              />
            ) : null}
          </View>
          {backButton}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.screen} edges={['top', 'bottom']}>
      <View style={{ flex: 1 }}>
        <WebView
          key={attempt}
          ref={webRef}
          testID="map-webview"
          source={{ html, baseUrl: BASE_URL }}
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={(req) => isInternalUrl(req.url)}
          onMessage={(e) => {
            const m = e.nativeEvent.data;
            if (m === 'ready') {
              setLoading(false);
              mapReady.current = true;
              sendPos();
            }
            if (m === 'noroute') {
              setLoading(false);
              setNoRoute(true);
            }
          }}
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
        {noRoute || locState === 'denied' ? (
          <View style={s.note} pointerEvents="none">
            <Text style={s.noteText}>
              {noRoute
                ? 'Garis rute belum tersedia. Penanda asal dan tujuan tetap ditampilkan.'
                : 'Izin lokasi belum diberikan, jadi posisimu tidak ditampilkan di peta.'}
            </Text>
          </View>
        ) : null}
        {locState === 'active' ? (
          <Pressable
            onPress={() => webRef.current && webRef.current.injectJavaScript('window.__center&&window.__center();true;')}
            accessibilityRole="button"
            accessibilityLabel="Pusatkan ke posisiku"
            style={s.locate}
          >
            <Icon name="my-location" size={24} color={c.primaryText} />
          </Pressable>
        ) : null}
        {backButton}
      </View>
    </SafeAreaView>
  );
}
