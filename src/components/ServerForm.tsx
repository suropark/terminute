import { useState, useEffect } from 'react';
import {
  Box,
  Button,
  DialogRoot,
  DialogContent,
  DialogHeader,
  DialogBody,
  DialogFooter,
  DialogTitle,
  Field,
  Input,
  VStack,
  Grid,
  GridItem,
  Text,
  DialogBackdrop,
  DialogCloseTrigger,
  DialogPositioner,
  Textarea,
  HStack,
  Spinner,
  Checkbox,
} from '@chakra-ui/react';
import { useStore } from '../store/useStore';
import { ServerConfig } from '../types';
import { invoke } from '@tauri-apps/api/core';

// Parse SSH command string to extract server configuration
// Supports sequential approach: ssh -i bastion-key.pem user@bastion -t "ssh -i target-key.pem user@target"
function parseSSHCommand(command: string): Partial<{
  host: string;
  port: string;
  username: string;
  keyPath: string;
  bastionHost: string;
  bastionPort: string;
  bastionUsername: string;
  bastionKeyPath: string;
}> {
  const result: Partial<{
    host: string;
    port: string;
    username: string;
    keyPath: string;
    bastionHost: string;
    bastionPort: string;
    bastionUsername: string;
    bastionKeyPath: string;
  }> = {};

  // Remove leading/trailing whitespace
  command = command.trim();

  // Skip if doesn't start with ssh
  if (!command.startsWith('ssh ')) {
    return result;
  }

  // Remove 'ssh' prefix
  command = command.substring(4).trim();

  // Check for sequential approach: look for -t followed by quoted ssh command
  const sequentialMatch = command.match(/^(.+?)\s+-t\s+["'](.+?)["']$/);

  if (sequentialMatch) {
    // Sequential approach: bastion first, then target
    const bastionPart = sequentialMatch[1].trim();
    const targetPart = sequentialMatch[2].trim();

    // Parse bastion part (first SSH command)
    const bastionArgs = parseArgs(bastionPart);
    let bastionKeyPath: string | undefined;
    let bastionPort: string | undefined;
    let bastionHost: string | undefined;
    let bastionUsername: string | undefined;

    let i = 0;
    while (i < bastionArgs.length) {
      const arg = bastionArgs[i];
      if (arg === '-i' && i + 1 < bastionArgs.length) {
        bastionKeyPath = bastionArgs[i + 1];
        i += 2;
      } else if (arg === '-p' && i + 1 < bastionArgs.length) {
        bastionPort = bastionArgs[i + 1];
        i += 2;
      } else if (arg.startsWith('-')) {
        i++;
      } else {
        // This should be the bastion host
        const bastionMatch = arg.match(/^([^@]+)@(.+)$/);
        if (bastionMatch) {
          bastionUsername = bastionMatch[1];
          bastionHost = bastionMatch[2];
        } else {
          bastionHost = arg;
        }
        break;
      }
    }

    if (bastionHost) {
      result.bastionHost = bastionHost;
      if (bastionUsername) result.bastionUsername = bastionUsername;
      if (bastionPort) result.bastionPort = bastionPort;
      if (bastionKeyPath) result.bastionKeyPath = bastionKeyPath;
    }

    // Parse target part (second SSH command inside quotes)
    if (targetPart.startsWith('ssh ')) {
      const targetCmd = targetPart.substring(4).trim();
      const targetArgs = parseArgs(targetCmd);

      let j = 0;
      let keyPath: string | undefined;
      let port: string | undefined;

      while (j < targetArgs.length) {
        const arg = targetArgs[j];
        if (arg === '-i' && j + 1 < targetArgs.length) {
          keyPath = targetArgs[j + 1];
          j += 2;
        } else if (arg === '-p' && j + 1 < targetArgs.length) {
          port = targetArgs[j + 1];
          j += 2;
        } else if (arg.startsWith('-')) {
          j++;
        } else {
          // This should be the target host
          const targetMatch = arg.match(/^([^@]+)@(.+)$/);
          if (targetMatch) {
            result.username = targetMatch[1];
            result.host = targetMatch[2];
          } else {
            result.host = arg;
          }
          break;
        }
      }

      if (keyPath) result.keyPath = keyPath;
      if (port) result.port = port;
    }
  } else {
    // Direct connection or ProxyJump approach (legacy support)
    const args = parseArgs(command);
    let i = 0;
    let keyPath: string | undefined;
    let port: string | undefined;
    let bastionKeyPath: string | undefined;
    let jumpHost: string | undefined;

    // Parse options
    while (i < args.length) {
      const arg = args[i];

      if (arg === '-i' && i + 1 < args.length) {
        // Check if this is for bastion or target
        // If we've seen -J, this key is for bastion, otherwise for target
        if (jumpHost !== undefined) {
          bastionKeyPath = args[i + 1];
        } else {
          keyPath = args[i + 1];
        }
        i += 2;
      } else if (arg === '-p' && i + 1 < args.length) {
        port = args[i + 1];
        i += 2;
      } else if (arg === '-J' && i + 1 < args.length) {
        jumpHost = args[i + 1];
        i += 2;
      } else if (arg.startsWith('-')) {
        i++;
      } else {
        // This should be the target host
        break;
      }
    }

    // Parse target host (username@host or just host)
    if (i < args.length) {
      const target = args[i];
      const targetMatch = target.match(/^([^@]+)@(.+)$/);
      if (targetMatch) {
        result.username = targetMatch[1];
        result.host = targetMatch[2];
      } else {
        result.host = target;
      }
    }

    // Parse jump host (bastion) for ProxyJump
    if (jumpHost) {
      const jumpMatch = jumpHost.match(/^([^@]+)@([^:]+)(?::(\d+))?$/);
      if (jumpMatch) {
        result.bastionUsername = jumpMatch[1];
        result.bastionHost = jumpMatch[2];
        if (jumpMatch[3]) {
          result.bastionPort = jumpMatch[3];
        }
      }
    }

    // Set extracted values
    if (keyPath) result.keyPath = keyPath;
    if (port) result.port = port;
    if (bastionKeyPath) result.bastionKeyPath = bastionKeyPath;
  }

  return result;
}

// Helper function to parse command arguments (handles quotes)
function parseArgs(command: string): string[] {
  const args: string[] = [];
  let currentArg = '';
  let inQuotes = false;
  let quoteChar = '';

  for (let i = 0; i < command.length; i++) {
    const char = command[i];

    if ((char === '"' || char === "'") && (i === 0 || command[i - 1] !== '\\')) {
      if (!inQuotes) {
        inQuotes = true;
        quoteChar = char;
      } else if (char === quoteChar) {
        inQuotes = false;
        quoteChar = '';
      } else {
        currentArg += char;
      }
    } else if (char === ' ' && !inQuotes) {
      if (currentArg) {
        args.push(currentArg);
        currentArg = '';
      }
    } else {
      currentArg += char;
    }
  }
  if (currentArg) {
    args.push(currentArg);
  }

  return args;
}

interface ServerFormProps {
  isOpen: boolean;
  onClose: () => void;
  serverId?: string; // If provided, form is in edit mode
}

export function ServerForm({ isOpen, onClose, serverId }: ServerFormProps) {
  const { addServer, updateServer, pemKeys, servers } = useStore();
  const editingServer = serverId ? servers.find((s) => s.id === serverId) : null;
  const [formData, setFormData] = useState({
    name: '',
    host: '',
    port: '22',
    username: '',
    keyPath: '',
    bastionHost: '',
    bastionPort: '22',
    bastionUsername: '',
    bastionKeyPath: '',
    project: '',
  });
  const [selectedKeyId, setSelectedKeyId] = useState<string>('');
  const [selectedBastionKeyId, setSelectedBastionKeyId] = useState<string>('');
  const [quickCommand, setQuickCommand] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);
  const [testingStep1, setTestingStep1] = useState(false);
  const [testStep1Result, setTestStep1Result] = useState<{
    success: boolean;
    message: string;
  } | null>(null);
  const [useMultiHop, setUseMultiHop] = useState(false);
  const [showQuickActionModal, setShowQuickActionModal] = useState(false);

  // Load server data when editing
  useEffect(() => {
    if (isOpen && editingServer) {
      setFormData({
        name: editingServer.name,
        host: editingServer.host,
        port: editingServer.port.toString(),
        username: editingServer.username,
        keyPath: editingServer.keyPath || '',
        bastionHost: editingServer.bastionHost || '',
        bastionPort: editingServer.bastionPort?.toString() || '22',
        bastionUsername: editingServer.bastionUsername || '',
        bastionKeyPath: editingServer.bastionKeyPath || '',
        project: editingServer.project || '',
      });

      // Set selected key IDs if matching
      if (editingServer.keyPath) {
        const matchingKey = pemKeys.find((k) => k.path === editingServer.keyPath);
        if (matchingKey) {
          setSelectedKeyId(matchingKey.id);
        }
      }
      if (editingServer.bastionKeyPath) {
        const matchingKey = pemKeys.find((k) => k.path === editingServer.bastionKeyPath);
        if (matchingKey) {
          setSelectedBastionKeyId(matchingKey.id);
        }
      }
    }
  }, [isOpen, editingServer, pemKeys]);

  // Reset form when dialog closes
  useEffect(() => {
    if (!isOpen) {
      setFormData({
        name: '',
        host: '',
        port: '22',
        username: '',
        keyPath: '',
        bastionHost: '',
        bastionPort: '22',
        bastionUsername: '',
        bastionKeyPath: '',
        project: '',
      });
      setSelectedKeyId('');
      setSelectedBastionKeyId('');
      setQuickCommand('');
      setTestResult(null);
      setTesting(false);
      setTestStep1Result(null);
      setTestingStep1(false);
      setUseMultiHop(false);
      setShowQuickActionModal(false);
    }
  }, [isOpen]);

  // Auto-enable multi-hop if it has values when editing
  useEffect(() => {
    if (isOpen && editingServer) {
      if (editingServer.bastionHost) setUseMultiHop(true);
    }
  }, [isOpen, editingServer]);

  const handleQuickParse = () => {
    if (!quickCommand.trim()) return;

    const parsed = parseSSHCommand(quickCommand);

    setFormData((prev) => ({
      ...prev,
      host: parsed.host || prev.host,
      port: parsed.port || prev.port,
      username: parsed.username || prev.username,
      keyPath: parsed.keyPath || prev.keyPath,
      bastionHost: parsed.bastionHost || prev.bastionHost,
      bastionPort: parsed.bastionPort || prev.bastionPort,
      bastionUsername: parsed.bastionUsername || prev.bastionUsername,
      bastionKeyPath: parsed.bastionKeyPath || prev.bastionKeyPath,
    }));

    // Clear quick command and close modal after parsing
    setQuickCommand('');
    setShowQuickActionModal(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (editingServer && serverId) {
      // Update existing server
      updateServer(serverId, {
        name: formData.name,
        host: formData.host,
        port: parseInt(formData.port),
        username: formData.username,
        keyPath: formData.keyPath || undefined,
        bastionHost: formData.bastionHost || undefined,
        bastionPort: formData.bastionPort ? parseInt(formData.bastionPort) : undefined,
        bastionUsername: formData.bastionUsername || undefined,
        bastionKeyPath: formData.bastionKeyPath || undefined,
        project: formData.project || undefined,
      });
    } else {
      // Create new server
      const server: ServerConfig = {
        id: `server-${Date.now()}`,
        name: formData.name,
        host: formData.host,
        port: parseInt(formData.port),
        username: formData.username,
        keyPath: formData.keyPath || undefined,
        bastionHost: formData.bastionHost || undefined,
        bastionPort: formData.bastionPort ? parseInt(formData.bastionPort) : undefined,
        bastionUsername: formData.bastionUsername || undefined,
        bastionKeyPath: formData.bastionKeyPath || undefined,
        project: formData.project || undefined,
      };

      addServer(server);
    }

    onClose();
    // Form will be reset by useEffect when isOpen becomes false
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleKeySelect = (keyId: string) => {
    setSelectedKeyId(keyId);
    if (keyId) {
      const selectedKey = pemKeys.find((k) => k.id === keyId);
      if (selectedKey) {
        setFormData({ ...formData, keyPath: selectedKey.path });
      }
    } else {
      setFormData({ ...formData, keyPath: '' });
    }
  };

  const handleBastionKeySelect = (keyId: string) => {
    setSelectedBastionKeyId(keyId);
    if (keyId) {
      const selectedKey = pemKeys.find((k) => k.id === keyId);
      if (selectedKey) {
        setFormData({ ...formData, bastionKeyPath: selectedKey.path });
      }
    } else {
      setFormData({ ...formData, bastionKeyPath: '' });
    }
  };

  const handleTestStep1Connection = async () => {
    // Validate required fields for Step 1 host
    if (!formData.bastionHost || !formData.bastionUsername) {
      setTestStep1Result({
        success: false,
        message: 'Please fill in Step 1 Host and Username fields',
      });
      return;
    }

    setTestingStep1(true);
    setTestStep1Result(null);

    try {
      // Test only Step 1 host connection (direct connection, no bastion)
      const result = await invoke<string>('test_ssh_connection', {
        host: formData.bastionHost,
        port: parseInt(formData.bastionPort) || 22,
        username: formData.bastionUsername,
        keyPath: formData.bastionKeyPath || null,
        bastionHost: null,
        bastionPort: null,
        bastionUsername: null,
        bastionKeyPath: null,
      });

      setTestStep1Result({
        success: true,
        message: result,
      });
    } catch (error) {
      setTestStep1Result({
        success: false,
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setTestingStep1(false);
    }
  };

  const handleTestConnection = async () => {
    // Validate required fields
    if (!formData.host || !formData.username) {
      setTestResult({
        success: false,
        message: 'Please fill in Host and Username fields',
      });
      return;
    }

    setTesting(true);
    setTestResult(null);

    try {
      const result = await invoke<string>('test_ssh_connection', {
        host: formData.host,
        port: parseInt(formData.port) || 22,
        username: formData.username,
        keyPath: formData.keyPath || null,
        bastionHost: formData.bastionHost || null,
        bastionPort: formData.bastionPort ? parseInt(formData.bastionPort) : null,
        bastionUsername: formData.bastionUsername || null,
        bastionKeyPath: formData.bastionKeyPath || null,
      });

      setTestResult({
        success: true,
        message: result,
      });
    } catch (error) {
      setTestResult({
        success: false,
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <DialogRoot open={isOpen} onOpenChange={(e) => !e.open && onClose()} size="lg">
      <DialogBackdrop />
      <DialogPositioner
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
        }}
      >
        <DialogContent maxW="600px" maxH="90vh" display="flex" flexDirection="column">
          <DialogHeader flexShrink={0}>
            <DialogTitle>{editingServer ? 'Edit Server' : 'Add New Server'}</DialogTitle>
            <DialogCloseTrigger />
          </DialogHeader>

          <DialogBody overflowY="auto" flex="1" minH={0}>
            <Text color="gray.600" mb={4} fontSize="sm">
              Configure your SSH connection details
            </Text>

            <form onSubmit={handleSubmit} id="server-form">
              <VStack gap={4} align="stretch">
                <Box>
                  <Button type="button" variant="outline" colorPalette="brand" width="full" onClick={() => setShowQuickActionModal(true)}>
                    <HStack gap={2}>
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                        <path
                          d="M8 2L2 6L8 10L14 6L8 2Z"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <path d="M2 10L8 14L14 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      <Text>Quick Fill from SSH Command</Text>
                    </HStack>
                  </Button>
                </Box>
                <Box>
                  <Text fontSize="sm" fontWeight="semibold" color="gray.700" mb={2}>
                    Basic Information
                  </Text>
                  <VStack gap={3} align="stretch">
                    <Field.Root required>
                      <Field.Label>Server Name</Field.Label>
                      <Input name="name" value={formData.name} onChange={handleChange} placeholder="Production Server" required />
                    </Field.Root>

                    <Field.Root>
                      <Field.Label>Project</Field.Label>
                      <Field.HelperText>Optional: Group servers by project (e.g., Service A, Service B)</Field.HelperText>
                      <Input name="project" value={formData.project} onChange={handleChange} placeholder="Service A" list="project-list" />
                      <datalist id="project-list">
                        {Array.from(new Set(servers.filter((s) => s.project).map((s) => s.project))).map((project) => (
                          <option key={project} value={project} />
                        ))}
                      </datalist>
                    </Field.Root>
                  </VStack>
                </Box>

                <Box>
                  <Checkbox.Root
                    checked={useMultiHop}
                    onCheckedChange={(details) => setUseMultiHop(details.checked as boolean)}
                    mb={useMultiHop ? 4 : 0}
                  >
                    <Checkbox.HiddenInput />
                    <Checkbox.Control>
                      <Checkbox.Indicator />
                    </Checkbox.Control>
                    <Checkbox.Label>
                      <Text fontSize="sm" color="gray.700">
                        Multi-hop?
                      </Text>
                    </Checkbox.Label>
                  </Checkbox.Root>
                  {useMultiHop && (
                    <Box>
                      <VStack gap={4} align="stretch">
                        <Grid templateColumns="2fr 1fr" gap={4}>
                          <GridItem>
                            <Field.Root>
                              <Field.Label>Step 1 Host</Field.Label>
                              <Input
                                name="bastionHost"
                                value={formData.bastionHost}
                                onChange={handleChange}
                                placeholder="step1.example.com"
                              />
                            </Field.Root>
                          </GridItem>
                          <GridItem>
                            <Field.Root>
                              <Field.Label>Port</Field.Label>
                              <Input
                                type="number"
                                name="bastionPort"
                                value={formData.bastionPort}
                                onChange={handleChange}
                                placeholder="22"
                              />
                            </Field.Root>
                          </GridItem>
                        </Grid>

                        <Field.Root>
                          <Field.Label>Step 1 Host Username</Field.Label>
                          <Input name="bastionUsername" value={formData.bastionUsername} onChange={handleChange} placeholder="step1-user" />
                        </Field.Root>

                        <Field.Root>
                          <Field.Label>Step 1 Host SSH Key Path</Field.Label>
                          <Field.HelperText>Required for Step 1 host connection</Field.HelperText>
                          {pemKeys.length > 0 && (
                            <Box mb={2}>
                              <select
                                value={selectedBastionKeyId}
                                onChange={(e) => handleBastionKeySelect(e.target.value)}
                                style={{
                                  width: '100%',
                                  padding: '0.5rem 0.75rem',
                                  fontSize: '0.875rem',
                                  border: '1px solid var(--chakra-colors-gray-200)',
                                  borderRadius: '0.375rem',
                                  backgroundColor: 'white',
                                }}
                                onFocus={(e) => {
                                  e.target.style.borderColor = 'var(--chakra-colors-brand-500)';
                                  e.target.style.boxShadow = '0 0 0 1px var(--chakra-colors-brand-500)';
                                }}
                                onBlur={(e) => {
                                  e.target.style.borderColor = 'var(--chakra-colors-gray-200)';
                                  e.target.style.boxShadow = 'none';
                                }}
                              >
                                <option value="">Select from saved keys...</option>
                                {pemKeys.map((key) => (
                                  <option key={key.id} value={key.id}>
                                    {key.name} ({key.path})
                                  </option>
                                ))}
                              </select>
                            </Box>
                          )}
                          <Input
                            name="bastionKeyPath"
                            value={formData.bastionKeyPath}
                            onChange={(e) => {
                              handleChange(e);
                              setSelectedBastionKeyId('');
                            }}
                            placeholder="/path/to/step1-host-key.pem"
                          />
                        </Field.Root>

                        {/* Step 1 Host Test Connection */}
                        <Box pt={2} borderTop="1px" borderColor="gray.200">
                          <HStack justify="space-between" align="center" mb={2}>
                            <Box>
                              <Text fontSize="sm" fontWeight="semibold" color="gray.700" mb={1}>
                                Test Step 1 Host Connection
                              </Text>
                              <Text fontSize="xs" color="gray.500">
                                Verify Step 1 host connection only
                              </Text>
                            </Box>
                            <Button
                              type="button"
                              onClick={handleTestStep1Connection}
                              colorPalette="brand"
                              variant="outline"
                              size="sm"
                              disabled={testingStep1 || !formData.bastionHost || !formData.bastionUsername}
                            >
                              {testingStep1 ? (
                                <HStack gap={2}>
                                  <Spinner size="xs" />
                                  <Text>Testing...</Text>
                                </HStack>
                              ) : (
                                'Test Step 1'
                              )}
                            </Button>
                          </HStack>

                          {testStep1Result && (
                            <Box
                              p={3}
                              bg={testStep1Result.success ? 'green.50' : 'red.50'}
                              border="1px"
                              borderColor={testStep1Result.success ? 'green.200' : 'red.200'}
                              rounded="md"
                            >
                              <HStack gap={2}>
                                <svg
                                  width="20"
                                  height="20"
                                  style={{
                                    color: testStep1Result.success ? 'var(--chakra-colors-green-500)' : 'var(--chakra-colors-red-500)',
                                    flexShrink: 0,
                                  }}
                                  fill="currentColor"
                                  viewBox="0 0 20 20"
                                >
                                  {testStep1Result.success ? (
                                    <path
                                      fillRule="evenodd"
                                      d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                                      clipRule="evenodd"
                                    />
                                  ) : (
                                    <path
                                      fillRule="evenodd"
                                      d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                                      clipRule="evenodd"
                                    />
                                  )}
                                </svg>
                                <Text fontSize="sm" color={testStep1Result.success ? 'green.800' : 'red.800'}>
                                  {testStep1Result.message}
                                </Text>
                              </HStack>
                            </Box>
                          )}
                        </Box>
                      </VStack>
                    </Box>
                  )}
                </Box>

                <Box>
                  <Text fontSize="sm" fontWeight="semibold" color="gray.700" mb={2}>
                    Target Server
                  </Text>
                  <VStack gap={3} align="stretch">
                    <Grid templateColumns="2fr 1fr" gap={4}>
                      <GridItem>
                        <Field.Root required>
                          <Field.Label>Host</Field.Label>
                          <Input name="host" value={formData.host} onChange={handleChange} placeholder="192.168.1.100" required />
                        </Field.Root>
                      </GridItem>
                      <GridItem>
                        <Field.Root>
                          <Field.Label>Port</Field.Label>
                          <Input type="number" name="port" value={formData.port} onChange={handleChange} placeholder="22" />
                        </Field.Root>
                      </GridItem>
                    </Grid>

                    <Field.Root required>
                      <Field.Label>Username</Field.Label>
                      <Input name="username" value={formData.username} onChange={handleChange} placeholder="ec2-user" required />
                    </Field.Root>

                    <Field.Root>
                      <Field.Label>SSH Key Path</Field.Label>
                      <Field.HelperText>
                        Optional: Leave empty if using password authentication or if Step 1 host handles auth
                      </Field.HelperText>
                      {pemKeys.length > 0 && (
                        <Box mb={2}>
                          <select
                            value={selectedKeyId}
                            onChange={(e) => handleKeySelect(e.target.value)}
                            style={{
                              width: '100%',
                              padding: '0.5rem 0.75rem',
                              fontSize: '0.875rem',
                              border: '1px solid var(--chakra-colors-gray-200)',
                              borderRadius: '0.375rem',
                              backgroundColor: 'white',
                            }}
                            onFocus={(e) => {
                              e.target.style.borderColor = 'var(--chakra-colors-brand-500)';
                              e.target.style.boxShadow = '0 0 0 1px var(--chakra-colors-brand-500)';
                            }}
                            onBlur={(e) => {
                              e.target.style.borderColor = 'var(--chakra-colors-gray-200)';
                              e.target.style.boxShadow = 'none';
                            }}
                          >
                            <option value="">Select from saved keys...</option>
                            {pemKeys.map((key) => (
                              <option key={key.id} value={key.id}>
                                {key.name} ({key.path})
                              </option>
                            ))}
                          </select>
                        </Box>
                      )}
                      <Input
                        name="keyPath"
                        value={formData.keyPath}
                        onChange={(e) => {
                          handleChange(e);
                          setSelectedKeyId('');
                        }}
                        placeholder="/path/to/key.pem"
                      />
                    </Field.Root>
                  </VStack>
                </Box>
              </VStack>
            </form>

            {/* Test Connection Section */}
            <Box mt={4} pt={4} borderTop="1px" borderColor="gray.200">
              <VStack gap={3} align="stretch">
                <HStack justify="space-between" align="center">
                  <Box>
                    <Text fontSize="sm" fontWeight="semibold" color="gray.700" mb={1}>
                      Test Full Connection
                    </Text>
                    <Text fontSize="xs" color="gray.500">
                      {useMultiHop
                        ? 'Verify complete connection through Step 1 host to target server'
                        : 'Verify SSH connection settings before saving'}
                    </Text>
                  </Box>
                  <Button
                    type="button"
                    onClick={handleTestConnection}
                    colorPalette="brand"
                    variant="outline"
                    size="sm"
                    disabled={testing || !formData.host || !formData.username}
                  >
                    {testing ? (
                      <HStack gap={2}>
                        <Spinner size="xs" />
                        <Text>Testing...</Text>
                      </HStack>
                    ) : (
                      'Test Full Connection'
                    )}
                  </Button>
                </HStack>

                {testResult && (
                  <Box
                    p={3}
                    bg={testResult.success ? 'green.50' : 'red.50'}
                    border="1px"
                    borderColor={testResult.success ? 'green.200' : 'red.200'}
                    rounded="md"
                  >
                    <HStack gap={2}>
                      <svg
                        width="20"
                        height="20"
                        style={{
                          color: testResult.success ? 'var(--chakra-colors-green-500)' : 'var(--chakra-colors-red-500)',
                          flexShrink: 0,
                        }}
                        fill="currentColor"
                        viewBox="0 0 20 20"
                      >
                        {testResult.success ? (
                          <path
                            fillRule="evenodd"
                            d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                            clipRule="evenodd"
                          />
                        ) : (
                          <path
                            fillRule="evenodd"
                            d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                            clipRule="evenodd"
                          />
                        )}
                      </svg>
                      <Text fontSize="sm" color={testResult.success ? 'green.800' : 'red.800'}>
                        {testResult.message}
                      </Text>
                    </HStack>
                  </Box>
                )}
              </VStack>
            </Box>
          </DialogBody>

          <DialogFooter flexShrink={0}>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" form="server-form" colorPalette="brand">
              {editingServer ? 'Save Changes' : 'Add Server'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </DialogPositioner>

      {/* Quick Action Modal */}
      <DialogRoot open={showQuickActionModal} onOpenChange={(e) => setShowQuickActionModal(e.open)} size="md">
        <DialogBackdrop />
        <DialogPositioner
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <DialogContent maxW="500px" maxH="85vh" display="flex" flexDirection="column">
            <DialogHeader flexShrink={0}>
              <DialogTitle>Quick Fill from SSH Command</DialogTitle>
              <DialogCloseTrigger />
            </DialogHeader>

            <DialogBody overflowY="auto" flex="1" minH={0}>
              <VStack gap={3} align="stretch">
                <Text color="gray.600" fontSize="sm">
                  Paste your SSH command here to automatically extract and fill the form fields.
                </Text>
                <Text fontSize="xs" color="gray.500">
                  Supported formats:
                  <br />• <code style={{ fontFamily: 'mono', fontSize: '0.75rem' }}>ssh -i key.pem user@host</code>
                  <br />• <code style={{ fontFamily: 'mono', fontSize: '0.75rem' }}>ssh -i key.pem -p 2222 user@host</code>
                  <br />•{' '}
                  <code style={{ fontFamily: 'mono', fontSize: '0.75rem' }}>
                    ssh -i step1-host-key.pem user@step1-host -t "ssh -i target-key.pem user@target"
                  </code>
                </Text>
                <Field.Root>
                  <Field.Label>SSH Command</Field.Label>
                  <Textarea
                    value={quickCommand}
                    onChange={(e) => setQuickCommand(e.target.value)}
                    placeholder="ssh -i staking-hub-prod.pem ubuntu@15.165.236.189"
                    rows={6}
                    fontFamily="mono"
                    fontSize="sm"
                    resize="vertical"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                        e.preventDefault();
                        handleQuickParse();
                      }
                    }}
                  />
                </Field.Root>
              </VStack>
            </DialogBody>

            <DialogFooter flexShrink={0}>
              <Button variant="outline" onClick={() => setShowQuickActionModal(false)}>
                Cancel
              </Button>
              <Button colorPalette="brand" onClick={handleQuickParse} disabled={!quickCommand.trim()}>
                Parse & Fill Form
              </Button>
            </DialogFooter>
          </DialogContent>
        </DialogPositioner>
      </DialogRoot>
    </DialogRoot>
  );
}
