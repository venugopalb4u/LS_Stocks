import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.lsons.stocks',
  appName: 'LS Stocks',
  webDir: 'dist',
  // http (not https) so the app can talk to the server on your own network during testing.
  // For a hosted server on https, change androidScheme to 'https' and remove cleartext.
  server: { androidScheme: 'http', cleartext: true },
}

export default config
