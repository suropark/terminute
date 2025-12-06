import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { AppState, ServerConfig, TerminalSession, PemKey, PemKeyUsage } from '../types';

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      servers: [],
      sessions: [],
      activeSessionId: null,
      pemKeys: [],

      addServer: (server: ServerConfig) =>
        set((state) => ({
          servers: [...state.servers, server],
        })),

      removeServer: (id: string) =>
        set((state) => ({
          servers: state.servers.filter((s) => s.id !== id),
          sessions: state.sessions.filter((s) => s.serverId !== id),
        })),

      updateServer: (id: string, updates: Partial<ServerConfig>) =>
        set((state) => ({
          servers: state.servers.map((s) =>
            s.id === id ? { ...s, ...updates } : s
          ),
        })),

      createSession: (serverId: string) =>
        set((state) => {
          const server = state.servers.find((s) => s.id === serverId);
          if (!server) return state;

          const session: TerminalSession = {
            id: `session-${Date.now()}`,
            serverId,
            serverName: server.name,
            isConnected: false,
            createdAt: Date.now(),
          };

          return {
            sessions: [...state.sessions, session],
            activeSessionId: session.id,
          };
        }),

      closeSession: (id: string) =>
        set((state) => ({
          sessions: state.sessions.filter((s) => s.id !== id),
          activeSessionId:
            state.activeSessionId === id
              ? state.sessions[0]?.id || null
              : state.activeSessionId,
        })),

      setActiveSession: (id: string) =>
        set({ activeSessionId: id }),

      addPemKey: (pemKey: Omit<PemKey, 'id' | 'createdAt'>) =>
        set((state) => {
          const newPemKey: PemKey = {
            ...pemKey,
            id: `pemkey-${Date.now()}`,
            createdAt: Date.now(),
          };
          return {
            pemKeys: [...state.pemKeys, newPemKey],
          };
        }),

      removePemKey: (id: string) =>
        set((state) => ({
          pemKeys: state.pemKeys.filter((k) => k.id !== id),
        })),

      updatePemKey: (id: string, updates: Partial<Omit<PemKey, 'id' | 'createdAt'>>) =>
        set((state) => ({
          pemKeys: state.pemKeys.map((k) =>
            k.id === id ? { ...k, ...updates } : k
          ),
        })),

      getPemKeyUsage: (): PemKeyUsage[] => {
        const state = get();
        const usageMap = new Map<string, PemKeyUsage>();

        // Initialize usage map with all PEM keys
        state.pemKeys.forEach((pemKey) => {
          usageMap.set(pemKey.id, {
            pemKeyId: pemKey.id,
            pemKeyName: pemKey.name,
            pemKeyPath: pemKey.path,
            usageCount: 0,
            usedInServers: [],
          });
        });

        // Count usage in servers
        state.servers.forEach((server) => {
          // Check keyPath
          if (server.keyPath) {
            const matchingKey = state.pemKeys.find((k) => k.path === server.keyPath);
            if (matchingKey) {
              const usage = usageMap.get(matchingKey.id);
              if (usage) {
                usage.usageCount++;
                const existingServer = usage.usedInServers.find((s) => s.serverId === server.id);
                if (existingServer) {
                  existingServer.usageType = existingServer.usageType === 'bastionKeyPath' ? 'both' : 'keyPath';
                } else {
                  usage.usedInServers.push({
                    serverId: server.id,
                    serverName: server.name,
                    usageType: 'keyPath',
                  });
                }
              }
            }
          }

          // Check bastionKeyPath
          if (server.bastionKeyPath) {
            const matchingKey = state.pemKeys.find((k) => k.path === server.bastionKeyPath);
            if (matchingKey) {
              const usage = usageMap.get(matchingKey.id);
              if (usage) {
                usage.usageCount++;
                const existingServer = usage.usedInServers.find((s) => s.serverId === server.id);
                if (existingServer) {
                  existingServer.usageType = 'both';
                } else {
                  usage.usedInServers.push({
                    serverId: server.id,
                    serverName: server.name,
                    usageType: 'bastionKeyPath',
                  });
                }
              }
            }
          }
        });

        return Array.from(usageMap.values()).sort((a, b) => b.usageCount - a.usageCount);
      },
    }),
    {
      name: 'terminute-storage',
      partialize: (state) => ({ servers: state.servers, pemKeys: state.pemKeys }),
    }
  )
);
