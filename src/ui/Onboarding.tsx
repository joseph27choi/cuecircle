import React, { useEffect, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { palette } from "./theme";
import type { OnboardingProps } from "./types";

type Mode = "create" | "join";

export function Onboarding({
  defaultServerUrl = "",
  busy = false,
  error,
  onCreateFamily,
  onJoinFamily,
}: OnboardingProps) {
  const [mode, setMode] = useState<Mode>("create");
  const [name, setName] = useState("");
  const [groupName, setGroupName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [serverUrl, setServerUrl] = useState(defaultServerUrl);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (defaultServerUrl) setServerUrl(defaultServerUrl);
  }, [defaultServerUrl]);

  const loading = busy || submitting;

  async function submit() {
    if (loading) return;
    const cleanName = name.trim();
    const cleanGroupName = groupName.trim();
    const cleanInviteCode = inviteCode.trim().toUpperCase();
    const cleanServerUrl = serverUrl.trim().replace(/\/+$/, "");

    if (!cleanName) {
      setLocalError("Add your name to continue.");
      return;
    }
    if (mode === "create" && !cleanGroupName) {
      setLocalError("Give your family space a name.");
      return;
    }
    if (mode === "join" && !cleanInviteCode) {
      setLocalError("Enter the invite code from your family.");
      return;
    }
    if (!/^https?:\/\/\S+$/i.test(cleanServerUrl)) {
      setLocalError("Enter a server address starting with http:// or https://.");
      return;
    }

    setLocalError(null);
    setSubmitting(true);
    Keyboard.dismiss();
    try {
      if (mode === "create") {
        await onCreateFamily({
          name: cleanName,
          groupName: cleanGroupName,
          serverUrl: cleanServerUrl,
        });
      } else {
        await onJoinFamily({
          name: cleanName,
          inviteCode: cleanInviteCode,
          serverUrl: cleanServerUrl,
        });
      }
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : "Could not connect. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor={palette.background} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.brandRow}>
            <View style={styles.brandMark}><Text style={styles.brandGlyph}>c.</Text></View>
            <Text style={styles.brandName}>cuecircle</Text>
            <View style={styles.brandTag}><Text style={styles.brandTagText}>FAMILY SPACE</Text></View>
          </View>

          <View style={styles.headlineBlock}>
            <Text style={styles.eyebrow}>SMALL MOMENTS, SHARED</Text>
            <Text style={styles.headline}>A little cue. {"\n"}A better day.</Text>
            <Text style={styles.intro}>
              Keep your family in the loop, then turn everyday moments into habits that stick.
            </Text>
          </View>

          <View style={styles.preview}>
            <View style={styles.previewOrbitOne} />
            <View style={styles.previewOrbitTwo} />
            <View style={styles.previewTop}>
              <Text style={styles.previewEyebrow}>YOUR FAMILY FEED</Text>
              <View style={styles.previewLive}><View style={styles.previewDot} /><Text style={styles.previewLiveText}>Together</Text></View>
            </View>
            <View style={styles.previewLine}>
              <View style={[styles.previewIcon, { backgroundColor: "#FCE7D5" }]}><Text style={styles.previewEmoji}>↗</Text></View>
              <View style={styles.previewTextWrap}>
                <Text style={styles.previewLineTitle}>New place, new cue</Text>
                <Text style={styles.previewLineSub}>A moment to check in</Text>
              </View>
              <Text style={styles.previewTime}>now</Text>
            </View>
            <View style={styles.previewLine}>
              <View style={[styles.previewIcon, { backgroundColor: "#D9EEE2" }]}><Text style={styles.previewEmoji}>✦</Text></View>
              <View style={styles.previewTextWrap}>
                <Text style={styles.previewLineTitle}>Habit captured</Text>
                <Text style={styles.previewLineSub}>One step at a time</Text>
              </View>
              <View style={styles.faceStack}><Text style={styles.faceText}>☺</Text></View>
            </View>
          </View>

          <View style={styles.formCard}>
            <Text style={styles.formTitle}>Get started</Text>
            <Text style={styles.formIntro}>Make a space for your people, or join theirs.</Text>

            <View style={styles.modeTabs}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: mode === "create" }}
                onPress={() => { setMode("create"); setLocalError(null); }}
                style={[styles.modeTab, mode === "create" && styles.modeTabSelected]}
              >
                <Text style={[styles.modeText, mode === "create" && styles.modeTextSelected]}>Create a family</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: mode === "join" }}
                onPress={() => { setMode("join"); setLocalError(null); }}
                style={[styles.modeTab, mode === "join" && styles.modeTabSelected]}
              >
                <Text style={[styles.modeText, mode === "join" && styles.modeTextSelected]}>Join with code</Text>
              </Pressable>
            </View>

            <Text style={styles.label}>YOUR NAME</Text>
            <TextInput
              accessibilityLabel="Your name"
              autoCapitalize="words"
              editable={!loading}
              onChangeText={setName}
              placeholder="What should we call you?"
              placeholderTextColor="#9AA49E"
              style={styles.input}
              value={name}
            />

            <Text style={styles.label}>{mode === "create" ? "FAMILY NAME" : "INVITE CODE"}</Text>
            {mode === "create" ? (
              <TextInput
                accessibilityLabel="Family name"
                autoCapitalize="words"
                editable={!loading}
                onChangeText={setGroupName}
                placeholder="The little crew"
                placeholderTextColor="#9AA49E"
                style={styles.input}
                value={groupName}
              />
            ) : (
              <TextInput
                accessibilityLabel="Invite code"
                autoCapitalize="characters"
                autoCorrect={false}
                editable={!loading}
                onChangeText={setInviteCode}
                placeholder="Enter your family's code"
                placeholderTextColor="#9AA49E"
                style={styles.input}
                value={inviteCode}
              />
            )}

            <Text style={styles.label}>FAMILY SERVER</Text>
            <TextInput
              accessibilityLabel="Family server address"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!loading}
              keyboardType="url"
              onChangeText={setServerUrl}
              placeholder="https://your-family-server.com"
              placeholderTextColor="#9AA49E"
              style={styles.input}
              value={serverUrl}
            />
            <Text style={styles.helper}>Use an address every family phone can reach.</Text>
            {/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::|\/|$)/i.test(serverUrl.trim()) ? (
              <Text style={styles.localhostNote}>On a phone, localhost means this phone. Use your server's LAN address or public URL.</Text>
            ) : null}

            {(localError || error) ? <Text style={styles.error}>{localError || error}</Text> : null}

            <Pressable
              accessibilityRole="button"
              disabled={loading}
              onPress={submit}
              style={[styles.primaryButton, loading && styles.buttonDisabled]}
            >
              <Text style={styles.primaryButtonText}>
                {loading ? "Connecting…" : mode === "create" ? "Create family space" : "Join family space"}
              </Text>
              <Text style={styles.arrow}>↗</Text>
            </Pressable>
          </View>

          <Text style={styles.privacyNote}>
            Location and battery sharing begin only after you enable tracking. You can pause it anytime.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: palette.background },
  content: { paddingHorizontal: 22, paddingTop: 20, paddingBottom: 42, maxWidth: 620, width: "100%", alignSelf: "center" },
  brandRow: { flexDirection: "row", alignItems: "center" },
  brandMark: { width: 34, height: 34, borderRadius: 11, backgroundColor: palette.accent, justifyContent: "center", alignItems: "center" },
  brandGlyph: { color: palette.paper, fontSize: 23, fontWeight: "800", lineHeight: 27, marginTop: -2 },
  brandName: { color: palette.ink, fontSize: 21, fontWeight: "800", letterSpacing: -0.9, marginLeft: 8 },
  brandTag: { marginLeft: "auto", borderRadius: 8, borderWidth: 1, borderColor: palette.line, paddingHorizontal: 8, paddingVertical: 5 },
  brandTagText: { color: palette.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  headlineBlock: { marginTop: 30, marginBottom: 23 },
  eyebrow: { color: palette.accent, fontSize: 11, fontWeight: "800", letterSpacing: 2.2, marginBottom: 9 },
  headline: { color: palette.ink, fontSize: 42, lineHeight: 46, letterSpacing: -2.2, fontWeight: "800" },
  intro: { color: palette.muted, fontSize: 15, lineHeight: 23, maxWidth: 430, marginTop: 11 },
  preview: { overflow: "hidden", backgroundColor: palette.forest, borderRadius: 23, padding: 18, marginBottom: 25 },
  previewOrbitOne: { position: "absolute", width: 190, height: 190, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", borderRadius: 95, right: -55, top: -62 },
  previewOrbitTwo: { position: "absolute", width: 130, height: 130, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", borderRadius: 65, right: -25, top: -30 },
  previewTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 13 },
  previewEyebrow: { color: "#C5D9CF", fontSize: 10, fontWeight: "800", letterSpacing: 1.6 },
  previewLive: { flexDirection: "row", alignItems: "center", backgroundColor: "rgba(255,255,255,0.12)", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20 },
  previewDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.yellow, marginRight: 6 },
  previewLiveText: { color: palette.paper, fontSize: 10, fontWeight: "700" },
  previewLine: { backgroundColor: palette.paper, borderRadius: 14, padding: 10, flexDirection: "row", alignItems: "center", marginTop: 7 },
  previewIcon: { height: 35, width: 35, borderRadius: 11, alignItems: "center", justifyContent: "center", marginRight: 10 },
  previewEmoji: { color: palette.forest, fontSize: 18, fontWeight: "700" },
  previewTextWrap: { flex: 1 },
  previewLineTitle: { color: palette.ink, fontSize: 12, fontWeight: "800" },
  previewLineSub: { color: palette.muted, fontSize: 10, marginTop: 2 },
  previewTime: { color: palette.muted, fontSize: 10 },
  faceStack: { width: 25, height: 25, borderRadius: 13, backgroundColor: palette.peach, alignItems: "center", justifyContent: "center" },
  faceText: { color: palette.accent, fontSize: 18 },
  formCard: { backgroundColor: palette.paper, borderRadius: 23, padding: 20, borderWidth: 1, borderColor: palette.line },
  formTitle: { color: palette.ink, fontSize: 23, fontWeight: "800", letterSpacing: -0.7 },
  formIntro: { color: palette.muted, fontSize: 13, marginTop: 4, marginBottom: 19 },
  modeTabs: { flexDirection: "row", backgroundColor: palette.background, borderRadius: 12, padding: 4, marginBottom: 19 },
  modeTab: { flex: 1, alignItems: "center", paddingVertical: 11, borderRadius: 9 },
  modeTabSelected: { backgroundColor: palette.paper, shadowColor: palette.ink, shadowOpacity: 0.07, shadowRadius: 4, elevation: 2 },
  modeText: { color: palette.muted, fontSize: 12, fontWeight: "700" },
  modeTextSelected: { color: palette.ink },
  label: { color: palette.ink, fontSize: 10, fontWeight: "800", letterSpacing: 1.4, marginBottom: 7, marginTop: 3 },
  input: { minHeight: 48, borderRadius: 11, borderWidth: 1, borderColor: palette.line, backgroundColor: "#FAFBF8", paddingHorizontal: 14, color: palette.ink, fontSize: 14, marginBottom: 15 },
  helper: { color: palette.muted, fontSize: 11, lineHeight: 16, marginTop: -8, marginBottom: 17 },
  localhostNote: { color: "#9A6626", backgroundColor: "#FFF5E5", overflow: "hidden", borderRadius: 9, padding: 9, fontSize: 11, lineHeight: 16, marginTop: -8, marginBottom: 15 },
  error: { color: palette.error, backgroundColor: "#FFF1EF", overflow: "hidden", borderRadius: 9, padding: 10, marginBottom: 13, fontSize: 12, lineHeight: 18 },
  primaryButton: { backgroundColor: palette.accent, minHeight: 51, borderRadius: 12, paddingHorizontal: 16, alignItems: "center", flexDirection: "row", justifyContent: "center" },
  buttonDisabled: { opacity: 0.55 },
  primaryButtonText: { color: palette.paper, fontWeight: "800", fontSize: 14 },
  arrow: { color: palette.paper, position: "absolute", right: 16, fontSize: 21, lineHeight: 23 },
  privacyNote: { color: palette.muted, fontSize: 11, lineHeight: 17, textAlign: "center", marginTop: 17, paddingHorizontal: 15 },
});
