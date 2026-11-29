import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

/**
 * Serviço de Notificações para Web, PWA e Android (Capacitor)
 */

export async function ensureNotificationChannels() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.createChannel({
      id: 'padrao',
      name: 'Notificações Padrão',
      description: 'Canal padrão de notificações de lançamentos e sistema',
      importance: 5,
      visibility: 1,
      vibration: true
    });
    await LocalNotifications.createChannel({
      id: 'manutencao',
      name: 'Manutenção e Preventivas',
      description: 'Alertas urgentes de revisão, quilometragem e correções preventivas do veículo',
      importance: 5,
      visibility: 1,
      vibration: true
    });
  } catch (err) {
    console.warn('Erro ao criar canais de notificação:', err);
  }
}

export async function getNotificationPermissionStatus(): Promise<'granted' | 'denied' | 'prompt'> {
  try {
    if (Capacitor.isNativePlatform()) {
      const status = await LocalNotifications.checkPermissions();
      if (status.display === 'granted') return 'granted';
      if (status.display === 'denied') return 'denied';
      return 'prompt';
    }
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') return 'granted';
      if (Notification.permission === 'denied') return 'denied';
      return 'prompt';
    }
  } catch (err) {
    console.warn('Erro ao verificar status de notificação:', err);
  }
  return 'prompt';
}

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    // 1. Android Nativo via Capacitor
    if (Capacitor.isNativePlatform()) {
      try {
        const current = await LocalNotifications.checkPermissions();
        if (current.display === 'granted') {
          await ensureNotificationChannels();
          return true;
        }
        const status = await LocalNotifications.requestPermissions();
        if (status.display === 'granted') {
          await ensureNotificationChannels();
          return true;
        }
      } catch (capErr) {
        console.warn('Erro ao solicitar LocalNotifications no Capacitor:', capErr);
      }
    }

    // 2. Web e PWA
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        return true;
      }
      if (Notification.permission !== 'denied') {
        const permission = await Notification.requestPermission();
        return permission === 'granted';
      }
    }
  } catch (error) {
    console.warn('Erro ao solicitar permissão de notificação:', error);
  }
  return false;
}

export async function sendAppNotification(
  title: string, 
  options?: { 
    body?: string; 
    icon?: string; 
    tag?: string; 
    id?: number;
    channelId?: string;
    largeBody?: string;
    summaryText?: string;
    inboxList?: string[];
  }
) {
  try {
    // 1. Android Nativo via Capacitor LocalNotifications
    if (Capacitor.isNativePlatform()) {
      try {
        const perm = await LocalNotifications.checkPermissions();
        if (perm.display !== 'granted') {
          const req = await LocalNotifications.requestPermissions();
          if (req.display !== 'granted') return;
        }
        await ensureNotificationChannels();

        const bodyText = options?.body || '';
        const largeText = options?.largeBody || options?.body || '';
        await LocalNotifications.schedule({
          notifications: [
            {
              title,
              body: bodyText,
              largeBody: largeText,
              summaryText: options?.summaryText || 'GKD Controle Diário',
              inboxList: options?.inboxList,
              id: options?.id || Math.floor(Math.random() * 1000000) + 1,
              smallIcon: 'ic_stat_icon',
              largeIcon: 'ic_launcher',
              iconColor: options?.channelId === 'manutencao' ? '#f59e0b' : '#10b981',
              sound: 'default',
              channelId: options?.channelId || 'padrao'
            }
          ]
        });
        return;
      } catch (capErr) {
        console.warn('LocalNotifications.schedule falhou, tentando fallback Web:', capErr);
      }
    }

    // 2. Notificação Web / PWA no navegador
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      const iconUrl = options?.icon || '/Icon2.png';
      const webBody = options?.largeBody || options?.body || '';
      new Notification(title, {
        body: webBody,
        icon: iconUrl,
        badge: '/ic_stat_icon.png',
        tag: options?.tag || 'gkd-controle-diario',
      });
      return;
    }
  } catch (error) {
    console.warn('Não foi possível disparar notificação:', error);
  }
}
