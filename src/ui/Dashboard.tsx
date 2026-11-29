import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { palette } from "./theme";
import type { DashboardProps, FamilyMember, FeedItem } from "./types";

type Tab = "home" | "chat";

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "?";
}

function batteryLabel(value: number | null | undefined) {
  return value == null || !Number.isFinite(value)
    ? "—"
    : `${Math.max(0, Math.min(100, Math.round(value)))}%`;
}

function coordinateLabel(latitude: number | null | undefined, longitude: number | null | undefined) {
  if (latitude == null || longitude == null || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
}

function timeValue(value: string | number | null | undefined) {
  if (value == null) return NaN;
  return typeof value === "number" ? value : new Date(value).getTime();
}

function timeAgo(value: string | number | null | undefined) {
  const stamp = timeValue(value);
  if (!Number.isFinite(stamp)) return "No update yet";
  const minutes = Math.max(0, Math.floor((Date.now() - stamp) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function timeOfDay(value: string | number) {
  const stamp = timeValue(value);
  if (!Number.isFinite(stamp)) return "";
  return new Date(stamp).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function sectionTitle(title: string, meta?: string, onMetaPress?: () => void) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {meta ? onMetaPress ? (
        <Pressable accessibilityRole="button" onPress={onMetaPress}><Text style={styles.sectionMeta}>{meta}</Text></Pressable>
      ) : <Text style={styles.sectionMeta}>{meta}</Text> : null}
    </View>
  );
}

function MemberCard({ member, index }: { member: FamilyMember; index: number }) {
  const status = member.status;
  const sharing = !!status?.sharingEnabled;
  const coordinates = sharing ? coordinateLabel(status?.latitude, status?.longitude) : null;
  const avatarColors = ["#FFE3D7", "#DCECDD", "#E6E2F3", "#FBE9C9"];
  const avatarInk = ["#B95741", "#35705C", "#6C5E94", "#A97929"];

  return (
    <View style={styles.memberCard}>
      <View style={styles.memberHead}>
        <View style={[styles.memberAvatar, { backgroundColor: avatarColors[index % avatarColors.length] }]}>
          <Text style={[styles.memberAvatarText, { color: avatarInk[index % avatarInk.length] }]}>{initials(member.name)}</Text>
        </View>
        <View style={styles.memberHeadText}>
          <Text style={styles.memberName}>{member.name}{member.isSelf ? "  ·  You" : ""}</Text>
          <Text style={styles.memberUpdated}>{timeAgo(status?.updatedAt)}</Text>
        </View>
        <View style={[styles.sharingPill, !sharing && styles.pausedPill]}>
          <View style={[styles.tinyDot, !sharing && styles.tinyDotPaused]} />
          <Text style={[styles.sharingPillText, !sharing && styles.pausedPillText]}>{sharing ? "Sharing" : "Paused"}</Text>
        </View>
      </View>
      <View style={styles.memberDetails}>
        <View style={styles.memberDetailItem}>
          <Text style={styles.detailLabel}>LOCATION</Text>
          <Text style={styles.detailValue}>{sharing ? (coordinates || "Waiting for a fix") : "Not sharing"}</Text>
          {coordinates ? (
            <Pressable accessibilityRole="link" onPress={() => {
              void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${status?.latitude},${status?.longitude}`).catch(() => {});
            }}>
              <Text style={styles.mapLink}>Open map ↗</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.detailDivider} />
        <View style={styles.memberDetailItemSmall}>
          <Text style={styles.detailLabel}>BATTERY</Text>
          <Text style={styles.detailValue}>{sharing ? batteryLabel(status?.batteryPercent) : "—"}</Text>
        </View>
      </View>
    </View>
  );
}

function eventGlyph(type?: string | null) {
  switch (type) {
    case "pickup": return "↗";
    case "app_open": return "◉";
    case "location":
    case "location_changed":
    case "location_change": return "⌖";
    case "selfie": return "✦";
    default: return "•";
  }
}

function eventLabel(item: FeedItem) {
  if (item.type === "pickup" && item.source === "app_open") return "APP-OPEN CUE";
  if (item.type === "pickup") return "PICKUP CUE";
  if (item.type === "location_changed") return "LOCATION CHANGE";
  return "FAMILY UPDATE";
}

function FeedRow({ item }: { item: FeedItem }) {
  if (item.kind === "event") {
    return (
      <View style={styles.eventRow}>
        <View style={styles.eventIcon}><Text style={styles.eventGlyph}>{eventGlyph(item.type)}</Text></View>
        <View style={styles.eventBody}>
          <Text style={styles.eventActor}>{eventLabel(item)}</Text>
          <Text style={styles.eventText}>{item.text}</Text>
          {item.type === "location_changed" ? <Text style={styles.eventCoordinates}>{coordinateLabel(item.latitude, item.longitude)}</Text> : null}
          <Text style={styles.eventTime}>{timeOfDay(item.createdAt)}</Text>
        </View>
      </View>
    );
  }

  const self = item.isSelf;
  return (
    <View style={[styles.messageRow, self && styles.messageRowSelf]}>
      {!self ? <View style={styles.chatAvatar}><Text style={styles.chatAvatarText}>{initials(item.actorName)}</Text></View> : null}
      <View style={[styles.messageBubble, self && styles.messageBubbleSelf]}>
        <Text style={[styles.messageAuthor, self && styles.messageAuthorSelf]}>{self ? "You" : item.actorName}</Text>
        <Text style={[styles.messageText, self && styles.messageTextSelf]}>{item.text}</Text>
        <Text style={[styles.messageTime, self && styles.messageTimeSelf]}>{timeOfDay(item.createdAt)}</Text>
      </View>
    </View>
  );
}

export function Dashboard({
  session,
  members,
  feed,
  device,
  tracking,
  locationHabit,
  savingLocationHabit = false,
  locationHabitError,
  selfiePromptPending = false,
  sendingChat = false,
  onSendChat,
  onSaveLocationHabit,
  onManualPickupCue,
  onEnableTracking,
  onPauseTracking,
  onTakeSelfie,
  onSignOut,
  onRefresh,
}: DashboardProps) {
  const [tab, setTab] = useState<Tab>("home");
  const [draft, setDraft] = useState("");
  const [chatError, setChatError] = useState<string | null>(null);
  const [localSending, setLocalSending] = useState(false);
  const [inviteFeedback, setInviteFeedback] = useState<string | null>(null);
  const chatScrollRef = useRef<ScrollView>(null);
  const [habitDraft, setHabitDraft] = useState(locationHabit);
  const [localHabitSaving, setLocalHabitSaving] = useState(false);
  const [localHabitError, setLocalHabitError] = useState<string | null>(null);
  useEffect(() => { setHabitDraft(locationHabit); }, [locationHabit]);
  const canSaveHabit = habitDraft.trim().length >= 3 && habitDraft.trim() !== locationHabit && !savingLocationHabit && !localHabitSaving;
  const orderedFeed = useMemo(
    () => [...feed].sort((a, b) => timeValue(a.createdAt) - timeValue(b.createdAt)),
    [feed],
  );
  const recentFeed = orderedFeed.slice(-3).reverse();
  const coordinates = coordinateLabel(device.latitude, device.longitude);
  const sharing = tracking.enabled && (tracking.permission === "foreground" || tracking.permission === "background");
  const isWeb = Platform.OS === "web";
  const permissionNote = tracking.permission === "background"
    ? "Background location is allowed."
    : tracking.permission === "foreground"
      ? isWeb ? "Location updates while this page is visible." : "Location updates run while the app is open. Allow background location in Settings for updates while away."
      : tracking.permission === "denied"
        ? "Location access is off. Enable it to share your position."
        : "Enable tracking and allow location access to start sharing.";

  async function sendMessage() {
    const message = draft.trim();
    if (!message || sendingChat || localSending) return;
    setChatError(null);
    setLocalSending(true);
    try {
      await onSendChat(message);
      setDraft("");
    } catch (cause) {
      setChatError(cause instanceof Error ? cause.message : "Message could not be sent.");
    } finally {
      setLocalSending(false);
    }
  }

  async function saveLocationHabit() {
    const next = habitDraft.trim();
    if (!canSaveHabit) return;
    setLocalHabitError(null);
    setLocalHabitSaving(true);
    try {
      await onSaveLocationHabit(next);
    } catch (cause) {
      setLocalHabitError(cause instanceof Error ? cause.message : "Action could not be saved.");
    } finally {
      setLocalHabitSaving(false);
    }
  }

  async function shareInvite() {
    const message = `Join ${session.groupName} on CueCircle.\nInvite code: ${session.inviteCode}\nFamily server: ${session.serverUrl}`;
    if (!isWeb) {
      await Share.share({ message }).catch(() => {});
      return;
    }
    setInviteFeedback(null);
    try {
      const invite = `${message}\nOpen CueCircle: ${window.location.origin}`;
      if (navigator.share) {
        await navigator.share({ text: invite });
      } else {
        await navigator.clipboard.writeText(invite);
        setInviteFeedback("Invite copied.");
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) {
        setInviteFeedback("Select and copy the code above to share it.");
      }
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor={palette.background} />
      <View style={styles.shell}>
        <View style={styles.header}>
          <View style={styles.headerTitleBlock}>
            <Text style={styles.headerEyebrow}>YOUR FAMILY SPACE</Text>
            <Text numberOfLines={1} style={styles.headerTitle}>{session.groupName}</Text>
          </View>
          <Pressable accessibilityLabel="Refresh family updates" accessibilityRole="button" onPress={onRefresh} style={styles.headerCircle}>
            <Text style={styles.headerCircleIcon}>↻</Text>
          </Pressable>
          <Pressable accessibilityLabel="Sign out" accessibilityRole="button" onPress={onSignOut} style={styles.headerAvatar}>
            <Text style={styles.headerAvatarText}>{initials(session.name)}</Text>
          </Pressable>
        </View>

        <View style={styles.tabs}>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: tab === "home" }} onPress={() => setTab("home")} style={[styles.tab, tab === "home" && styles.tabActive]}>
            <Text style={[styles.tabText, tab === "home" && styles.tabTextActive]}>Overview</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: tab === "chat" }} onPress={() => setTab("chat")} style={[styles.tab, tab === "chat" && styles.tabActive]}>
            <Text style={[styles.tabText, tab === "chat" && styles.tabTextActive]}>Family chat</Text>
          </Pressable>
        </View>

        {tab === "home" ? (
          <ScrollView contentContainerStyle={styles.homeContent} showsVerticalScrollIndicator={false}>
            <View style={styles.welcomeRow}>
              <View>
                <Text style={styles.welcomeEyebrow}>{new Date().toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" }).toUpperCase()}</Text>
                <Text style={styles.welcomeTitle}>A good day to show up.</Text>
              </View>
              <Text style={styles.sparkle}>✳</Text>
            </View>

            <View style={styles.deviceCard}>
              <View style={styles.cardOrbitOne} />
              <View style={styles.cardOrbitTwo} />
              <View style={styles.deviceTop}>
                <View style={styles.liveStatus}><View style={[styles.liveDot, !sharing && styles.liveDotPaused]} /><Text style={styles.liveText}>{sharing ? "YOUR PHONE IS SHARING" : "TRACKING IS PAUSED"}</Text></View>
                <Text style={styles.deviceMiniIcon}>⌖</Text>
              </View>
              <View style={styles.batteryRow}>
                <Text style={styles.batteryNumber}>{batteryLabel(device.batteryPercent)}</Text>
                <View style={styles.batteryGlyph}><View style={[styles.batteryFill, { width: `${Math.max(0, Math.min(100, device.batteryPercent ?? 0))}%` }]} /><View style={styles.batteryCap} /></View>
              </View>
              <Text style={styles.batteryCaption}>{isWeb && device.batteryPercent === null ? "BATTERY UNAVAILABLE IN THIS BROWSER" : "CURRENT BATTERY"}</Text>
              <View style={styles.deviceDivider} />
              <View style={styles.locationRow}>
                <View style={styles.locationMark}><Text style={styles.locationMarkText}>⌖</Text></View>
                <View style={styles.locationTextBlock}>
                  <Text style={styles.locationLabel}>Last location</Text>
                  <Text style={styles.locationValue}>{coordinates || "Waiting for a location"}</Text>
                  <Text style={styles.locationUpdated}>{timeAgo(device.updatedAt)}</Text>
                </View>
                <Pressable accessibilityRole="button" disabled={tracking.busy} onPress={sharing ? onPauseTracking : onEnableTracking} style={styles.trackingButton}>
                  <Text style={styles.trackingButtonText}>{tracking.busy ? "Wait…" : sharing ? "Pause" : "Enable"}</Text>
                </Pressable>
              </View>
            </View>
            <Text style={styles.permissionNote}>{permissionNote}</Text>
            {tracking.error ? <Text style={styles.trackingError}>{tracking.error}</Text> : null}

            {selfiePromptPending ? (
              <View style={styles.selfieBanner}>
                <View style={styles.selfieBannerIcon}><Text style={styles.selfieBannerGlyph}>✦</Text></View>
                <View style={styles.selfieBannerText}>
                  <Text style={styles.selfieBannerTitle}>Your selfie cue is here</Text>
                  <Text style={styles.selfieBannerSub}>A quick check-in can lock in the moment.</Text>
                </View>
                <Pressable accessibilityRole="button" onPress={onTakeSelfie} style={styles.selfieBannerButton}><Text style={styles.selfieBannerButtonText}>Open</Text></Pressable>
              </View>
            ) : null}

            {sectionTitle("Your family", `${members.length} ${members.length === 1 ? "member" : "members"}`)}
            {members.length ? members.map((member, index) => <MemberCard key={member.id} member={member} index={index} />) : (
              <View style={styles.emptyCard}><Text style={styles.emptyIcon}>♡</Text><Text style={styles.emptyTitle}>Your crew starts here</Text><Text style={styles.emptyText}>Share the invite code below to bring someone in.</Text></View>
            )}

            <View style={styles.inviteCard}>
              <View style={styles.inviteIcon}><Text style={styles.inviteGlyph}>✉</Text></View>
              <View style={styles.inviteBody}><Text style={styles.inviteTitle}>Bring someone in</Text><Text style={styles.inviteSubtitle}>Share this code with your family</Text></View>
              <View style={styles.inviteActions}>
                <Text selectable style={styles.inviteCode}>{session.inviteCode}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Share family invite" onPress={shareInvite}><Text style={styles.inviteShare}>Share ↗</Text></Pressable>
              </View>
            </View>
            {inviteFeedback ? <Text style={styles.permissionNote} accessibilityLiveRegion="polite">{inviteFeedback}</Text> : null}

            <View style={styles.cueCard}>
              <View style={styles.cueCircle} />
              <Text style={styles.cueEyebrow}>A CUE FOR YOUR HABIT</Text>
              <Text style={styles.cueTitle}>Picked up your phone?</Text>
              <Text style={styles.cueCopy}>Notice the moment, then do one small thing you meant to do.</Text>
              <Pressable accessibilityRole="button" onPress={onManualPickupCue} style={styles.cueButton}><Text style={styles.cueButtonText}>Log a pickup cue</Text><Text style={styles.cueArrow}>↗</Text></Pressable>
              <Text style={styles.cueFinePrint}>{isWeb ? "Log pickups manually in the browser." : "Automatic pickup cues are inferred only while this app is active. Opening the app is a separate cue."}</Text>
            </View>

            <View style={styles.habitCard}>
              <View style={styles.habitTop}>
                <View style={styles.habitIcon}><Text style={styles.habitIconText}>⌖</Text></View>
                <View style={styles.habitHeading}>
                  <Text style={styles.habitEyebrow}>LOCATION HABIT</Text>
                  <Text style={styles.habitTitle}>For each new place</Text>
                </View>
              </View>
              <Text style={styles.habitDescription}>{isWeb ? "A confirmed location change posts to family chat while this page is visible." : "A confirmed location change posts to family chat and cues this action. Pickup cues still ask for a selfie."}</Text>
              <Text style={styles.habitCurrent}>Current action: {locationHabit.trim() || "None set yet"}</Text>
              <View style={styles.habitEditor}>
                <TextInput
                  accessibilityLabel="Action to do after a location change"
                  autoCapitalize="sentences"
                  editable={!savingLocationHabit && !localHabitSaving}
                  maxLength={100}
                  onChangeText={(value) => { setHabitDraft(value); setLocalHabitError(null); }}
                  placeholder="e.g. Drink a glass of water"
                  placeholderTextColor="#9AA49E"
                  style={styles.habitInput}
                  value={habitDraft}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={!canSaveHabit}
                  onPress={saveLocationHabit}
                  style={[styles.habitSave, !canSaveHabit && styles.habitSaveDisabled]}
                >
                  <Text style={styles.habitSaveText}>{savingLocationHabit || localHabitSaving ? "Saving" : "Save"}</Text>
                </Pressable>
              </View>
              {localHabitError || locationHabitError ? <Text style={styles.habitError}>{localHabitError || locationHabitError}</Text> : null}
            </View>

            {sectionTitle("Recent moments", "See all ↗", () => setTab("chat"))}
            <View style={styles.recentCard}>
              {recentFeed.length ? recentFeed.map((item, index) => (
                <View key={item.id} style={[styles.recentRow, index < recentFeed.length - 1 && styles.recentRowBorder]}>
                  <View style={styles.recentIcon}><Text style={styles.recentGlyph}>{item.kind === "message" ? "›" : eventGlyph(item.type)}</Text></View>
                  <View style={styles.recentTextBlock}><Text numberOfLines={1} style={styles.recentActor}>{item.actorName || "Family update"}</Text><Text numberOfLines={2} style={styles.recentText}>{item.text}</Text></View>
                  <Text style={styles.recentTime}>{timeAgo(item.createdAt)}</Text>
                </View>
              )) : <View style={styles.recentEmpty}><Text style={styles.recentEmptyText}>Your family's moments will appear here.</Text></View>}
            </View>
            {device.photoUri ? (
              <View style={styles.photoCard}><Image source={{ uri: device.photoUri }} style={styles.photoThumb} /><View><Text style={styles.photoTitle}>Your latest selfie</Text><Text style={styles.photoSub}>A habit moment captured</Text></View></View>
            ) : null}
            <Pressable accessibilityRole="button" onPress={onSignOut} style={styles.signOut}><Text style={styles.signOutText}>Sign out of this phone  ↗</Text></Pressable>
          </ScrollView>
        ) : (
          <KeyboardAvoidingView style={styles.chatFlex} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
            <View style={styles.chatHeading}>
              <Text style={styles.chatHeadingTitle}>The family feed <Text style={styles.chatHeadingSpark}>✳</Text></Text>
              <Text style={styles.chatHeadingSub}>Messages and cue updates, all together.</Text>
            </View>
            <ScrollView ref={chatScrollRef} onContentSizeChange={() => chatScrollRef.current?.scrollToEnd({ animated: true })} contentContainerStyle={styles.feedContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {orderedFeed.length ? orderedFeed.map((item) => <FeedRow key={item.id} item={item} />) : (
                <View style={styles.chatEmpty}><Text style={styles.chatEmptyGlyph}>✳</Text><Text style={styles.chatEmptyTitle}>Start the conversation</Text><Text style={styles.chatEmptySub}>Say hello, or wait for your first habit cue to arrive.</Text></View>
              )}
            </ScrollView>
            {chatError ? <Text style={styles.chatError}>{chatError}</Text> : null}
            <View style={styles.composer}>
              <TextInput
                accessibilityLabel="Message your family"
                editable={!sendingChat && !localSending}
                multiline
                onChangeText={setDraft}
                placeholder="Message your family…"
                placeholderTextColor="#9AA49E"
                style={styles.composerInput}
                value={draft}
              />
              <Pressable accessibilityLabel="Send message" accessibilityRole="button" disabled={!draft.trim() || sendingChat || localSending} onPress={sendMessage} style={[styles.sendButton, (!draft.trim() || sendingChat || localSending) && styles.sendButtonDisabled]}>
                <Text style={styles.sendGlyph}>↑</Text>
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: palette.background },
  shell: { flex: 1, width: "100%", maxWidth: 700, alignSelf: "center" },
  header: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 15, flexDirection: "row", alignItems: "center" },
  headerTitleBlock: { flex: 1, minWidth: 0 },
  headerEyebrow: { color: palette.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1.7, marginBottom: 4 },
  headerTitle: { color: palette.ink, fontSize: 23, fontWeight: "800", letterSpacing: -0.8 },
  headerCircle: { width: 38, height: 38, borderRadius: 13, backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line, justifyContent: "center", alignItems: "center", marginLeft: 9 },
  headerCircleIcon: { color: palette.ink, fontSize: 23, lineHeight: 26 },
  headerAvatar: { width: 38, height: 38, borderRadius: 13, backgroundColor: palette.peach, justifyContent: "center", alignItems: "center", marginLeft: 9 },
  headerAvatarText: { color: "#C56044", fontWeight: "800", fontSize: 13 },
  tabs: { flexDirection: "row", borderBottomWidth: 1, borderColor: palette.line, paddingHorizontal: 22 },
  tab: { paddingHorizontal: 5, paddingTop: 3, paddingBottom: 14, marginRight: 28, flexDirection: "row", alignItems: "center", borderBottomWidth: 2, borderBottomColor: "transparent" },
  tabActive: { borderBottomColor: palette.accent },
  tabText: { color: palette.muted, fontSize: 13, fontWeight: "700" },
  tabTextActive: { color: palette.ink },
  homeContent: { paddingHorizontal: 22, paddingTop: 22, paddingBottom: 46 },
  welcomeRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 17 },
  welcomeEyebrow: { color: palette.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1.5, marginBottom: 5 },
  welcomeTitle: { color: palette.ink, fontSize: 25, fontWeight: "800", letterSpacing: -0.8 },
  sparkle: { color: palette.accent, fontSize: 27 },
  deviceCard: { backgroundColor: palette.forest, borderRadius: 22, padding: 20, overflow: "hidden" },
  cardOrbitOne: { position: "absolute", width: 240, height: 240, borderRadius: 120, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", right: -83, top: -76 },
  cardOrbitTwo: { position: "absolute", width: 175, height: 175, borderRadius: 90, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", right: -51, top: -44 },
  deviceTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  liveStatus: { flexDirection: "row", alignItems: "center" },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#B7E89D", marginRight: 8 },
  liveDotPaused: { backgroundColor: palette.yellow },
  liveText: { color: "#D8E7DF", fontSize: 9, fontWeight: "800", letterSpacing: 1.4 },
  deviceMiniIcon: { color: "#BDD4C9", fontSize: 24 },
  batteryRow: { flexDirection: "row", alignItems: "center", marginTop: 8 },
  batteryNumber: { color: palette.paper, fontSize: 48, lineHeight: 55, fontWeight: "800", letterSpacing: -2.7 },
  batteryGlyph: { width: 40, height: 19, borderRadius: 4, borderWidth: 2, borderColor: "#CDE2D3", padding: 2, marginLeft: 12, justifyContent: "center" },
  batteryFill: { height: 11, borderRadius: 1, backgroundColor: palette.yellow },
  batteryCap: { position: "absolute", right: -6, width: 3, height: 7, backgroundColor: "#CDE2D3", borderTopRightRadius: 2, borderBottomRightRadius: 2 },
  batteryCaption: { color: "#C4D8CD", fontSize: 9, fontWeight: "800", letterSpacing: 1.8, marginTop: 2 },
  deviceDivider: { height: 1, backgroundColor: "rgba(255,255,255,0.17)", marginVertical: 17 },
  locationRow: { flexDirection: "row", alignItems: "center" },
  locationMark: { width: 37, height: 37, borderRadius: 11, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center", marginRight: 11 },
  locationMarkText: { color: palette.paper, fontSize: 22 },
  locationTextBlock: { flex: 1, minWidth: 0 },
  locationLabel: { color: "#B9D2C6", fontSize: 10, fontWeight: "700" },
  locationValue: { color: palette.paper, fontSize: 13, fontWeight: "800", marginTop: 2 },
  locationUpdated: { color: "#ACC6BA", fontSize: 10, marginTop: 2 },
  trackingButton: { borderRadius: 9, backgroundColor: palette.paper, paddingHorizontal: 12, paddingVertical: 9, marginLeft: 9 },
  trackingButtonText: { color: palette.forest, fontSize: 11, fontWeight: "800" },
  permissionNote: { color: palette.muted, fontSize: 11, lineHeight: 17, marginTop: 10, marginHorizontal: 2 },
  trackingError: { color: palette.error, fontSize: 11, lineHeight: 17, marginTop: 4, marginHorizontal: 2 },
  selfieBanner: { backgroundColor: palette.peach, borderRadius: 14, flexDirection: "row", alignItems: "center", padding: 12, marginTop: 19 },
  selfieBannerIcon: { width: 35, height: 35, borderRadius: 11, backgroundColor: palette.accent, alignItems: "center", justifyContent: "center", marginRight: 10 },
  selfieBannerGlyph: { color: palette.paper, fontSize: 19 },
  selfieBannerText: { flex: 1 },
  selfieBannerTitle: { color: palette.ink, fontSize: 12, fontWeight: "800" },
  selfieBannerSub: { color: palette.muted, fontSize: 10, marginTop: 2 },
  selfieBannerButton: { backgroundColor: palette.ink, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, marginLeft: 6 },
  selfieBannerButtonText: { color: palette.paper, fontSize: 10, fontWeight: "800" },
  sectionHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginTop: 30, marginBottom: 12 },
  sectionTitle: { color: palette.ink, fontSize: 20, fontWeight: "800", letterSpacing: -0.6 },
  sectionMeta: { color: palette.muted, fontSize: 10, fontWeight: "600" },
  memberCard: { backgroundColor: palette.paper, borderColor: palette.line, borderWidth: 1, borderRadius: 15, padding: 14, marginBottom: 9 },
  memberHead: { flexDirection: "row", alignItems: "center" },
  memberAvatar: { width: 40, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center", marginRight: 10 },
  memberAvatarText: { fontSize: 13, fontWeight: "800" },
  memberHeadText: { flex: 1, minWidth: 0 },
  memberName: { color: palette.ink, fontSize: 13, fontWeight: "800" },
  memberUpdated: { color: palette.muted, fontSize: 10, marginTop: 3 },
  sharingPill: { backgroundColor: "#E7F4E9", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 6, flexDirection: "row", alignItems: "center" },
  pausedPill: { backgroundColor: "#F1F1EA" },
  tinyDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: "#519D67", marginRight: 5 },
  tinyDotPaused: { backgroundColor: "#9D9F94" },
  sharingPillText: { color: "#4D8A5D", fontSize: 9, fontWeight: "800" },
  pausedPillText: { color: palette.muted },
  memberDetails: { backgroundColor: "#F7F8F3", borderRadius: 10, padding: 10, flexDirection: "row", marginTop: 12 },
  memberDetailItem: { flex: 1 },
  memberDetailItemSmall: { minWidth: 56, paddingLeft: 12 },
  detailDivider: { width: 1, backgroundColor: palette.line },
  detailLabel: { color: "#9AA79D", fontSize: 8, fontWeight: "800", letterSpacing: 1.1 },
  detailValue: { color: palette.ink, fontSize: 11, fontWeight: "700", marginTop: 4 },
  mapLink: { color: palette.forest, fontSize: 10, fontWeight: "800", marginTop: 5 },
  emptyCard: { backgroundColor: palette.paper, borderRadius: 15, borderColor: palette.line, borderWidth: 1, padding: 24, alignItems: "center" },
  emptyIcon: { color: palette.accent, fontSize: 26 },
  emptyTitle: { color: palette.ink, fontSize: 13, fontWeight: "800", marginTop: 5 },
  emptyText: { color: palette.muted, fontSize: 11, textAlign: "center", marginTop: 4 },
  inviteCard: { backgroundColor: palette.sage, borderRadius: 14, padding: 12, flexDirection: "row", alignItems: "center", marginTop: 4 },
  inviteIcon: { backgroundColor: "#F6FFF7", width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", marginRight: 9 },
  inviteGlyph: { color: palette.forest, fontSize: 18 },
  inviteBody: { flex: 1 },
  inviteTitle: { color: palette.ink, fontSize: 11, fontWeight: "800" },
  inviteSubtitle: { color: palette.muted, fontSize: 9, marginTop: 2 },
  inviteActions: { alignItems: "flex-end", marginLeft: 4 },
  inviteCode: { color: palette.forest, fontSize: 14, fontWeight: "800", letterSpacing: 1 },
  inviteShare: { color: palette.forest, fontSize: 10, fontWeight: "800", marginTop: 5 },
  cueCard: { backgroundColor: palette.peach, borderRadius: 20, overflow: "hidden", padding: 20, marginTop: 27 },
  cueCircle: { position: "absolute", right: -47, top: -65, width: 180, height: 180, borderRadius: 90, backgroundColor: "rgba(255,121,92,0.10)" },
  cueEyebrow: { color: "#C76C50", fontSize: 9, fontWeight: "800", letterSpacing: 1.5 },
  cueTitle: { color: palette.ink, fontSize: 22, fontWeight: "800", letterSpacing: -0.7, marginTop: 7 },
  cueCopy: { color: "#6E746B", fontSize: 12, lineHeight: 18, marginTop: 6, maxWidth: 280 },
  cueButton: { backgroundColor: palette.accent, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11, flexDirection: "row", alignItems: "center", alignSelf: "flex-start", marginTop: 16 },
  cueButtonText: { color: palette.paper, fontSize: 11, fontWeight: "800" },
  cueArrow: { color: palette.paper, fontSize: 17, lineHeight: 17, marginLeft: 13 },
  cueFinePrint: { color: "#927D72", fontSize: 10, lineHeight: 15, marginTop: 14 },
  habitCard: { backgroundColor: "#E7F0E6", borderRadius: 18, padding: 17, marginTop: 14 },
  habitTop: { flexDirection: "row", alignItems: "center" },
  habitIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: palette.paper, alignItems: "center", justifyContent: "center", marginRight: 10 },
  habitIconText: { color: palette.forest, fontSize: 23, lineHeight: 26 },
  habitHeading: { flex: 1 },
  habitEyebrow: { color: "#628772", fontSize: 9, fontWeight: "800", letterSpacing: 1.3 },
  habitTitle: { color: palette.ink, fontSize: 17, fontWeight: "800", letterSpacing: -0.4, marginTop: 2 },
  habitDescription: { color: "#657A6A", fontSize: 11, lineHeight: 17, marginTop: 11 },
  habitCurrent: { color: palette.forest, fontSize: 11, fontWeight: "700", marginTop: 9 },
  habitEditor: { flexDirection: "row", alignItems: "center", marginTop: 10 },
  habitInput: { flex: 1, height: 40, borderRadius: 10, backgroundColor: palette.paper, color: palette.ink, fontSize: 12, paddingHorizontal: 12, marginRight: 7 },
  habitSave: { height: 40, borderRadius: 10, backgroundColor: palette.forest, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  habitSaveDisabled: { opacity: 0.42 },
  habitSaveText: { color: palette.paper, fontSize: 11, fontWeight: "800" },
  habitError: { color: palette.error, fontSize: 10, lineHeight: 15, marginTop: 8 },
  recentCard: { backgroundColor: palette.paper, borderRadius: 15, borderWidth: 1, borderColor: palette.line, overflow: "hidden" },
  recentRow: { padding: 12, flexDirection: "row", alignItems: "center" },
  recentRowBorder: { borderBottomWidth: 1, borderBottomColor: palette.line },
  recentIcon: { width: 30, height: 30, borderRadius: 9, backgroundColor: palette.background, alignItems: "center", justifyContent: "center", marginRight: 10 },
  recentGlyph: { color: palette.forest, fontSize: 18 },
  recentTextBlock: { flex: 1, minWidth: 0 },
  recentActor: { color: palette.ink, fontSize: 11, fontWeight: "800" },
  recentText: { color: palette.muted, fontSize: 10, lineHeight: 14, marginTop: 2 },
  recentTime: { color: palette.muted, fontSize: 9, marginLeft: 7 },
  recentEmpty: { padding: 20 },
  recentEmptyText: { color: palette.muted, fontSize: 11, textAlign: "center" },
  photoCard: { flexDirection: "row", alignItems: "center", backgroundColor: palette.paper, borderRadius: 14, borderWidth: 1, borderColor: palette.line, padding: 8, marginTop: 18 },
  photoThumb: { height: 46, width: 46, borderRadius: 9, marginRight: 11 },
  photoTitle: { color: palette.ink, fontSize: 12, fontWeight: "800" },
  photoSub: { color: palette.muted, fontSize: 10, marginTop: 3 },
  signOut: { alignItems: "center", paddingTop: 29, paddingBottom: 8 },
  signOutText: { color: palette.muted, fontSize: 11, fontWeight: "700" },
  chatFlex: { flex: 1 },
  chatHeading: { paddingHorizontal: 22, paddingTop: 20, paddingBottom: 17 },
  chatHeadingTitle: { color: palette.ink, fontSize: 23, fontWeight: "800", letterSpacing: -0.7 },
  chatHeadingSpark: { color: palette.accent },
  chatHeadingSub: { color: palette.muted, fontSize: 12, marginTop: 5 },
  feedContent: { paddingHorizontal: 22, paddingBottom: 24, flexGrow: 1 },
  eventRow: { flexDirection: "row", alignItems: "flex-start", backgroundColor: "#EDEFE7", borderRadius: 13, padding: 11, marginVertical: 5 },
  eventIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: palette.paper, alignItems: "center", justifyContent: "center", marginRight: 9 },
  eventGlyph: { color: palette.forest, fontSize: 18, lineHeight: 21 },
  eventBody: { flex: 1 },
  eventActor: { color: palette.ink, fontSize: 11, fontWeight: "800" },
  eventText: { color: "#66756B", fontSize: 11, lineHeight: 16, marginTop: 2 },
  eventCoordinates: { color: palette.forest, fontSize: 10, fontWeight: "700", marginTop: 4 },
  eventTime: { color: "#8E9A91", fontSize: 9, marginTop: 5 },
  messageRow: { flexDirection: "row", alignItems: "flex-end", marginVertical: 7, maxWidth: "89%" },
  messageRowSelf: { alignSelf: "flex-end", justifyContent: "flex-end" },
  chatAvatar: { height: 27, width: 27, borderRadius: 9, backgroundColor: palette.sage, justifyContent: "center", alignItems: "center", marginRight: 7 },
  chatAvatarText: { color: palette.forest, fontSize: 9, fontWeight: "800" },
  messageBubble: { backgroundColor: palette.paper, borderRadius: 14, borderBottomLeftRadius: 4, paddingHorizontal: 12, paddingVertical: 10, flexShrink: 1 },
  messageBubbleSelf: { backgroundColor: palette.forest, borderBottomLeftRadius: 14, borderBottomRightRadius: 4 },
  messageAuthor: { color: palette.forest, fontSize: 10, fontWeight: "800" },
  messageAuthorSelf: { color: "#C7E3D5" },
  messageText: { color: palette.ink, fontSize: 13, lineHeight: 18, marginTop: 4 },
  messageTextSelf: { color: palette.paper },
  messageTime: { color: "#9AA79D", fontSize: 9, marginTop: 5, alignSelf: "flex-end" },
  messageTimeSelf: { color: "#AECABC" },
  chatEmpty: { flex: 1, justifyContent: "center", alignItems: "center", paddingBottom: 30 },
  chatEmptyGlyph: { color: palette.accent, fontSize: 31 },
  chatEmptyTitle: { color: palette.ink, fontSize: 17, fontWeight: "800", marginTop: 8 },
  chatEmptySub: { color: palette.muted, fontSize: 12, textAlign: "center", lineHeight: 18, marginTop: 6, maxWidth: 230 },
  chatError: { color: palette.error, paddingHorizontal: 22, paddingBottom: 6, fontSize: 11 },
  composer: { backgroundColor: palette.paper, borderTopWidth: 1, borderTopColor: palette.line, paddingHorizontal: 17, paddingVertical: 10, flexDirection: "row", alignItems: "flex-end" },
  composerInput: { flex: 1, minHeight: 38, maxHeight: 100, backgroundColor: palette.background, borderRadius: 12, paddingHorizontal: 13, paddingTop: 10, paddingBottom: 9, color: palette.ink, fontSize: 13, marginRight: 8 },
  sendButton: { width: 38, height: 38, backgroundColor: palette.accent, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  sendButtonDisabled: { opacity: 0.4 },
  sendGlyph: { color: palette.paper, fontSize: 22, lineHeight: 25, fontWeight: "700" },
});
