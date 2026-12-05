/**
 * Push (lembrete de estudo e de sequência). O token da Expo vai para o backend
 * em POST /push/token, amarrado ao X-Device-Id deste aparelho.
 */
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { apiClient } from '../services/api/client';
import { logger } from './logger';

// Com o app aberto, mostra o aviso no topo em vez de engolir.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export async function pushPermissionGranted(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).status === 'granted';
}

/**
 * Registra o aparelho para receber push. `ask` = pode abrir o pedido de
 * permissão do sistema; sem ele só registra se a permissão já existe.
 * Nunca lança: push é opcional.
 */
export async function registerPush(ask = false): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      // Android 13+ só mostra o pedido de permissão depois que existe um canal.
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Lembretes de estudo',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    let granted = await pushPermissionGranted();
    if (!granted && ask) granted = (await Notifications.requestPermissionsAsync()).status === 'granted';
    if (!granted) return false;

    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await apiClient.post('/push/token', { token, platform: Platform.OS });
    return true;
  } catch (error) {
    logger.warn('[push] registro falhou', error);
    return false;
  }
}

/** Antes do logout, enquanto ainda há sessão: este aparelho para de receber. */
export async function unregisterPush(): Promise<void> {
  try {
    await apiClient.delete('/push/token');
  } catch {
    // sem rede: o backend apaga o token quando a Expo avisar que ele morreu
  }
}
