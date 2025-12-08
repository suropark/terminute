import { Box, VStack, Text, HStack } from "@chakra-ui/react";
import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useRef } from "react";

interface ContextMenuProps {
  x: number;
  y: number;
  isOpen: boolean;
  onClose: () => void;
  items: Array<{
    label: string;
    icon?: React.ReactNode;
    onClick: () => void;
    danger?: boolean;
  }>;
}

export function ContextMenu({
  x,
  y,
  isOpen,
  onClose,
  items,
}: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen, onClose]);

  // Adjust position to prevent overflow
  useEffect(() => {
    if (!isOpen || !menuRef.current) return;

    const menu = menuRef.current;
    const rect = menu.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    let adjustedX = x;
    let adjustedY = y;

    // Adjust horizontal position
    if (x + rect.width > viewportWidth) {
      adjustedX = viewportWidth - rect.width - 8;
    }
    if (adjustedX < 8) {
      adjustedX = 8;
    }

    // Adjust vertical position
    if (y + rect.height > viewportHeight) {
      adjustedY = viewportHeight - rect.height - 8;
    }
    if (adjustedY < 8) {
      adjustedY = 8;
    }

    menu.style.left = `${adjustedX}px`;
    menu.style.top = `${adjustedY}px`;
  }, [isOpen, x, y]);

  return (
    <AnimatePresence>
      {isOpen && (
        <Box
          ref={menuRef}
          position="fixed"
          left={`${x}px`}
          top={`${y}px`}
          zIndex={1000}
          bg="white"
          rounded="lg"
          shadow="xl"
          border="1px"
          borderColor="gray.200"
          minW="160px"
          py={1}
          as={motion.div}
          initial={{ opacity: 0, scale: 0.95, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -4 }}
          // @ts-expect-error - framer-motion transition prop conflicts with Chakra UI types
          transition={{ duration: 0.15 }}
        >
          <VStack gap={0} align="stretch">
            {items.map((item, index) => (
              <Box
                key={index}
                px={4}
                py={2}
                cursor="pointer"
                transition="all 0.15s"
                color={item.danger ? "red.600" : "gray.700"}
                _hover={{
                  bg: item.danger ? "red.50" : "gray.50",
                  color: item.danger ? "red.700" : "gray.900",
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  item.onClick();
                  // Delay closing to allow confirm dialogs to show
                  setTimeout(() => {
                    onClose();
                  }, 0);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    item.onClick();
                    onClose();
                  }
                }}
              >
                <HStack gap={2} align="center">
                  {item.icon && (
                    <Box
                      w={4}
                      h={4}
                      display="flex"
                      alignItems="center"
                      justifyContent="center"
                    >
                      {item.icon}
                    </Box>
                  )}
                  <Text
                    fontSize="sm"
                    fontWeight={item.danger ? "semibold" : "normal"}
                  >
                    {item.label}
                  </Text>
                </HStack>
              </Box>
            ))}
          </VStack>
        </Box>
      )}
    </AnimatePresence>
  );
}
