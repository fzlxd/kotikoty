import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.kotikoty.game',
  appName: 'kotikoty',
  webDir: 'dist',
  ios: {
    contentInset: 'never',
    backgroundColor: '#f2ebff',
    preferredContentMode: 'mobile',
    limitsNavigationsToAppBoundDomains: true,
  },
  android: {
    backgroundColor: '#f2ebff',
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#f2ebff',
      showSpinner: false,
    },
    StatusBar: {
      overlaysWebView: true,
      style: 'LIGHT',
      backgroundColor: '#f2ebff',
    },
  },
};

export default config;
