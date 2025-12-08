# Terminute - Project Documentation

## Overview

**Terminute** is a fast and easy SSH terminal manager built with Tauri, React, and TypeScript. The name is a portmanteau of "Terminal in a minute" - emphasizing quick SSH server connection management.

### Key Features

- Quick SSH server connection management
- Multiple terminal sessions with tabbed interface
- PEM key management and tracking
- Bastion (Jump Host) support for nested SSH connections
- Modern, responsive UI with animations
- Persistent storage for servers and PEM keys

## Architecture

### Technology Stack

**Frontend:**

- **React 19** - UI framework
- **TypeScript** - Type safety
- **Chakra UI v3** - Component library with custom theme
- **Zustand** - State management with persistence
- **Framer Motion** - Animations
- **xterm.js** - Terminal emulator
- **Vite** - Build tool and dev server

**Backend:**

- **Tauri 2** - Desktop app framework
- **Rust** - Backend runtime
- **portable_pty** - Pseudo-terminal (PTY) handling
- **tokio** - Async runtime

### Architecture Pattern

The application follows a **hybrid desktop architecture**:

- **Frontend (React)**: Handles UI, state management, and user interactions
- **Backend (Rust/Tauri)**: Manages SSH connections, PTY sessions, and system-level operations
- **Communication**: Tauri commands (`invoke`) and events for bidirectional communication

## Project Structure

```
terminute/
├── src/                          # Frontend React application
│   ├── App.tsx                   # Main app component with session tabs
│   ├── main.tsx                  # React entry point with ChakraProvider
│   ├── components/               # React components
│   │   ├── Terminal.tsx          # Terminal emulator wrapper (xterm.js)
│   │   ├── Sidebar.tsx           # Server list and navigation
│   │   ├── ServerForm.tsx        # Server configuration form
│   │   ├── PemKeyManager.tsx     # PEM key management UI
│   │   └── ContextMenu.tsx       # Right-click context menu
│   ├── store/
│   │   └── useStore.ts           # Zustand store with persistence
│   ├── types/
│   │   └── index.ts              # TypeScript type definitions
│   ├── theme.ts                  # Chakra UI theme configuration
│   └── index.css                 # Global styles
├── src-tauri/                    # Rust backend
│   ├── src/
│   │   ├── main.rs               # Tauri entry point
│   │   └── lib.rs                # Core logic: SSH, PTY, commands
│   ├── Cargo.toml                # Rust dependencies
│   └── tauri.conf.json           # Tauri configuration
├── public/                       # Static assets
└── scripts/
    └── generate-icons.js         # Icon generation script
```

## Core Components

### App.tsx

- Main application layout
- Manages active session state
- Renders session tabs with animations
- Shows welcome screen when no sessions are active
- Uses Framer Motion for smooth transitions

### Terminal.tsx

- Wraps xterm.js terminal emulator
- Handles terminal initialization and cleanup
- Manages terminal resize events
- Communicates with Rust backend via Tauri commands:
  - `create_terminal_session` - Initialize SSH connection
  - `write_to_terminal` - Send user input
  - `resize_terminal` - Handle window resize
  - `close_terminal_session` - Cleanup
- Listens to `terminal-output-{sessionId}` events for terminal output

### Sidebar.tsx

- Displays list of configured servers
- Handles server connection (reuses existing session or creates new)
- Context menu for server actions (New Terminal, Edit, Delete)
- Manages ServerForm and PemKeyManager modals
- Shows bastion badge for servers with jump host configuration

### ServerForm.tsx

- Form for adding/editing server configurations
- Supports direct SSH and bastion host configurations
- PEM key selection from managed keys
- Connection testing via `test_ssh_connection` command

### PemKeyManager.tsx

- Manages PEM key collection
- Tracks key usage across servers
- Shows which servers use each key (keyPath, bastionKeyPath, or both)

## State Management

### Zustand Store (`useStore.ts`)

The application uses Zustand with persistence middleware for state management:

**State Structure:**

```typescript
{
  servers: ServerConfig[]        // Configured SSH servers
  sessions: TerminalSession[]    // Active terminal sessions
  activeSessionId: string | null // Currently active session
  pemKeys: PemKey[]              // Managed PEM keys
}
```

**Key Actions:**

- `addServer`, `removeServer`, `updateServer` - Server CRUD
- `createSession`, `closeSession`, `setActiveSession` - Session management
- `addPemKey`, `removePemKey`, `updatePemKey` - PEM key management
- `getPemKeyUsage()` - Analyzes PEM key usage across servers

**Persistence:**

- Only `servers` and `pemKeys` are persisted (not sessions)
- Uses localStorage via Zustand's persist middleware
- Storage key: `terminute-storage`

## Type Definitions

### ServerConfig

```typescript
{
  id: string
  name: string
  host: string
  port: number
  username: string
  keyPath?: string              // Path to PEM key for direct connection
  bastionHost?: string          // Jump host hostname
  bastionPort?: number          // Jump host port (default: 22)
  bastionUsername?: string      // Jump host username
  bastionKeyPath?: string       // Path to PEM key for bastion
  tags?: string[]
  project?: string
}
```

### TerminalSession

```typescript
{
  id: string; // Unique session ID
  serverId: string; // Reference to ServerConfig
  serverName: string; // Cached server name
  isConnected: boolean; // Connection status
  createdAt: number; // Timestamp
}
```

### PemKey

```typescript
{
  id: string
  name: string
  path: string                 // File system path (supports ~ expansion)
  createdAt: number
  description?: string
}
```

## Backend (Rust/Tauri)

### Key Commands

**create_terminal_session**

- Creates a PTY (pseudo-terminal) using `portable_pty`
- Builds SSH command with support for:
  - Direct connections with optional PEM key
  - Bastion host connections (nested SSH)
- Spawns SSH process in PTY
- Starts async reader thread to emit terminal output events
- Stores session in `AppState.sessions` HashMap

**write_to_terminal**

- Writes user input to PTY writer
- Handles session lookup and error handling

**resize_terminal**

- Resizes PTY when terminal window size changes
- Called from frontend on window resize events

**close_terminal_session**

- Removes session from state
- PTY cleanup happens automatically

**test_ssh_connection**

- Tests SSH connection without creating a session
- Uses `BatchMode=yes` and `ConnectTimeout=5` for quick testing
- Supports both direct and bastion connections

### Bastion Host Implementation

The backend implements bastion (jump host) connections using a **sequential SSH approach**:

1. **Step 1**: Connect to bastion host using bastion credentials
2. **Step 2**: From bastion, execute SSH command to final server

This is implemented by:

- Building SSH command to bastion
- Appending `-t` flag for pseudo-terminal allocation
- Passing nested SSH command as argument to bastion connection
- Handling both bastion and target server PEM keys

### Path Expansion

The `expand_path` function expands `~` to home directory:

- Supports `~/path/to/key.pem` format
- Uses `HOME` environment variable

## Styling & Theme

### Chakra UI v3

- Uses Chakra UI v3's new system API (`createSystem`, `defineConfig`)
- Custom brand color palette (Toss Blue: `#3182F6`)
- Responsive design with mobile-first approach

### Terminal Theme

- Dark theme with custom color palette
- Font: Cascadia Code, Fira Code, Monaco, Menlo (monospace)
- Cursor color: `#3182F6` (brand blue)

### Animations

- Framer Motion for smooth transitions
- Session tab animations (fade + scale)
- Terminal view transitions (fade + slide)
- Server list staggered animations

## Code Conventions

### TypeScript

- **Strict mode enabled** - All strict checks active
- **Interfaces over types** - Prefer interfaces for object shapes
- **No enums** - Use maps/objects instead
- **Functional components** - No class components
- **Named exports** - Prefer named exports for components

### React Patterns

- **Hooks-based** - Functional components with hooks
- **Custom hooks** - Zustand store accessed via `useStore()` hook
- **Refs for DOM** - Use refs for terminal DOM element
- **Effect cleanup** - Proper cleanup in useEffect hooks

### File Naming

- **PascalCase** for components: `Terminal.tsx`, `ServerForm.tsx`
- **camelCase** for utilities and hooks: `useStore.ts`
- **kebab-case** for directories: `components/`, `src-tauri/`

### Code Style

- **Function keyword** for pure functions
- **Concise conditionals** - Avoid unnecessary braces
- **Descriptive names** - Use auxiliary verbs: `isLoading`, `hasError`
- **Declarative JSX** - Prefer declarative patterns

## Development Workflow

### Scripts

```bash
npm run dev          # Start Vite dev server + Tauri
npm run build        # Build for production
npm run tauri        # Tauri CLI commands
npm run generate-icons  # Generate app icons
```

### Development Notes

- Vite dev server runs on port `1420` (fixed for Tauri)
- HMR (Hot Module Replacement) on port `1421`
- Tauri watches Rust files automatically
- Frontend and backend hot-reload independently

### Building

- TypeScript compilation: `tsc`
- Vite build: `vite build`
- Tauri build: `tauri build` (creates platform-specific binaries)

## Security Considerations

### SSH Security

- **StrictHostKeyChecking=no** - Disables host key verification (development convenience)
- **UserKnownHostsFile=/dev/null** - Prevents host key storage
- **PasswordAuthentication=no** - Only key-based authentication
- **PEM keys stored as paths** - Keys are not stored in application, only file paths

### Data Storage

- **LocalStorage persistence** - Server configs and PEM keys stored locally
- **No sensitive data in state** - Only paths to keys, not key contents
- **Session cleanup** - Sessions are not persisted, cleaned up on close

### Best Practices

- Always use environment variables for sensitive configuration (if needed)
- Never log or expose PEM key contents
- Validate file paths before use
- Handle SSH errors gracefully

## Important Implementation Details

### Session Management

- Sessions are created with unique IDs: `session-${Date.now()}`
- Active session switching preserves terminal state
- Closing a session automatically switches to first remaining session
- Multiple sessions can exist for the same server

### Terminal Lifecycle

1. Component mounts → Create xterm instance
2. Initialize PTY → Call `create_terminal_session`
3. Setup event listeners → Terminal output events
4. Handle user input → `write_to_terminal` on data
5. Handle resize → `resize_terminal` on window resize
6. Component unmounts → Cleanup listeners, dispose xterm, close session

### Error Handling

- Terminal errors displayed in terminal output (red text)
- Connection failures shown immediately
- Session not found errors handled gracefully
- PTY creation errors propagated to frontend

### Performance

- Terminal output buffered (8KB buffer)
- Async PTY reading prevents blocking
- Efficient state updates with Zustand
- Animations use GPU-accelerated transforms

## Future Considerations

### Potential Enhancements

- SSH config file import/export
- Terminal themes customization
- Session history/restoration
- Multi-window support
- Terminal split panes
- Command history
- Server grouping/folders
- Search/filter servers

### Technical Debt

- Consider SSH config file parsing for easier server management
- Add connection retry logic
- Implement terminal scrollback buffer
- Add terminal copy/paste support (if not already working)
- Consider WebSocket for better real-time communication

## Dependencies

### Critical Dependencies

- `@xterm/xterm` - Terminal emulator core
- `@xterm/addon-fit` - Auto-fit terminal to container
- `@xterm/addon-web-links` - Clickable links in terminal
- `portable_pty` (Rust) - Cross-platform PTY support
- `tauri` - Desktop app framework
- `zustand` - Lightweight state management

### UI Dependencies

- `@chakra-ui/react` - Component library
- `framer-motion` - Animation library
- `@emotion/react`, `@emotion/styled` - CSS-in-JS (Chakra dependency)

## Testing Considerations

### Manual Testing Areas

- SSH connection with PEM key
- Bastion host connections
- Multiple simultaneous sessions
- Session switching and cleanup
- PEM key path expansion (`~` handling)
- Terminal resize handling
- Server CRUD operations
- PEM key usage tracking

### Known Limitations

- Host key verification disabled (security trade-off for convenience)
- No password authentication support (key-based only)
- Terminal scrollback may be limited
- No session persistence across app restarts

---

**Last Updated**: Generated for Terminute project
**Version**: 0.1.0
