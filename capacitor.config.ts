import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.henrymathclassroom.app',
  appName: "Henry's Math Classroom",
  webDir: 'out',
  server: {
    // The live domain, not the vercel.app address: *.vercel.app is blocked in
    // mainland China, and only this domain gets the same-origin Supabase route
    // that China Mobile can reach (lib/supabase/client.ts).
    url: 'https://henrymathclassroom.com',
    cleartext: false
  },
  ios: {
    contentInset: 'always'
  }
};

export default config;
