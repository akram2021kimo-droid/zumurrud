// إعدادات Capacitor الرسمية لتطبيق زمردة
// متوافقة مباشرة مع Capacitor CLI (@capacitor/cli) عند بناء ملف APK
interface CapacitorConfig {
  appId: string;
  appName: string;
  webDir: string;
  bundledWebRuntime?: boolean;
  android?: {
    allowMixedContent?: boolean;
    captureInput?: boolean;
    backgroundColor?: string;
    webContentsDebuggingEnabled?: boolean;
  };
  server?: {
    androidScheme?: 'http' | 'https';
  };
}

const config: CapacitorConfig = {
  appId: 'com.zamurrada.app',
  appName: 'زمردة',
  webDir: 'dist',
  bundledWebRuntime: false,
  android: {
    allowMixedContent: false,
    captureInput: true,
    backgroundColor: '#F7FAF9',
    webContentsDebuggingEnabled: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
