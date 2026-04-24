// screens/ScanScreen.js
// Full scan screen: camera view → scan button → loading → result card
// Uses Expo Camera. Install deps first:
//   npx expo install expo-camera expo-image-picker

import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Image,
  Alert,
  SafeAreaView,
  Platform,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { scanCard } from '../services/scanService';

// ─── Colours (match your wireframe) ───────────────────────────────────────────
const C = {
  bg: '#0d0d12',
  surface: '#16161f',
  surface2: '#1e1e2a',
  border: 'rgba(255,255,255,0.07)',
  accent: '#f5c542',
  accent2: '#e8573a',
  green: '#3ecf8e',
  blue: '#4a9eff',
  text: '#f0eeff',
  muted: '#7a7a9a',
};

// ─── Scan states ──────────────────────────────────────────────────────────────
const STATE = {
  IDLE: 'idle',         // camera live, waiting for user
  SCANNING: 'scanning', // photo taken, APIs running
  RESULT: 'result',     // card found, showing result
  ERROR: 'error',       // something went wrong
};

export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanState, setScanState] = useState(STATE.IDLE);
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const cameraRef = useRef(null);

  // ── Permission gate ──────────────────────────────────────────────────────
  if (!permission) return <View style={styles.container} />;

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.permissionBox}>
          <Text style={styles.permissionIcon}>📷</Text>
          <Text style={styles.permissionTitle}>Camera Access Needed</Text>
          <Text style={styles.permissionSub}>
            PokéVault needs camera access to scan your cards.
          </Text>
          <TouchableOpacity style={styles.permissionBtn} onPress={requestPermission}>
            <Text style={styles.permissionBtnText}>Grant Access</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // ── Take photo and run the full pipeline ─────────────────────────────────
  async function handleScan() {
    if (!cameraRef.current || scanState === STATE.SCANNING) return;

    setScanState(STATE.SCANNING);
    setResult(null);
    setErrorMsg(null);

    try {
      // Capture photo as base64 (quality 0.8 is plenty for OCR)
      const photo = await cameraRef.current.takePictureAsync({
        base64: true,
        quality: 0.8,
        skipProcessing: Platform.OS === 'android', // faster on Android
      });

      const scanResult = await scanCard(photo.base64);

      if (scanResult.status === 'success') {
        setResult(scanResult);
        setScanState(STATE.RESULT);
      } else if (scanResult.status === 'partial') {
        // Vision worked but TCG lookup failed
        setResult(scanResult);
        setErrorMsg(scanResult.error);
        setScanState(STATE.ERROR);
      } else {
        setErrorMsg(scanResult.error);
        setScanState(STATE.ERROR);
      }
    } catch (err) {
      setErrorMsg(`Unexpected error: ${err.message}`);
      setScanState(STATE.ERROR);
    }
  }

  function handleReset() {
    setScanState(STATE.IDLE);
    setResult(null);
    setErrorMsg(null);
  }

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <SafeAreaView style={styles.container}>

      {/* Camera + viewfinder (always mounted so it stays live) */}
      <View style={[styles.cameraWrap, scanState !== STATE.IDLE && { opacity: 0.3 }]}>
        <CameraView ref={cameraRef} style={styles.camera} facing="back">
          {/* Corner brackets */}
          <View style={[styles.bracket, styles.tl]} />
          <View style={[styles.bracket, styles.tr]} />
          <View style={[styles.bracket, styles.bl]} />
          <View style={[styles.bracket, styles.br]} />
          <Text style={styles.cameraHint}>Hold card flat · Fill the frame</Text>
        </CameraView>
      </View>

      {/* ── IDLE: scan button ── */}
      {scanState === STATE.IDLE && (
        <View style={styles.actionArea}>
          <TouchableOpacity style={styles.scanBtn} onPress={handleScan} activeOpacity={0.8}>
            <Text style={styles.scanBtnText}>⚡  SCAN CARD</Text>
          </TouchableOpacity>
          <Text style={styles.scanHint}>Auto-identifies card name, set & price</Text>
        </View>
      )}

      {/* ── SCANNING: loading ── */}
      {scanState === STATE.SCANNING && (
        <View style={styles.actionArea}>
          <ActivityIndicator size="large" color={C.accent} />
          <Text style={styles.loadingText}>Identifying card…</Text>
          <Text style={styles.loadingSubtext}>Checking market prices</Text>
        </View>
      )}

      {/* ── RESULT: card found ── */}
      {scanState === STATE.RESULT && result?.card && (
        <ScrollView style={styles.resultScroll} showsVerticalScrollIndicator={false}>
          <ResultCard card={result.card} />
          <TouchableOpacity style={styles.resetBtn} onPress={handleReset}>
            <Text style={styles.resetBtnText}>Scan Another Card</Text>
          </TouchableOpacity>
        </ScrollView>
      )}

      {/* ── ERROR ── */}
      {scanState === STATE.ERROR && (
        <View style={styles.actionArea}>
          <Text style={styles.errorIcon}>⚠️</Text>
          <Text style={styles.errorTitle}>Scan Failed</Text>
          <Text style={styles.errorMsg}>{errorMsg}</Text>
          {/* Show what Vision did detect, if anything */}
          {result?.parsed?.name && (
            <Text style={styles.errorSub}>Detected text: "{result.parsed.name}"</Text>
          )}
          <TouchableOpacity style={styles.retryBtn} onPress={handleReset}>
            <Text style={styles.retryBtnText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      )}

    </SafeAreaView>
  );
}

// ─── Result card component ────────────────────────────────────────────────────
function ResultCard({ card }) {
  const p = card.prices;

  // Format price — show dash if null
  const fmt = (v) => v != null ? `$${v.toFixed(2)}` : '—';

  return (
    <View style={styles.resultCard}>

      {/* Card image */}
      {card.imageUrl && (
        <Image source={{ uri: card.imageUrl }} style={styles.cardImage} resizeMode="contain" />
      )}

      {/* Identity */}
      <Text style={styles.cardName}>{card.name}</Text>
      <Text style={styles.cardMeta}>{card.set}  ·  #{card.number}  ·  {card.rarity}</Text>

      {/* Divider */}
      <View style={styles.divider} />

      {/* TCGPlayer prices */}
      <Text style={styles.priceSource}>TCGPlayer</Text>
      <View style={styles.priceRow}>
        <PricePill label="Market" value={fmt(p.tcgMarket)} highlight />
        <PricePill label="Low" value={fmt(p.tcgLow)} />
        <PricePill label="Mid" value={fmt(p.tcgMid)} />
        <PricePill label="High" value={fmt(p.tcgHigh)} />
      </View>

      {/* Cardmarket prices (EU) */}
      {p.cardmarketAvg && (
        <>
          <Text style={[styles.priceSource, { marginTop: 12 }]}>Cardmarket (EU)</Text>
          <View style={styles.priceRow}>
            <PricePill label="Avg Sell" value={fmt(p.cardmarketAvg)} highlight />
            <PricePill label="Low" value={fmt(p.cardmarketLow)} />
            <PricePill label="Trend" value={fmt(p.cardmarketTrend)} />
          </View>
        </>
      )}

      {p.tcgUpdatedAt && (
        <Text style={styles.updatedAt}>Prices updated {p.tcgUpdatedAt}</Text>
      )}

      {/* Add to vault CTA */}
      <TouchableOpacity
        style={styles.vaultBtn}
        onPress={() => Alert.alert('Added!', `${card.name} added to your Vault.`)}
        activeOpacity={0.85}
      >
        <Text style={styles.vaultBtnText}>＋  Add to Vault</Text>
      </TouchableOpacity>
    </View>
  );
}

function PricePill({ label, value, highlight }) {
  return (
    <View style={[styles.pricePill, highlight && styles.pricePillHighlight]}>
      <Text style={styles.pillLabel}>{label}</Text>
      <Text style={[styles.pillValue, highlight && styles.pillValueHighlight]}>{value}</Text>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const BRACKET_SIZE = 28;
const BRACKET_THICKNESS = 3;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },

  // Camera
  cameraWrap: { height: 280, margin: 16, borderRadius: 20, overflow: 'hidden' },
  camera: { flex: 1 },
  bracket: {
    position: 'absolute', width: BRACKET_SIZE, height: BRACKET_SIZE,
    borderColor: C.accent, borderWidth: 0,
  },
  tl: { top: 16, left: 16, borderTopWidth: BRACKET_THICKNESS, borderLeftWidth: BRACKET_THICKNESS, borderTopLeftRadius: 4 },
  tr: { top: 16, right: 16, borderTopWidth: BRACKET_THICKNESS, borderRightWidth: BRACKET_THICKNESS, borderTopRightRadius: 4 },
  bl: { bottom: 16, left: 16, borderBottomWidth: BRACKET_THICKNESS, borderLeftWidth: BRACKET_THICKNESS, borderBottomLeftRadius: 4 },
  br: { bottom: 16, right: 16, borderBottomWidth: BRACKET_THICKNESS, borderRightWidth: BRACKET_THICKNESS, borderBottomRightRadius: 4 },
  cameraHint: { position: 'absolute', bottom: 12, alignSelf: 'center', fontSize: 11, color: 'rgba(255,255,255,0.5)', letterSpacing: 0.5 },

  // Action area
  actionArea: { flex: 1, alignItems: 'center', justifyContent: 'center', padding:60, gap: 8 },
  scanBtn: {
    backgroundColor: C.accent, paddingHorizontal: 40, paddingVertical: 16,
    borderRadius: 100, shadowColor: C.accent, shadowOpacity: 0.4, shadowRadius: 16, elevation: 6,
  },
  scanBtnText: { color: '#111', fontWeight: '800', fontSize: 15, letterSpacing: 1 },
  scanHint: { color: C.muted, fontSize: 12 },

  // Loading
  loadingText: { color: C.text, fontSize: 15, fontWeight: '600', marginTop: 12 },
  loadingSubtext: { color: C.muted, fontSize: 12 },

  // Error
  errorIcon: { fontSize: 32 },
  errorTitle: { color: C.text, fontSize: 15, fontWeight: '700' },
  errorMsg: { color: C.muted, fontSize: 12, textAlign: 'center', lineHeight: 18, maxWidth: 280 },
  errorSub: { color: C.muted, fontSize: 10, fontStyle: 'italic' },
  retryBtn: { marginTop: 8, borderWidth: 1, borderColor: C.accent, borderRadius: 100, paddingHorizontal: 28, paddingVertical: 11 },
  retryBtnText: { color: C.accent, fontWeight: '700', fontSize: 14 },

  // Result
  resultScroll: { flex: 1 },
  resultCard: { margin: 16, backgroundColor: C.surface, borderRadius: 20, borderWidth: 1, borderColor: C.border, padding: 18 },
  cardImage: { width: '100%', height: 200, marginBottom: 14 },
  cardName: { color: C.text, fontSize: 20, fontWeight: '800', marginBottom: 4 },
  cardMeta: { color: C.muted, fontSize: 12, marginBottom: 14 },
  divider: { height: 1, backgroundColor: C.border, marginBottom: 14 },

  priceSource: { color: C.muted, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 },
  priceRow: { flexDirection: 'row', gap: 8 },
  pricePill: {
    flex: 1, backgroundColor: C.surface2, borderRadius: 10,
    padding: 8, alignItems: 'center', borderWidth: 1, borderColor: C.border,
  },
  pricePillHighlight: { borderColor: 'rgba(62,207,142,0.4)', backgroundColor: 'rgba(62,207,142,0.07)' },
  pillLabel: { color: C.muted, fontSize: 9, textTransform: 'uppercase', letterSpacing: 0.5 },
  pillValue: { color: C.text, fontSize: 13, fontWeight: '700', marginTop: 3 },
  pillValueHighlight: { color: C.green },

  updatedAt: { color: C.muted, fontSize: 10, marginTop: 10, textAlign: 'right' },

  vaultBtn: {
    marginTop: 16, backgroundColor: C.accent, borderRadius: 14,
    paddingVertical: 14, alignItems: 'center',
  },
  vaultBtnText: { color: '#111', fontWeight: '800', fontSize: 15, letterSpacing: 0.5 },

  resetBtn: { margin: 16, marginTop: 4, alignItems: 'center', padding: 12 },
  resetBtnText: { color: C.muted, fontSize: 13 },

  // Permission
  permissionBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  permissionIcon: { fontSize: 48 },
  permissionTitle: { color: C.text, fontSize: 20, fontWeight: '800' },
  permissionSub: { color: C.muted, fontSize: 14, textAlign: 'center', lineHeight: 22 },
  permissionBtn: { marginTop: 8, backgroundColor: C.accent, paddingHorizontal: 32, paddingVertical: 14, borderRadius: 100 },
  permissionBtnText: { color: '#111', fontWeight: '800', fontSize: 15 },
});
