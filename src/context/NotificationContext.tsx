import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  collection,
  onSnapshot,
  query,
  where,
  updateDoc,
  doc,
  addDoc,
  serverTimestamp,
} from '../services/records';
import { db } from '../firebase/config';
import { InAppNotification } from '../types';
import { useAuth } from './AuthContext';

interface NotificationContextType {
  notifications: InAppNotification[];
  unreadCount: number;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  sendNotification: (
    userId: string,
    title: string,
    message: string,
    type: InAppNotification['type'],
    targetPath?: string
  ) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isApproved } = useAuth();
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);

  useEffect(() => {
    if (!user || !isApproved) {
      setNotifications([]);
      return;
    }

    const q = query(
      collection(db, 'notifications'),
      where('userId', '==', user.uid)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const notifs: InAppNotification[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          notifs.push({
            id: d.id,
            userId: data.userId,
            title: data.title,
            message: data.message,
            type: data.type || 'aviso',
            targetPath: data.targetPath || '',
            isRead: !!data.isRead,
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
          });
        });
        // Sort descending by date
        notifs.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setNotifications(notifs);
      },
      (error) => {
        console.error('Erro ao escutar notificações:', error);
      }
    );

    return () => unsubscribe();
  }, [user, isApproved]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markAsRead = async (id: string) => {
    try {
      await updateDoc(doc(db, 'notifications', id), {
        isRead: true,
      });
    } catch (err) {
      console.error('Erro ao marcar notificação como lida:', err);
    }
  };

  const markAllAsRead = async () => {
    const unread = notifications.filter((n) => !n.isRead);
    for (const notif of unread) {
      try {
        await updateDoc(doc(db, 'notifications', notif.id), {
          isRead: true,
        });
      } catch (err) {
        console.error('Erro ao marcar tudo como lido:', err);
      }
    }
  };

  const sendNotification = async (
    userId: string,
    title: string,
    message: string,
    type: InAppNotification['type'],
    targetPath?: string
  ) => {
    try {
      await addDoc(collection(db, 'notifications'), {
        userId,
        title,
        message,
        type,
        targetPath: targetPath || '',
        isRead: false,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      console.error('Erro ao enviar notificação interna:', err);
    }
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        markAsRead,
        markAllAsRead,
        sendNotification,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
};
