import { useEffect, useRef } from "react";
import { Box } from "@chakra-ui/react";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useStore } from "../store/useStore";

interface TerminalProps {
  sessionId: string;
  serverId: string;
}

export function Terminal({ sessionId, serverId }: TerminalProps) {
  const { servers } = useStore();
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const sessionCreatedRef = useRef(false);

  useEffect(() => {
    if (!terminalRef.current) return;

    // Prevent duplicate session creation
    if (sessionCreatedRef.current) return;
    sessionCreatedRef.current = true;

    const server = servers.find((s) => s.id === serverId);

    const xterm = new XTerm({
      cursorBlink: true,
      fontSize: 14,
      fontFamily: '"Cascadia Code", "Fira Code", "Monaco", "Menlo", monospace',
      theme: {
        background: "#1B1D21",
        foreground: "#E4E4E7",
        cursor: "#3182F6",
        black: "#1B1D21",
        red: "#FF6B6B",
        green: "#51CF66",
        yellow: "#FFD93D",
        blue: "#3182F6",
        magenta: "#C084FC",
        cyan: "#22D3EE",
        white: "#E4E4E7",
        brightBlack: "#4E5968",
        brightRed: "#FF8787",
        brightGreen: "#69DB7C",
        brightYellow: "#FFE066",
        brightBlue: "#4C94FF",
        brightMagenta: "#D8B4FE",
        brightCyan: "#67E8F9",
        brightWhite: "#F4F4F5",
      },
    });

    const fitAddon = new FitAddon();
    const webLinksAddon = new WebLinksAddon();

    xterm.loadAddon(fitAddon);
    xterm.loadAddon(webLinksAddon);
    xterm.open(terminalRef.current);
    fitAddon.fit();

    xtermRef.current = xterm;
    fitAddonRef.current = fitAddon;

    const handleResize = () => {
      fitAddon.fit();
      const dims = fitAddon.proposeDimensions();
      if (dims) {
        invoke("resize_terminal", {
          sessionId,
          rows: dims.rows,
          cols: dims.cols,
        }).catch(console.error);
      }
    };

    window.addEventListener("resize", handleResize);

    const disposable = xterm.onData((data) => {
      invoke("write_to_terminal", { sessionId, data }).catch(console.error);
    });

    const unlisten = listen<string>(`terminal-output-${sessionId}`, (event) => {
      xterm.write(event.payload);
    });

    if (!server) {
      xterm.writeln(`\r\n\x1b[1;31mError: Server not found\r\n`);
      return;
    }

    invoke("create_terminal_session", {
      sessionId,
      server: {
        id: server.id,
        name: server.name,
        host: server.host,
        port: server.port,
        username: server.username,
        keyPath: server.keyPath,
        bastionHost: server.bastionHost,
        bastionPort: server.bastionPort,
        bastionUsername: server.bastionUsername,
        bastionKeyPath: server.bastionKeyPath,
      },
    }).catch((err) => {
      xterm.writeln(`\r\n\x1b[1;31mError connecting: ${err}\x1b[0m\r\n`);
    });

    return () => {
      sessionCreatedRef.current = false;
      disposable.dispose();
      unlisten.then((fn) => fn());
      window.removeEventListener("resize", handleResize);
      xterm.dispose();
      invoke("close_terminal_session", { sessionId }).catch(console.error);
    };
  }, [sessionId, serverId]);

  return (
    <Box h="full" w="full" bg="#1B1D21" rounded="lg" overflow="hidden">
      <Box ref={terminalRef} h="full" w="full" p={2} />
    </Box>
  );
}
