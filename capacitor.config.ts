import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.pibsjd.cultogen',
  appName: 'CultoGen',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;
