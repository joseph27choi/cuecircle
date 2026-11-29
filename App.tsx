import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, StyleSheet, View } from 'react-native';
import * as Battery from 'expo-battery';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { Accelerometer } from 'expo-sensors';
import * as TaskManager from 'expo-task-manager';
import { StatusBar } from 'expo-status-bar';
import {
  clearSession,
  createFamily,
  getFeed,
  getMe,
  getMembers,
  getSession,
  getSharingEnabledLocally,
  joinFamily,
  postPickup,
  revokeSession,
  saveSession,
  sendMessage,
  setSharingEnabledLocally,
  updateStatus,
  type ApiFeedItem,
  type ApiMember,
  type Session,
} from './src/api';
import { batteryPercent, handleLocation, LOCATION_TASK_NAME, resetLocationState } from './src/locationTask';
import { watchForegroundLocation } from './src/foregroundLocation';
import { DEFAULT_LOCATION_HABIT, getLocationHabit, saveLocationHabit } from './src/habits';
import { observePickup, type PickupState } from './src/logic/pickup';
import { Dashboard, Onboarding, SelfiePrompt } from './src/ui';
import type { CurrentDevice, FeedItem, LocationPermission, TrackingStatus } from './src/ui/types';

const isWeb = Platform.OS === 'web';
if (!isWeb) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

const DEFAULT_SERVER_URL = process.env.EXPO_PUBLIC_API_URL || 'https://cuecircle-family-server.amylch2020.chatgpt.site';
const EMPTY_DEVICE: CurrentDevice = {
  batteryPercent: null,
  latitude: null,
  longitude: null,
  updatedAt: null,
};

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

function mapFeed(item: ApiFeedItem, selfId: string): FeedItem {
  return { ...item, id: String(item.id), isSelf: item.actorId === selfId };
}

function mergeFeed(existing: FeedItem[], incoming: FeedItem[]): FeedItem[] {
  const byId = new Map(existing.map((item) => [item.id, item]));
  for (const item of incoming) byId.set(item.id, item);
  return [...byId.values()].sort((a, b) => Number(a.id) - Number(b.id)).slice(-200);
}

async function notificationPermission(): Promise<void> {
  if (isWeb) return;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('habit-cues', {
        name: 'Habit cues',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    const current = await Notifications.getPermissionsAsync();
    if (!current.granted) await Notifications.requestPermissionsAsync();
  } catch {
    // The in-app selfie cue works even when notification permission is unavailable.
  }
}

async function showSelfieNotification(): Promise<void> {
  if (isWeb) return;
  try {
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'A cue for your habit',
        body: 'Take a selfie now.',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 1,
        channelId: 'habit-cues',
      },
    });
  } catch {
    // The visible prompt remains available if the OS suppresses a notification.
  }
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [members, setMembers] = useState<ApiMember[]>([]);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [device, setDevice] = useState<CurrentDevice>(EMPTY_DEVICE);
  const [tracking, setTracking] = useState<TrackingStatus>({ enabled: false, permission: 'unknown', appActive: true });
  const [onboardingBusy, setOnboardingBusy] = useState(false);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);
  const [sendingChat, setSendingChat] = useState(false);
  const [selfieReason, setSelfieReason] = useState<'pickup' | 'app_open' | 'manual' | null>(null);
  const [selfieBusy, setSelfieBusy] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [locationHabit, setLocationHabit] = useState(DEFAULT_LOCATION_HABIT);
  const sessionRef = useRef<Session | null>(null);
  const sharingRef = useRef(false);
  const cursorRef = useRef<number | undefined>(undefined);
  const pollingRef = useRef(false);
  const motionRef = useRef<PickupState>({});
  const backgroundAtRef = useRef<number | null>(null);
  const cameraOpenRef = useRef(false);
  const pendingPauseRef = useRef(false);
  const restoreVersionRef = useRef(0);

  const refreshBattery = useCallback(async () => {
    if (isWeb && AppState.currentState !== 'active') return;
    const level = await Battery.getBatteryLevelAsync().catch(() => -1);
    const percent = batteryPercent(level);
    setDevice((current) => ({ ...current, batteryPercent: percent }));
    const currentSession = sessionRef.current;
    if (currentSession && sharingRef.current) {
      await updateStatus(currentSession, { batteryPercent: percent }).catch(() => {});
    }
  }, []);

  const fetchFeed = useCallback(async (currentSession: Session) => {
    const result = await getFeed(currentSession, cursorRef.current);
    if (sessionRef.current?.token !== currentSession.token) return;
    cursorRef.current = Math.max(cursorRef.current || 0, result.nextCursor);
    setFeed((current) => mergeFeed(current, result.items.map((item) => mapFeed(item, currentSession.member.id))));
  }, []);

  const refresh = useCallback(async () => {
    const currentSession = sessionRef.current;
    if (!currentSession) return;
    try {
      const [memberResult] = await Promise.all([getMembers(currentSession), fetchFeed(currentSession)]);
      if (sessionRef.current?.token !== currentSession.token) return;
      setMembers(memberResult.members);
      setTracking((current) => ({ ...current, error: null }));
    } catch (error) {
      if (sessionRef.current?.token === currentSession.token) {
        setTracking((current) => ({ ...current, error: messageOf(error) }));
      }
    }
  }, [fetchFeed]);

  const postCue = useCallback(async (source: 'motion' | 'app_open' | 'manual') => {
    const currentSession = sessionRef.current;
    if (!currentSession || (source !== 'manual' && (!sharingRef.current || cameraOpenRef.current))) return;
    const cueVersion = restoreVersionRef.current;
    const isCurrent = () => sessionRef.current?.token === currentSession.token &&
      restoreVersionRef.current === cueVersion && (source === 'manual' || sharingRef.current);
    try {
      const result = await postPickup(currentSession, source);
      if (!isCurrent()) return;
      setFeed((current) => mergeFeed(current, [mapFeed(result.item, currentSession.member.id)]));
      cursorRef.current = Math.max(cursorRef.current || 0, result.item.id);
      setTracking((current) => ({ ...current, error: null }));
    } catch (error) {
      if (!isCurrent()) return;
      setTracking((current) => ({ ...current, error: `Pickup cue was not shared: ${messageOf(error)}` }));
    }
    setPhotoUri(null);
    setCameraError(null);
    setSelfieReason(source === 'app_open' ? 'app_open' : source === 'manual' ? 'manual' : 'pickup');
    await showSelfieNotification();
  }, []);

  useEffect(() => {
    let alive = true;
    const restoreVersion = restoreVersionRef.current;
    const isCurrent = () => alive && restoreVersionRef.current === restoreVersion;

    // Device readings and preferences do not need to delay the first screen.
    void refreshBattery();
    void getLocationHabit().then((habit) => {
      if (alive) setLocationHabit(habit);
    }).catch(() => {});

    (async () => {
      try {
        const [stored, localSharing] = await Promise.all([getSession(), getSharingEnabledLocally()]);
        if (!isCurrent() || !stored) return;
        sessionRef.current = stored;
        setSession(stored);
        // Show the saved family immediately, even if its server is unreachable.
        setBooting(false);

        const [foreground, background] = await Promise.all([
          isWeb ? Location.getForegroundPermissionsAsync().catch(() => null) : Location.getForegroundPermissionsAsync(),
          isWeb ? null : Location.getBackgroundPermissionsAsync(),
        ]);
        if (!isCurrent()) return;
        const permission: LocationPermission = background?.granted ? 'background' : foreground?.granted ? 'foreground' : 'not_requested';
        setTracking((current) => ({ ...current, permission }));
        let enabled = localSharing && (!isWeb || permission === 'foreground');
        try {
          const me = await getMe(stored);
          if (!isCurrent()) return;
          const nextSession = { ...stored, member: me.member, group: me.group };
          sessionRef.current = nextSession;
          setSession(nextSession);
          await saveSession(nextSession);
          if (!isCurrent()) return;
          enabled = me.member.status.sharingEnabled && enabled;
          if (me.member.status.sharingEnabled && !enabled) {
            pendingPauseRef.current = true;
          }
          if (!enabled && localSharing) await setSharingEnabledLocally(false);
        } catch (error) {
          if (!isCurrent()) return;
          setTracking((current) => ({ ...current, error: messageOf(error) }));
        }
        if (!isCurrent()) return;
        sharingRef.current = enabled;
        setTracking((current) => ({ ...current, enabled, permission }));
        if (enabled && background?.granted && await TaskManager.isAvailableAsync()) {
          if (!isCurrent()) return;
          const started = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
          if (!isCurrent()) return;
          if (!started) {
            await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
              accuracy: Location.Accuracy.Balanced,
              distanceInterval: 100,
              timeInterval: 60_000,
              foregroundService: { notificationTitle: 'CueCircle location sharing', notificationBody: 'Movement cues are active.' },
              pausesUpdatesAutomatically: true,
            });
            if (!isCurrent() && !sharingRef.current) {
              await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME).catch(() => {});
            }
          }
        }
        if (!isCurrent()) return;
        await refresh();
        if (!isWeb && isCurrent() && enabled && sharingRef.current && AppState.currentState === 'active') {
          motionRef.current = { lastCueAt: Date.now() };
          await postCue('app_open');
        }
      } catch (error) {
        if (isCurrent()) setTracking((current) => ({ ...current, error: messageOf(error) }));
      } finally {
        if (alive) setBooting(false);
      }
    })();
    return () => { alive = false; };
  }, [postCue, refresh, refreshBattery]);

  useEffect(() => {
    if (!session) return;
    let tick = 0;
    const timer = setInterval(async () => {
      if (AppState.currentState !== 'active' || pollingRef.current) return;
      pollingRef.current = true;
      try {
        if (pendingPauseRef.current && !sharingRef.current) {
          await updateStatus(session, { sharingEnabled: false });
          pendingPauseRef.current = false;
          setTracking((current) => ({ ...current, error: null }));
        }
        await fetchFeed(session);
        tick += 1;
        if (tick % 3 === 0) {
          const result = await getMembers(session);
          setMembers(result.members);
        }
      } catch {
        // Keep the last feed visible and retry on the next poll.
      } finally {
        pollingRef.current = false;
      }
    }, 5_000);
    return () => clearInterval(timer);
  }, [session, fetchFeed]);

  useEffect(() => {
    const timer = setInterval(() => { refreshBattery(); }, 60_000);
    return () => clearInterval(timer);
  }, [refreshBattery]);

  const watchLocation = tracking.enabled && (!isWeb || tracking.appActive);
  useEffect(() => {
    if (!watchLocation) return;
    let cancelled = false;
    let subscription: Location.LocationSubscription | undefined;
    (async () => {
      try {
        subscription = await watchForegroundLocation({
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 60_000,
          distanceInterval: 50,
        }, (position) => {
          if (cancelled || (isWeb && AppState.currentState !== 'active')) return;
          setDevice((current) => ({
            ...current,
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            updatedAt: position.timestamp,
          }));
          handleLocation(position).catch((error) => {
            setTracking((current) => ({ ...current, error: messageOf(error) }));
          });
        }, (message) => {
          if (!cancelled) setTracking((current) => ({ ...current, error: message }));
        });
        if (cancelled) subscription.remove();
      } catch (error) {
        if (!cancelled) setTracking((current) => ({ ...current, error: messageOf(error) }));
      }
    })();
    return () => { cancelled = true; subscription?.remove(); };
  }, [watchLocation]);

  useEffect(() => {
    if (isWeb || !tracking.enabled || !tracking.appActive) return;
    let cancelled = false;
    let subscription: { remove: () => void } | undefined;
    (async () => {
      if (!(await Accelerometer.isAvailableAsync()) || cancelled) return;
      Accelerometer.setUpdateInterval(250);
      subscription = Accelerometer.addListener((sample) => {
        const result = observePickup(motionRef.current, sample, Date.now());
        motionRef.current = result.state;
        if (result.cue) postCue('motion');
      });
      if (cancelled) subscription.remove();
    })();
    return () => { cancelled = true; subscription?.remove(); };
  }, [tracking.enabled, tracking.appActive, postCue]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background') {
        backgroundAtRef.current = Date.now();
        setTracking((current) => ({ ...current, appActive: false }));
      } else if (nextState === 'active') {
        setTracking((current) => ({ ...current, appActive: true }));
        refreshBattery();
        refresh();
        const backgroundAt = backgroundAtRef.current;
        backgroundAtRef.current = null;
        if (!isWeb && backgroundAt && Date.now() - backgroundAt >= 30_000 && sharingRef.current && !cameraOpenRef.current) {
          motionRef.current = { lastCueAt: Date.now() };
          postCue('app_open');
        }
      }
    });
    return () => subscription.remove();
  }, [postCue, refresh, refreshBattery]);

  const startFamily = async (input: { name: string; groupName?: string; inviteCode?: string; serverUrl: string }) => {
    restoreVersionRef.current += 1;
    setOnboardingBusy(true);
    setOnboardingError(null);
    try {
      const next = input.groupName
        ? await createFamily(input.serverUrl, input.groupName, input.name)
        : await joinFamily(input.serverUrl, input.inviteCode || '', input.name);
      await saveSession(next);
      sessionRef.current = next;
      cursorRef.current = undefined;
      setSession(next);
      setFeed([]);
      setMembers([]);
      await refresh();
    } catch (error) {
      setOnboardingError(messageOf(error));
    } finally {
      setOnboardingBusy(false);
    }
  };

  const enableTracking = async () => {
    const currentSession = sessionRef.current;
    if (!currentSession) return;
    restoreVersionRef.current += 1;
    setTracking((current) => ({ ...current, busy: true, error: null }));
    try {
      const foreground = await Location.requestForegroundPermissionsAsync();
      if (!foreground.granted) {
        setTracking((current) => ({ ...current, permission: 'denied' }));
        throw new Error('Location permission is needed to share movement cues.');
      }
      const background = isWeb ? null : await Location.requestBackgroundPermissionsAsync().catch(() => null);
      const available = !isWeb && await TaskManager.isAvailableAsync().catch(() => false);
      let permission: LocationPermission = background?.granted && available ? 'background' : 'foreground';
      const level = await Battery.getBatteryLevelAsync().catch(() => -1);
      await updateStatus(currentSession, { sharingEnabled: true, batteryPercent: batteryPercent(level) });
      try {
        await setSharingEnabledLocally(true);
      } catch (error) {
        await updateStatus(currentSession, { sharingEnabled: false }).catch(() => {});
        throw error;
      }
      sharingRef.current = true;
      await resetLocationState().catch(() => {});
      if (permission === 'background') {
        try {
          const started = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
          if (!started) {
            await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
              accuracy: Location.Accuracy.Balanced,
              distanceInterval: 100,
              timeInterval: 60_000,
              foregroundService: { notificationTitle: 'CueCircle location sharing', notificationBody: 'Movement cues are active.' },
              pausesUpdatesAutomatically: true,
            });
          }
        } catch {
          permission = 'foreground';
        }
      }
      setTracking((current) => ({ ...current, enabled: true, permission, error: null }));
      await notificationPermission();
      const position = isWeb ? null : await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
      if (position) {
        setDevice((current) => ({ ...current, latitude: position.coords.latitude, longitude: position.coords.longitude, updatedAt: position.timestamp }));
        await handleLocation(position).catch(() => {});
      }
      await refresh();
    } catch (error) {
      setTracking((current) => ({ ...current, error: messageOf(error) }));
    } finally {
      setTracking((current) => ({ ...current, busy: false }));
    }
  };

  const pauseTracking = async () => {
    const currentSession = sessionRef.current;
    if (!currentSession) return;
    restoreVersionRef.current += 1;
    setTracking((current) => ({ ...current, busy: true, enabled: false, error: null }));
    sharingRef.current = false;
    let localStopError: unknown = null;
    try {
      await setSharingEnabledLocally(false);
    } catch (error) {
      localStopError = error;
    }
    try {
      try {
        const started = !isWeb && await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
        if (started) await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
      } catch {
        // Local sharing flag prevents the task from sending new updates.
      }
      await updateStatus(currentSession, { sharingEnabled: false });
      await resetLocationState().catch(() => {});
      pendingPauseRef.current = false;
      await refresh();
      if (localStopError) {
        setTracking((current) => ({ ...current, error: `The server hid your status, but this phone could not finish stopping the location task: ${messageOf(localStopError)}` }));
      }
    } catch (error) {
      pendingPauseRef.current = true;
      setTracking((current) => ({ ...current, error: `Stopped on this phone; the server will clear your last shared status when it reconnects. ${messageOf(error)}` }));
    } finally {
      setTracking((current) => ({ ...current, busy: false }));
    }
  };

  const signOut = async () => {
    const currentSession = sessionRef.current;
    if (!currentSession) return;
    restoreVersionRef.current += 1;
    setTracking((current) => ({ ...current, busy: true, enabled: false, error: null }));
    try {
      sharingRef.current = false;
      await setSharingEnabledLocally(false).catch(() => {});
      try {
        const started = !isWeb && await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
        if (started) await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
      } catch {
        // Local sharing flag prevents the task from sending new updates.
      }
      await updateStatus(currentSession, { sharingEnabled: false });
      await revokeSession(currentSession);
      await clearSession();
      await resetLocationState();
      sessionRef.current = null;
      cursorRef.current = undefined;
      setSession(null);
      setMembers([]);
      setFeed([]);
      setTracking({ enabled: false, permission: 'unknown', appActive: true });
    } catch (error) {
      pendingPauseRef.current = true;
      setTracking((current) => ({ ...current, enabled: false, error: `Could not finish sign out: ${messageOf(error)}` }));
    } finally {
      setTracking((current) => ({ ...current, busy: false }));
    }
  };

  const sendChat = async (message: string) => {
    const currentSession = sessionRef.current;
    if (!currentSession || !message.trim()) return;
    setSendingChat(true);
    try {
      const result = await sendMessage(currentSession, message.trim());
      setFeed((current) => mergeFeed(current, [mapFeed(result.item, currentSession.member.id)]));
      cursorRef.current = Math.max(cursorRef.current || 0, result.item.id);
      setTracking((current) => ({ ...current, error: null }));
    } catch (error) {
      setTracking((current) => ({ ...current, error: `Message was not sent: ${messageOf(error)}` }));
      throw error;
    } finally {
      setSendingChat(false);
    }
  };

  const takeSelfie = async () => {
    setSelfieBusy(true);
    setCameraError(null);
    cameraOpenRef.current = true;
    try {
      if (!isWeb) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) throw new Error('Camera permission is needed to take a selfie.');
      }
      const result = await ImagePicker.launchCameraAsync({
        cameraType: ImagePicker.CameraType.front,
        mediaTypes: ['images'],
        quality: 0.8,
      });
      if (!result.canceled && result.assets[0]?.uri) {
        setPhotoUri(result.assets[0].uri);
      }
    } catch (error) {
      setCameraError(messageOf(error));
    } finally {
      cameraOpenRef.current = false;
      backgroundAtRef.current = null;
      setSelfieBusy(false);
    }
  };

  const saveHabit = async (text: string) => {
    const saved = await saveLocationHabit(text);
    setLocationHabit(saved);
  };

  if (booting) {
    return <View style={styles.loading}><ActivityIndicator size="large" color="#255948" /><StatusBar style="dark" /></View>;
  }

  if (!session) {
    return <><Onboarding defaultServerUrl={DEFAULT_SERVER_URL} busy={onboardingBusy} error={onboardingError} onCreateFamily={startFamily} onJoinFamily={startFamily} /><StatusBar style="dark" /></>;
  }

  return <>
    <Dashboard
      session={{ name: session.member.name, groupName: session.group.name, inviteCode: session.group.inviteCode, serverUrl: session.serverUrl }}
      members={members.map((member) => ({ ...member, isSelf: member.id === session.member.id }))}
      feed={feed}
      device={{ ...device, photoUri }}
      tracking={tracking}
      locationHabit={locationHabit}
      onSaveLocationHabit={saveHabit}
      selfiePromptPending={selfieReason !== null}
      sendingChat={sendingChat}
      onSendChat={sendChat}
      onManualPickupCue={() => postCue('manual')}
      onEnableTracking={enableTracking}
      onPauseTracking={pauseTracking}
      onTakeSelfie={takeSelfie}
      onSignOut={signOut}
      onRefresh={refresh}
    />
    <SelfiePrompt
      visible={selfieReason !== null}
      reason={selfieReason || 'pickup'}
      photoUri={photoUri}
      busy={selfieBusy}
      error={cameraError}
      onTakeSelfie={takeSelfie}
      onDismiss={() => setSelfieReason(null)}
    />
    <StatusBar style="dark" />
  </>;
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F5F6F1' },
});
