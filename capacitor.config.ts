import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mynotes.litgrammar',
  appName: 'My Notes',
  webDir: 'dist',
  backgroundColor: '#1A2538',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    backgroundColor: '#1A2538',
    allowMixedContent: false,
  },
};

export default config;
