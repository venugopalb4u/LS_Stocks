# LS Stocks – Android app

A thin phone shell (Capacitor) around the same web app. It shows the phone layout (bottom bar, bigger text, sheets) and talks to the backend running on your PC.

## Use it
1. On the PC, double-click `run-backend-phone.cmd` (leave the window open). Allow it through the Windows firewall on **Private** networks.
2. Put the phone on the same Wi-Fi as the PC. Find the PC's address with `ipconfig` (IPv4, e.g. 192.168.0.105).
3. Copy the newest `app-ls-stocks_*.apk` to the phone and install it (allow "install unknown apps").
4. First start asks for the server address: `http://<PC IP>:8201`. It is remembered; change it later in Settings -> Server.

The app then asks you to **sign in**. Make the account on the PC first by double-clicking `create-user.cmd`. An APK built before sign-in was added cannot sign in: rebuild it.

Broker login (Upstox/Angel/Fyers) is done on the PC; the phone just reads the data.

## Rebuild
```
cd frontend
npm run mobile:sync
cd android
set JAVA_HOME=C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot
gradlew.bat assembleDebug
```
APK: `frontend/android/app/build/outputs/apk/debug/app-debug.apk`. `frontend/android/` is not in git; recreate with `npx cap add android` if needed (needs `local.properties` with `sdk.dir=...`).
