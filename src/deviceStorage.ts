import * as SecureStore from 'expo-secure-store';

export const readDeviceValue = SecureStore.getItemAsync;
export const removeDeviceValue = SecureStore.deleteItemAsync;

export function writeDeviceValue(key: string, value: string): Promise<void> {
  return SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
}
