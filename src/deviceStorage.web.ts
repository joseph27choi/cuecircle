export async function readDeviceValue(key: string): Promise<string | null> {
  return window.localStorage.getItem(key);
}

export async function writeDeviceValue(key: string, value: string): Promise<void> {
  window.localStorage.setItem(key, value);
}

export async function removeDeviceValue(key: string): Promise<void> {
  window.localStorage.removeItem(key);
}
