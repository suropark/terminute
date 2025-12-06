import { createSystem, defaultConfig, defineConfig } from '@chakra-ui/react';

const config = defineConfig({
  theme: {
    tokens: {
      colors: {
        brand: {
          50: { value: '#E3F2FD' },
          100: { value: '#BBDEFB' },
          200: { value: '#90CAF9' },
          300: { value: '#64B5F6' },
          400: { value: '#42A5F5' },
          500: { value: '#3182F6' }, // Primary Toss Blue
          600: { value: '#1E88E5' },
          700: { value: '#1976D2' },
          800: { value: '#1565C0' },
          900: { value: '#0D47A1' },
        },
      },
    },
  },
});

export const system = createSystem(defaultConfig, config);
