import { readDeviceValue, writeDeviceValue } from './deviceStorage';

const LOCATION_HABIT_KEY = 'cuecircle.location-habit.v1';
export const DEFAULT_LOCATION_HABIT = 'Take one mindful breath';

export async function getLocationHabit(): Promise<string> {
  return (await readDeviceValue(LOCATION_HABIT_KEY)) || DEFAULT_LOCATION_HABIT;
}

export async function saveLocationHabit(input: string): Promise<string> {
  const habit = input.trim();
  if (habit.length < 3 || habit.length > 100) {
    throw new Error('Choose an action between 3 and 100 characters.');
  }
  await writeDeviceValue(LOCATION_HABIT_KEY, habit);
  return habit;
}
