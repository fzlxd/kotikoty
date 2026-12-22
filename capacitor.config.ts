import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.kotikoty.game',
  appName: 'kotikoty',
  webDir: 'dist',
  ios: {
    contentInset: 'never',
    backgroundColor: '#ffeadf',
    preferredContentMode: 'mobile',
    limitsNavigationsToAppBoundDomains: true,
  },
  android: {
    backgroundColor: '#ffeadf',
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#ffeadf',
      showSpinner: false,
    },
    StatusBar: {
      overlaysWebView: true,
      style: 'LIGHT',
      backgroundColor: '#ffeadf',
    },
  },
};

export default config;
