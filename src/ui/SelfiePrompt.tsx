import React from "react";
import {
  Image,
  Modal,
  Pressable,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { palette } from "./theme";
import type { SelfiePromptProps } from "./types";

const copy = {
  pickup: {
    eyebrow: "PICKUP CUE",
    title: "A moment to show up.",
    body: "A pickup cue was inferred while this app was active. Take a quick selfie as your habit check-in.",
  },
  app_open: {
    eyebrow: "APP-OPEN CUE",
    title: "You're here. Make it count.",
    body: "Opening the app is its own cue. Take a quick selfie to mark this moment.",
  },
  manual: {
    eyebrow: "YOUR PICKUP CUE",
    title: "A moment to show up.",
    body: "You logged a pickup cue. Take a quick selfie as your habit check-in.",
  },
};

export function SelfiePrompt({
  visible,
  reason,
  photoUri,
  busy = false,
  error,
  onTakeSelfie,
  onDismiss,
}: SelfiePromptProps) {
  const content = copy[reason];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <StatusBar barStyle="light-content" backgroundColor="#17231E" />
      <SafeAreaView style={styles.overlay}>
        <View style={styles.card}>
          <Pressable accessibilityLabel="Close selfie cue" accessibilityRole="button" onPress={onDismiss} style={styles.closeButton}>
            <Text style={styles.closeGlyph}>×</Text>
          </Pressable>

          <View style={styles.visual}>
            <View style={styles.visualRingLarge} />
            <View style={styles.visualRingSmall} />
            {photoUri ? (
              <Image source={{ uri: photoUri }} style={styles.photo} resizeMode="cover" />
            ) : (
              <View style={styles.cameraDisc}>
                <View style={styles.cameraBody}>
                  <View style={styles.cameraTop} />
                  <View style={styles.cameraLens}><View style={styles.cameraLensInner} /></View>
                </View>
              </View>
            )}
            <View style={styles.sparkleOne}><Text style={styles.sparkleGlyph}>✦</Text></View>
            <View style={styles.sparkleTwo}><Text style={styles.sparkleGlyphSmall}>✳</Text></View>
          </View>

          <Text style={styles.eyebrow}>{photoUri ? "MOMENT CAPTURED" : content.eyebrow}</Text>
          <Text style={styles.title}>{photoUri ? "You showed up." : content.title}</Text>
          <Text style={styles.body}>{photoUri ? "One small action, done. Keep that feeling with you." : content.body}</Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={photoUri ? onDismiss : onTakeSelfie}
            style={[styles.primaryButton, busy && styles.disabled]}
          >
            <Text style={styles.primaryButtonText}>{busy ? "Opening camera…" : photoUri ? "Done for now" : "Take a selfie"}</Text>
            <Text style={styles.buttonArrow}>{photoUri ? "✓" : "↗"}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={photoUri ? onTakeSelfie : onDismiss} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>{photoUri ? "Take another" : "Maybe later"}</Text>
          </Pressable>

          {!photoUri ? <Text style={styles.note}>Your camera may ask for permission the first time.</Text> : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(20,34,29,0.76)", alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  card: { width: "100%", maxWidth: 390, backgroundColor: palette.background, borderRadius: 25, padding: 22, overflow: "hidden" },
  closeButton: { width: 30, height: 30, borderRadius: 15, backgroundColor: palette.paper, alignSelf: "flex-end", alignItems: "center", justifyContent: "center", zIndex: 2 },
  closeGlyph: { color: palette.ink, fontSize: 23, lineHeight: 26, marginTop: -2 },
  visual: { height: 175, alignItems: "center", justifyContent: "center", marginTop: -7, marginBottom: 5 },
  visualRingLarge: { width: 179, height: 179, borderRadius: 90, backgroundColor: "#FFE6DB", position: "absolute" },
  visualRingSmall: { width: 133, height: 133, borderRadius: 67, backgroundColor: "#FFD7C5", position: "absolute" },
  cameraDisc: { width: 97, height: 97, borderRadius: 49, backgroundColor: palette.accent, alignItems: "center", justifyContent: "center", transform: [{ rotate: "-10deg" }] },
  cameraBody: { width: 49, height: 36, borderRadius: 7, backgroundColor: palette.paper, alignItems: "center", justifyContent: "center" },
  cameraTop: { position: "absolute", width: 24, height: 7, borderTopLeftRadius: 5, borderTopRightRadius: 5, backgroundColor: palette.paper, top: -5, left: 7 },
  cameraLens: { width: 24, height: 24, borderRadius: 12, borderWidth: 3, borderColor: palette.accent, alignItems: "center", justifyContent: "center" },
  cameraLensInner: { width: 7, height: 7, borderRadius: 4, backgroundColor: palette.accent },
  photo: { height: 115, width: 115, borderRadius: 58, borderWidth: 5, borderColor: palette.paper },
  sparkleOne: { position: "absolute", right: 58, top: 17 },
  sparkleGlyph: { color: palette.accent, fontSize: 24 },
  sparkleTwo: { position: "absolute", left: 54, bottom: 19 },
  sparkleGlyphSmall: { color: palette.accent, fontSize: 17 },
  eyebrow: { color: palette.accent, fontSize: 10, fontWeight: "800", letterSpacing: 1.8, textAlign: "center", marginTop: 10 },
  title: { color: palette.ink, fontSize: 29, lineHeight: 34, letterSpacing: -1, fontWeight: "800", textAlign: "center", marginTop: 8 },
  body: { color: palette.muted, fontSize: 13, lineHeight: 20, textAlign: "center", marginTop: 10, marginBottom: 25, paddingHorizontal: 9 },
  error: { color: palette.error, backgroundColor: "#FFF1EF", borderRadius: 9, overflow: "hidden", padding: 10, fontSize: 11, lineHeight: 16, marginBottom: 14, textAlign: "center" },
  primaryButton: { backgroundColor: palette.accent, borderRadius: 12, minHeight: 51, flexDirection: "row", alignItems: "center", justifyContent: "center" },
  primaryButtonText: { color: palette.paper, fontSize: 13, fontWeight: "800" },
  buttonArrow: { color: palette.paper, position: "absolute", right: 16, fontSize: 19, fontWeight: "700" },
  disabled: { opacity: 0.5 },
  secondaryButton: { alignItems: "center", paddingVertical: 14 },
  secondaryButtonText: { color: palette.forest, fontSize: 12, fontWeight: "800" },
  note: { color: palette.muted, fontSize: 10, textAlign: "center", marginTop: 1 },
});
