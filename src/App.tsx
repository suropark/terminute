import { Box, Flex, HStack, IconButton, Text } from '@chakra-ui/react';
import { Sidebar } from './components/Sidebar';
import { Terminal } from './components/Terminal';
import { useStore } from './store/useStore';
import { motion, AnimatePresence } from 'framer-motion';

const MotionBox = motion.create(Box);

function App() {
  const { sessions, activeSessionId, closeSession, setActiveSession } = useStore();
  const activeSession = sessions.find((s) => s.id === activeSessionId);

  return (
    <Flex h="100vh" bg="gray.50" overflow="hidden">
      <Sidebar />

      <Flex flex={1} direction="column">
        {sessions.length > 0 && (
          <HStack
            bg="white"
            borderBottom="1px"
            borderColor="gray.100"
            px={4}
            gap={2}
            overflowX="auto"
            css={{
              '&::-webkit-scrollbar': { display: 'none' },
              scrollbarWidth: 'none',
            }}
          >
            <AnimatePresence>
              {sessions.map((session) => (
                <MotionBox
                  key={session.id}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                >
                  <HStack
                    px={4}
                    py={3}
                    borderTopRadius="lg"
                    bg={session.id === activeSessionId ? 'gray.50' : 'transparent'}
                    color={session.id === activeSessionId ? 'brand.500' : 'gray.600'}
                    fontWeight={session.id === activeSessionId ? 'semibold' : 'normal'}
                    cursor="pointer"
                    transition="all 0.2s"
                    _hover={{ bg: 'gray.50' }}
                    onClick={() => setActiveSession(session.id)}
                  >
                    <Text fontSize="sm" whiteSpace="nowrap">{session.serverName}</Text>
                    <IconButton
                      aria-label="Close session"
                      size="xs"
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation();
                        closeSession(session.id);
                      }}
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </IconButton>
                  </HStack>
                </MotionBox>
              ))}
            </AnimatePresence>
          </HStack>
        )}

        <Box flex={1} p={4}>
          <AnimatePresence mode="wait">
            {activeSession ? (
              <MotionBox
                key={activeSession.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                h="full"
              >
                <Terminal
                  sessionId={activeSession.id}
                  serverId={activeSession.serverId}
                />
              </MotionBox>
            ) : (
              <MotionBox
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                h="full"
                display="flex"
                alignItems="center"
                justifyContent="center"
              >
                <Box textAlign="center">
                  <Box
                    w={24}
                    h={24}
                    mx="auto"
                    mb={6}
                    bg="gray.100"
                    rounded="2xl"
                    display="flex"
                    alignItems="center"
                    justifyContent="center"
                  >
                    <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.5}
                        d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                      />
                    </svg>
                  </Box>
                  <Text fontSize="2xl" fontWeight="bold" color="gray.800" mb={2}>
                    Welcome to Terminute
                  </Text>
                  <Text color="gray.500">
                    Select a server from the sidebar to start a new session
                  </Text>
                </Box>
              </MotionBox>
            )}
          </AnimatePresence>
        </Box>
      </Flex>
    </Flex>
  );
}

export default App;
