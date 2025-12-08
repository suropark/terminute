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
  Text,
  DialogBackdrop,
  DialogCloseTrigger,
  DialogPositioner,
  HStack,
  Badge,
  IconButton,
  Flex,
  Spinner,
} from '@chakra-ui/react';
import { useStore } from '../store/useStore';
import { invoke } from '@tauri-apps/api/core';

interface PemKeyManagerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PemKeyManager({ isOpen, onClose }: PemKeyManagerProps) {
  const { pemKeys, addPemKey, removePemKey, getPemKeyUsage, updateServer, servers } = useStore();
  const [showAddForm, setShowAddForm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<{
    pemKeyId: string;
    pemKeyName: string;
    usageCount: number;
  } | null>(null);
  const [cleanupServers, setCleanupServers] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    path: '',
    description: '',
  });
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<{
    isValid: boolean;
    exists: boolean;
    hasValidPermissions: boolean | null;
    isValidFormat: boolean;
    errors: string[];
    warnings: string[];
  } | null>(null);

  const usageStats = getPemKeyUsage();

  const handleValidateKey = async () => {
    if (!formData.path.trim()) {
      setValidationResult({
        isValid: false,
        exists: false,
        hasValidPermissions: null,
        isValidFormat: false,
        errors: ['Please enter a key path'],
        warnings: [],
      });
      return;
    }

    setValidating(true);
    setValidationResult(null);

    try {
      const result = await invoke<{
        isValid: boolean;
        exists: boolean;
        hasValidPermissions: boolean | null;
        isValidFormat: boolean;
        errors: string[];
        warnings: string[];
      }>('validate_pem_key', {
        keyPath: formData.path.trim(),
      });

      setValidationResult(result);
    } catch (error) {
      setValidationResult({
        isValid: false,
        exists: false,
        hasValidPermissions: null,
        isValidFormat: false,
        errors: [error instanceof Error ? error.message : String(error)],
        warnings: [],
      });
    } finally {
      setValidating(false);
    }
  };

  const handleAddPemKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.path.trim()) return;

    // Validate before adding
    setValidating(true);
    try {
      const result = await invoke<{
        isValid: boolean;
        exists: boolean;
        hasValidPermissions: boolean | null;
        isValidFormat: boolean;
        errors: string[];
        warnings: string[];
      }>('validate_pem_key', {
        keyPath: formData.path.trim(),
      });

      setValidationResult(result);

      // Only add if validation passes (warnings are OK, but errors are not)
      if (result.isValid && result.exists && result.isValidFormat) {
        addPemKey({
          name: formData.name.trim(),
          path: formData.path.trim(),
          description: formData.description.trim() || undefined,
        });

        setFormData({ name: '', path: '', description: '' });
        setValidationResult(null);
        setShowAddForm(false);
      }
    } catch (error) {
      setValidationResult({
        isValid: false,
        exists: false,
        hasValidPermissions: null,
        isValidFormat: false,
        errors: [error instanceof Error ? error.message : String(error)],
        warnings: [],
      });
    } finally {
      setValidating(false);
    }
  };

  // Reset validation when dialog closes
  useEffect(() => {
    if (!showAddForm) {
      setValidationResult(null);
      setValidating(false);
    }
  }, [showAddForm]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleDeleteClick = (pemKey: { id: string; name: string }) => {
    // Get fresh usage stats to ensure we have the latest data
    const currentUsageStats = getPemKeyUsage();
    const usage = currentUsageStats.find((u) => u.pemKeyId === pemKey.id);
    const usageCount = usage?.usageCount || 0;

    // Always show confirmation dialog for consistency
    setShowDeleteConfirm({
      pemKeyId: pemKey.id,
      pemKeyName: pemKey.name,
      usageCount,
    });
    setCleanupServers(false);
  };

  const handleConfirmDelete = () => {
    if (!showDeleteConfirm) return;

    const pemKey = pemKeys.find((k) => k.id === showDeleteConfirm.pemKeyId);
    if (!pemKey) return;

    // Remove PEM key
    removePemKey(showDeleteConfirm.pemKeyId);

    // Optionally clean up server configurations
    if (cleanupServers) {
      servers.forEach((server) => {
        const updates: Partial<{ keyPath?: string; bastionKeyPath?: string }> = {};
        if (server.keyPath === pemKey.path) {
          updates.keyPath = undefined;
        }
        if (server.bastionKeyPath === pemKey.path) {
          updates.bastionKeyPath = undefined;
        }
        if (Object.keys(updates).length > 0) {
          updateServer(server.id, updates);
        }
      });
    }

    setShowDeleteConfirm(null);
    setCleanupServers(false);
  };

  return (
    <>
      <DialogRoot open={isOpen} onOpenChange={(e) => !e.open && onClose()} size="xl">
        <DialogBackdrop />
        <DialogPositioner
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <DialogContent maxH="90vh" overflowY="auto">
            <DialogHeader>
              <Flex alignItems="center" justifyContent="space-between">
                <DialogTitle>PEM Key Manager</DialogTitle>
              </Flex>
              <DialogCloseTrigger />
            </DialogHeader>

            <DialogBody>
              <VStack gap={6} align="stretch">
                {/* Statistics Summary */}
                <Box p={4} bg="gray.50" rounded="lg">
                  <Text fontSize="sm" fontWeight="semibold" color="gray.700" mb={3}>
                    Statistics
                  </Text>
                  <HStack gap={4}>
                    <Box>
                      <Text fontSize="2xl" fontWeight="bold" color="brand.500">
                        {pemKeys.length}
                      </Text>
                      <Text fontSize="xs" color="gray.500">
                        Total Keys
                      </Text>
                    </Box>
                    <Box>
                      <Text fontSize="2xl" fontWeight="bold" color="brand.500">
                        {usageStats.filter((u) => u.usageCount > 0).length}
                      </Text>
                      <Text fontSize="xs" color="gray.500">
                        Keys in Use
                      </Text>
                    </Box>
                    <Box>
                      <Text fontSize="2xl" fontWeight="bold" color="brand.500">
                        {usageStats.reduce((sum, u) => sum + u.usageCount, 0)}
                      </Text>
                      <Text fontSize="xs" color="gray.500">
                        Total Usage
                      </Text>
                    </Box>
                  </HStack>
                </Box>

                {/* PEM Keys List */}
                {pemKeys.length === 0 ? (
                  <Box textAlign="center" py={12}>
                    <Text color="gray.500" fontSize="sm" mb={4}>
                      No PEM keys registered yet
                    </Text>
                    <Button colorPalette="brand" size="sm" onClick={() => setShowAddForm(true)}>
                      Add Your First PEM Key
                    </Button>
                  </Box>
                ) : (
                  <VStack gap={2} align="stretch">
                    {/* Add PEM Key Button */}
                    <Flex justifyContent="flex-end">
                      <Button colorPalette="brand" size="sm" onClick={() => setShowAddForm(true)}>
                        Add PEM Key
                      </Button>
                    </Flex>

                    {/* Table Header */}
                    <Box px={4} py={2} bg="gray.100" rounded="md" display="grid" gridTemplateColumns="2fr 2fr 1fr 2fr 80px" gap={4}>
                      <Text fontSize="xs" fontWeight="semibold" color="gray.700">
                        Name
                      </Text>
                      <Text fontSize="xs" fontWeight="semibold" color="gray.700">
                        Path
                      </Text>
                      <Text fontSize="xs" fontWeight="semibold" color="gray.700">
                        Usage
                      </Text>
                      <Text fontSize="xs" fontWeight="semibold" color="gray.700">
                        Used In
                      </Text>
                      <Text fontSize="xs" fontWeight="semibold" color="gray.700">
                        Actions
                      </Text>
                    </Box>

                    {/* Table Rows */}
                    {pemKeys.map((pemKey) => {
                      const usage = usageStats.find((u) => u.pemKeyId === pemKey.id);
                      const usageCount = usage?.usageCount || 0;

                      return (
                        <Box
                          key={pemKey.id}
                          px={4}
                          py={3}
                          bg="white"
                          rounded="md"
                          border="1px"
                          borderColor="gray.200"
                          display="grid"
                          gridTemplateColumns="2fr 2fr 1fr 2fr 80px"
                          gap={4}
                          alignItems="start"
                          _hover={{ bg: 'gray.50', borderColor: 'gray.300' }}
                        >
                          <VStack align="start" gap={0}>
                            <Text fontWeight="semibold" fontSize="sm">
                              {pemKey.name}
                            </Text>
                            {pemKey.description && (
                              <Text fontSize="xs" color="gray.500">
                                {pemKey.description}
                              </Text>
                            )}
                          </VStack>
                          <Text fontSize="xs" fontFamily="mono" color="gray.600" wordBreak="break-all">
                            {pemKey.path}
                          </Text>
                          <Box>
                            {usageCount > 0 ? (
                              <Badge colorPalette="green" size="sm">
                                {usageCount} {usageCount === 1 ? 'server' : 'servers'}
                              </Badge>
                            ) : (
                              <Badge colorPalette="gray" size="sm">
                                Not used
                              </Badge>
                            )}
                          </Box>
                          <Box>
                            {usage && usage.usedInServers.length > 0 ? (
                              <VStack align="start" gap={1}>
                                {usage.usedInServers.map((server) => (
                                  <HStack key={server.serverId} gap={1}>
                                    <Text fontSize="xs" color="gray.600">
                                      {server.serverName}
                                    </Text>
                                    <Badge
                                      size="xs"
                                      colorPalette={
                                        server.usageType === 'both' ? 'purple' : server.usageType === 'keyPath' ? 'blue' : 'orange'
                                      }
                                    >
                                      {server.usageType === 'both' ? 'Both' : server.usageType === 'keyPath' ? 'Key' : 'Bastion'}
                                    </Badge>
                                  </HStack>
                                ))}
                              </VStack>
                            ) : (
                              <Text fontSize="xs" color="gray.400">
                                -
                              </Text>
                            )}
                          </Box>
                          <Box>
                            <IconButton
                              aria-label="Delete PEM key"
                              size="sm"
                              variant="ghost"
                              colorPalette="red"
                              onClick={() => handleDeleteClick(pemKey)}
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                                />
                              </svg>
                            </IconButton>
                          </Box>
                        </Box>
                      );
                    })}
                  </VStack>
                )}
              </VStack>
            </DialogBody>

            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </DialogPositioner>
      </DialogRoot>

      {/* Add PEM Key Dialog */}
      <DialogRoot open={showAddForm} onOpenChange={(e) => !e.open && setShowAddForm(false)}>
        <DialogBackdrop />
        <DialogPositioner
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add PEM Key</DialogTitle>
              <DialogCloseTrigger />
            </DialogHeader>

            <DialogBody>
              <form onSubmit={handleAddPemKey} id="pemkey-form">
                <VStack gap={4} align="stretch">
                  <Field.Root required>
                    <Field.Label>Name</Field.Label>
                    <Field.HelperText>A friendly name to identify this key</Field.HelperText>
                    <Input name="name" value={formData.name} onChange={handleChange} placeholder="Production Key" required />
                  </Field.Root>

                  <Field.Root required>
                    <Field.Label>Path</Field.Label>
                    <Field.HelperText>Full path to the PEM key file</Field.HelperText>
                    <HStack gap={2}>
                      <Input
                        name="path"
                        value={formData.path}
                        onChange={handleChange}
                        placeholder="/path/to/key.pem"
                        required
                        fontFamily="mono"
                        flex="1"
                      />
                      <Button
                        type="button"
                        onClick={handleValidateKey}
                        disabled={!formData.path.trim() || validating}
                        size="sm"
                        variant="outline"
                      >
                        {validating ? <Spinner size="xs" /> : 'Validate'}
                      </Button>
                    </HStack>
                  </Field.Root>

                  {/* Validation Results */}
                  {validationResult && (
                    <Box>
                      {validationResult.errors.length > 0 && (
                        <Box p={3} bg="red.50" border="1px" borderColor="red.200" rounded="md" mb={2}>
                          <VStack align="start" gap={2}>
                            <Text fontSize="sm" fontWeight="semibold" color="red.800">
                              Validation Errors:
                            </Text>
                            {validationResult.errors.map((error, idx) => (
                              <Text key={idx} fontSize="xs" color="red.700">
                                • {error}
                              </Text>
                            ))}
                          </VStack>
                        </Box>
                      )}

                      {validationResult.warnings.length > 0 && (
                        <Box p={3} bg="orange.50" border="1px" borderColor="orange.200" rounded="md" mb={2}>
                          <VStack align="start" gap={2}>
                            <Text fontSize="sm" fontWeight="semibold" color="orange.800">
                              Warnings:
                            </Text>
                            {validationResult.warnings.map((warning, idx) => (
                              <Text key={idx} fontSize="xs" color="orange.700">
                                • {warning}
                              </Text>
                            ))}
                          </VStack>
                        </Box>
                      )}

                      {validationResult.isValid && validationResult.exists && validationResult.isValidFormat && (
                        <Box p={3} bg="green.50" border="1px" borderColor="green.200" rounded="md">
                          <HStack gap={2}>
                            <svg
                              width="20"
                              height="20"
                              style={{ color: 'var(--chakra-colors-green-500)', flexShrink: 0 }}
                              fill="currentColor"
                              viewBox="0 0 20 20"
                            >
                              <path
                                fillRule="evenodd"
                                d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                                clipRule="evenodd"
                              />
                            </svg>
                            <Text fontSize="sm" color="green.800">
                              PEM key file is valid
                              {validationResult.hasValidPermissions === true && ' and has secure permissions'}
                            </Text>
                          </HStack>
                        </Box>
                      )}
                    </Box>
                  )}

                  <Field.Root>
                    <Field.Label>Description (Optional)</Field.Label>
                    <Input
                      name="description"
                      value={formData.description}
                      onChange={handleChange}
                      placeholder="Additional notes about this key"
                    />
                  </Field.Root>
                </VStack>
              </form>
            </DialogBody>

            <DialogFooter>
              <Button variant="outline" onClick={() => setShowAddForm(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                form="pemkey-form"
                colorPalette="brand"
                disabled={validating || (validationResult !== null && !validationResult.isValid)}
              >
                {validating ? (
                  <HStack gap={2}>
                    <Spinner size="xs" />
                    <Text>Validating...</Text>
                  </HStack>
                ) : (
                  'Add Key'
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </DialogPositioner>
      </DialogRoot>

      {/* Delete Confirmation Dialog */}
      <DialogRoot open={!!showDeleteConfirm} onOpenChange={(e) => !e.open && setShowDeleteConfirm(null)}>
        <DialogBackdrop />
        <DialogPositioner
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete PEM Key</DialogTitle>
              <DialogCloseTrigger />
            </DialogHeader>

            <DialogBody>
              <VStack gap={4} align="stretch">
                {showDeleteConfirm && showDeleteConfirm.usageCount > 0 && (
                  <Box p={3} bg="orange.50" border="1px" borderColor="orange.200" rounded="md">
                    <HStack gap={2} mb={2}>
                      <svg
                        width="20"
                        height="20"
                        style={{ color: 'var(--chakra-colors-orange-500)', flexShrink: 0 }}
                        fill="currentColor"
                        viewBox="0 0 20 20"
                      >
                        <path
                          fillRule="evenodd"
                          d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
                          clipRule="evenodd"
                        />
                      </svg>
                      <Text fontWeight="semibold" color="orange.800">
                        This PEM key is currently in use
                      </Text>
                    </HStack>
                    <Text fontSize="sm" color="orange.700">
                      This key is used in {showDeleteConfirm.usageCount} {showDeleteConfirm.usageCount === 1 ? 'server' : 'servers'}.
                    </Text>
                  </Box>
                )}

                <Text>
                  Are you sure you want to delete <strong>"{showDeleteConfirm?.pemKeyName}"</strong>?
                </Text>

                <Text fontSize="sm" color="gray.600">
                  The PEM key will be removed from the registry. The key path in server configurations will remain unless you choose to
                  clean them up.
                </Text>

                {showDeleteConfirm && showDeleteConfirm.usageCount > 0 && (
                  <Box>
                    <HStack gap={2}>
                      <input
                        type="checkbox"
                        checked={cleanupServers}
                        onChange={(e) => setCleanupServers(e.target.checked)}
                        style={{
                          width: '16px',
                          height: '16px',
                          cursor: 'pointer',
                        }}
                      />
                      <Text fontSize="sm" as="label" cursor="pointer">
                        Also remove this key path from all server configurations
                      </Text>
                    </HStack>
                    <Text fontSize="xs" color="gray.500" mt={1} ml={6}>
                      This will clear the keyPath/bastionKeyPath fields in servers using this key
                    </Text>
                  </Box>
                )}
              </VStack>
            </DialogBody>

            <DialogFooter>
              <Button variant="outline" onClick={() => setShowDeleteConfirm(null)}>
                Cancel
              </Button>
              <Button colorPalette="red" onClick={handleConfirmDelete}>
                Delete
              </Button>
            </DialogFooter>
          </DialogContent>
        </DialogPositioner>
      </DialogRoot>
    </>
  );
}
