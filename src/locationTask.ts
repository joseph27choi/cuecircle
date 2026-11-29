import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';
import { getSession, getSharingEnabledLocally, postLocationChanged, updateStatus } from './api';
import { readDeviceValue, removeDeviceValue, writeDeviceValue } from './deviceStorage';
import { getLocationHabit } from './habits';
import { advanceLocation, type LocationFix, type LocationState } from './logic/location';

export const LOCATION_TASK_NAME = 'cuecircle-background-location';
const LOCATION_STATE_KEY = 'cuecircle.location-state.v1';
let updateQueue: Promise<void> = Promise.resolve();

async function readLocationState(): Promise<LocationState> {
  const value = await readDeviceValue(LOCATION_STATE_KEY);
  if (!value) return {};
  try {
    return JSON.parse(value) as LocationState;
  } catch {
    return {};
  }
}

async function writeLocationState(state: LocationState): Promise<void> {
  await writeDeviceValue(LOCATION_STATE_KEY, JSON.stringify(state));
}

export async function resetLocationState(): Promise<void> {
  await removeDeviceValue(LOCATION_STATE_KEY);
}

export function batteryPercent(level: number): number | null {
  return level >= 0 && level <= 1 ? Math.round(level * 100) : null;
}

async function processFix(fix: LocationFix): Promise<void> {
  if (Platform.OS === 'web' && AppState.currentState !== 'active') return;
  if (!(await getSharingEnabledLocally())) return;
  const session = await getSession();
  if (!session) return;
  if (fix.accuracy > 150) return;
  const level = await Battery.getBatteryLevelAsync().catch(() => -1);
  const fields = {
    latitude: fix.latitude,
    longitude: fix.longitude,
    accuracy: fix.accuracy,
    batteryPercent: batteryPercent(level),
  };
  await updateStatus(session, fields);
  const result = advanceLocation(await readLocationState(), fix);
  if (result.notify) {
    await postLocationChanged(session, fields);
    try {
      const permission = Platform.OS === 'web' ? null : await Notifications.getPermissionsAsync();
      if (permission?.granted) {
        const action = await getLocationHabit();
        await Notifications.scheduleNotificationAsync({
          content: { title: 'New place, new cue', body: action },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
            seconds: 1,
            channelId: 'habit-cues',
          },
        });
      }
    } catch {
      // The family event remains saved if notifications are unavailable.
    }
  }
  await writeLocationState(result.state);
}

export function handleLocation(location: Location.LocationObject): Promise<void> {
  const fix: LocationFix = {
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
    accuracy: location.coords.accuracy ?? 150,
    timestamp: location.timestamp || Date.now(),
  };
  updateQueue = updateQueue.catch(() => {}).then(() => processFix(fix));
  return updateQueue;
}

if (Platform.OS !== 'web') {
  TaskManager.defineTask(LOCATION_TASK_NAME, async ({ data, error }) => {
    if (error || !data) return;
    const locations = (data as { locations?: Location.LocationObject[] }).locations || [];
    for (const location of locations) {
      try {
        await handleLocation(location);
      } catch (taskError) {
        console.warn('Location update failed', taskError);
      }
    }
  });
}
