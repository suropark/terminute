export interface ServerConfig {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  keyPath?: string;
  bastionHost?: string;
  bastionPort?: number;
  bastionUsername?: string;
  bastionKeyPath?: string;
  tags?: string[];
  project?: string;
}

export interface TerminalSession {
  id: string;
  serverId: string;
  serverName: string;
  isConnected: boolean;
  createdAt: number;
}

export interface PemKey {
  id: string;
  name: string;
  path: string;
  createdAt: number;
  description?: string;
}

export interface PemKeyUsage {
  pemKeyId: string;
  pemKeyName: string;
  pemKeyPath: string;
  usageCount: number;
  usedInServers: Array<{
    serverId: string;
    serverName: string;
    usageType: 'keyPath' | 'bastionKeyPath' | 'both';
  }>;
}

export interface AppState {
  servers: ServerConfig[];
  sessions: TerminalSession[];
  activeSessionId: string | null;
  pemKeys: PemKey[];
  addServer: (server: ServerConfig) => void;
  removeServer: (id: string) => void;
  updateServer: (id: string, server: Partial<ServerConfig>) => void;
  createSession: (serverId: string) => void;
  closeSession: (id: string) => void;
  setActiveSession: (id: string) => void;
  addPemKey: (pemKey: Omit<PemKey, 'id' | 'createdAt'>) => void;
  removePemKey: (id: string) => void;
  updatePemKey: (id: string, updates: Partial<Omit<PemKey, 'id' | 'createdAt'>>) => void;
  getPemKeyUsage: () => PemKeyUsage[];
}
