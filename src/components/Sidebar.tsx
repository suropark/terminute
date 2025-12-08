import {
  Box,
  Flex,
  Text,
  VStack,
  HStack,
  IconButton,
  Button,
  Badge,
} from "@chakra-ui/react";
import { motion } from "framer-motion";
import { useStore } from "../store/useStore";
import { useState } from "react";
import { ServerForm } from "./ServerForm";
import { PemKeyManager } from "./PemKeyManager";
import { ContextMenu } from "./ContextMenu";

const MotionBox = motion.create(Box);

export function Sidebar() {
  const { servers, sessions, createSession, setActiveSession, removeServer } =
    useStore();
  const [showForm, setShowForm] = useState(false);
  const [showPemKeyManager, setShowPemKeyManager] = useState(false);
  const [editingServerId, setEditingServerId] = useState<string | undefined>(
    undefined
  );
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    serverId: string;
  } | null>(null);

  const handleConnect = (serverId: string) => {
    // Check if there's already an open session for this server
    const existingSession = sessions.find((s) => s.serverId === serverId);

    if (existingSession) {
      // Switch to existing tab
      setActiveSession(existingSession.id);
    } else {
      // Create new session
      createSession(serverId);
    }
  };

  const handleNewTerminal = (serverId: string) => {
    // Always create a new session (for context menu)
    createSession(serverId);
    setContextMenu(null);
  };

  const handleContextMenu = (e: React.MouseEvent, serverId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      serverId,
    });
  };

  const handleEdit = (serverId: string) => {
    setEditingServerId(serverId);
    setShowForm(true);
    setContextMenu(null);
  };

  const handleDelete = (serverId: string) => {
    const shouldDelete = confirm(
      "Are you sure you want to delete this server?"
    );
    if (shouldDelete) {
      removeServer(serverId);
    }
    // ContextMenu's onClose will handle closing the menu
  };

  const handleFormClose = () => {
    setShowForm(false);
    setEditingServerId(undefined);
  };

  return (
    <Flex
      w="320px"
      h="full"
      bg="white"
      borderRight="1px"
      borderColor="gray.100"
      direction="column"
    >
      <Box p={6} borderBottom="1px" borderColor="gray.100">
        <Text fontSize="2xl" fontWeight="bold" color="gray.800">
          Terminute
        </Text>
        <Text fontSize="sm" color="gray.500" mt={1}>
          SSH Terminal Manager
        </Text>
      </Box>

      <Box flex={1} overflowY="auto" p={4}>
        <Flex alignItems="center" justifyContent="space-between" mb={4}>
          <Text
            fontSize="xs"
            fontWeight="semibold"
            color="gray.500"
            textTransform="uppercase"
            letterSpacing="wide"
          >
            Servers
          </Text>
          <IconButton
            aria-label="Add server"
            size="sm"
            variant="ghost"
            colorPalette="brand"
            onClick={() => {
              setEditingServerId(undefined);
              setShowForm(true);
            }}
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 4v16m8-8H4"
              />
            </svg>
          </IconButton>
        </Flex>

        <VStack gap={2} align="stretch">
          {servers.length === 0 ? (
            <Box textAlign="center" py={12}>
              <Text color="gray.500" fontSize="sm" mb={4}>
                No servers configured yet
              </Text>
              <Button
                colorPalette="brand"
                size="sm"
                onClick={() => {
                  setEditingServerId(undefined);
                  setShowForm(true);
                }}
              >
                Add Your First Server
              </Button>
            </Box>
          ) : (
            servers.map((server, index) => (
              <MotionBox
                key={server.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.05 }}
              >
                <Box
                  p={4}
                  bg="white"
                  rounded="xl"
                  shadow="sm"
                  cursor="pointer"
                  transition="all 0.2s"
                  border="1px"
                  borderColor="gray.100"
                  _hover={{
                    shadow: "md",
                    transform: "scale(1.02)",
                    borderColor: "brand.200",
                  }}
                  onClick={() => handleConnect(server.id)}
                  onContextMenu={(e) => handleContextMenu(e, server.id)}
                  role="group"
                >
                  <HStack justify="space-between" align="flex-start">
                    <Box flex={1}>
                      <Text
                        fontWeight="bold"
                        color="gray.800"
                        _groupHover={{ color: "brand.500" }}
                        transition="color 0.2s"
                      >
                        {server.name}
                      </Text>
                      <Text fontSize="sm" color="gray.500" mt={1}>
                        {server.username}@{server.host}
                      </Text>
                      {server.bastionHost && (
                        <HStack mt={2}>
                          <Badge colorPalette="brand" size="sm">
                            Bastion
                          </Badge>
                        </HStack>
                      )}
                    </Box>
                    <Box
                      opacity={0}
                      _groupHover={{ opacity: 1 }}
                      transition="opacity 0.2s"
                    >
                      <svg
                        className="w-5 h-5"
                        color="var(--chakra-colors-brand-500)"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M13 7l5 5m0 0l-5 5m5-5H6"
                        />
                      </svg>
                    </Box>
                  </HStack>
                </Box>
              </MotionBox>
            ))
          )}
        </VStack>
      </Box>

      <Box p={4} borderTop="1px" borderColor="gray.100">
        <Button
          w="full"
          variant="outline"
          colorPalette="brand"
          onClick={() => setShowPemKeyManager(true)}
        >
          <HStack gap={2}>
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"
              />
            </svg>
            <Text>Manage PEM Keys</Text>
          </HStack>
        </Button>
      </Box>

      {showForm && (
        <ServerForm
          isOpen={showForm}
          onClose={handleFormClose}
          serverId={editingServerId}
        />
      )}

      {showPemKeyManager && (
        <PemKeyManager
          isOpen={showPemKeyManager}
          onClose={() => setShowPemKeyManager(false)}
        />
      )}

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          isOpen={true}
          onClose={() => setContextMenu(null)}
          items={[
            {
              label: "New Terminal",
              icon: (
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 4v16m8-8H4"
                  />
                </svg>
              ),
              onClick: () => handleNewTerminal(contextMenu.serverId),
            },
            {
              label: "Edit",
              icon: (
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                  />
                </svg>
              ),
              onClick: () => handleEdit(contextMenu.serverId),
            },
            {
              label: "Delete",
              icon: (
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                  />
                </svg>
              ),
              onClick: () => handleDelete(contextMenu.serverId),
              danger: true,
            },
          ]}
        />
      )}
    </Flex>
  );
}
