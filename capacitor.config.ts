import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.vaibhav.stillnessunity',
  appName: 'Unity',
  webDir: 'public',
  server: {
    url: 'https://stillness-ai-yoga.vercel.app/unity',
    cleartext: false,
    errorPath: 'offline.html',
  },
};

export default config;
