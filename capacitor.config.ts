import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.ascend.companion',
  appName: 'Ascend',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_ascend',
      iconColor: '#6366f1',
    },
  },
};

export default config;
