// App.tsx
import React, { useEffect, useState, useRef } from "react";
import {
  SafeAreaView,
  Text,
  StyleSheet,
  PermissionsAndroid,
  Platform,
  Button,
  View,
} from "react-native";
import WifiManager from "react-native-wifi-reborn";
import QRCode from "react-native-qrcode-svg";

// Very rough distance estimate using RSSI
// d = 10 ^ ((TxPower - RSSI) / (10 * n))
function estimateDistanceFromRssi(
  rssi: number,
  txPower = -59,
  n = 3
): number {
  const ratioDb = txPower - rssi;
  return Math.pow(10, ratioDb / (10 * n));
}

const App = () => {
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [rssi, setRssi] = useState<number | null>(null);
  const [distance, setDistance] = useState<number | null>(null);

  const [ssid, setSsid] = useState<string>("");
  const [autoUpdate, setAutoUpdate] = useState(false);

  // “QR start” reference
  const [startDistance, setStartDistance] = useState<number | null>(null);
  const [deltaDistance, setDeltaDistance] = useState<number | null>(null);

  const isReadingRef = useRef(false); // avoid overlapping reads

  // Text we encode in the generated QR
  const qrPayload = JSON.stringify({
    type: "indoor-anchor",
    id: "anchor-1",
    note: "Place this QR where you want your starting point.",
  });

  // Ask for location permission (needed to read WiFi)
  useEffect(() => {
    const requestPermissions = async () => {
      if (Platform.OS === "android") {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          {
            title: "Location permission for WiFi",
            message:
              "We need location permission to read WiFi signal strength.",
            buttonPositive: "OK",
          }
        );

        setPermissionGranted(
          granted === PermissionsAndroid.RESULTS.GRANTED
        );
      } else {
        setPermissionGranted(true);
      }
    };

    requestPermissions();
  }, []);

  // Function to read WiFi info once
  const readWifiInfo = async () => {
    try {
      if (!permissionGranted) {
        console.log("Permission not granted");
        return;
      }
      if (isReadingRef.current) return;
      isReadingRef.current = true;

      // Get current SSID
      let currentSsid = "(unknown)";
      try {
        currentSsid = await WifiManager.getCurrentWifiSSID();
      } catch (e) {
        console.log("Could not get SSID", e);
      }
      setSsid(currentSsid);

      // Get signal strength (RSSI in dBm)
      let rssiValue: number | null = null;
      try {
        // Newer API
        // @ts-ignore
        rssiValue = await (WifiManager as any).getCurrentSignalStrength();
      } catch (e) {
        try {
          // Fallback
          // @ts-ignore
          rssiValue = await (WifiManager as any).getCurrentRSSI();
        } catch (e2) {
          console.log("No RSSI method available", e2);
        }
      }

      if (typeof rssiValue === "number") {
        setRssi(rssiValue);
        const d = estimateDistanceFromRssi(rssiValue);
        setDistance(d);

        // If we have a “QR start” distance, update delta
        if (startDistance !== null) {
          setDeltaDistance(Math.abs(d - startDistance));
        }
      } else {
        setRssi(null);
        setDistance(null);
        setDeltaDistance(null);
      }
    } catch (err) {
      console.warn("Error reading WiFi:", err);
    } finally {
      isReadingRef.current = false;
    }
  };

  // Auto-update loop (every 1 second)
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;

    if (autoUpdate) {
      readWifiInfo();
      interval = setInterval(() => {
        readWifiInfo();
      }, 1000);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [autoUpdate, permissionGranted, startDistance]);

  // Called when “QR” is scanned (for now: button, later: real camera scan)
  const handleMarkFromQr = () => {
    if (distance !== null) {
      setStartDistance(distance);
      setDeltaDistance(0);
    }
  };

  const handleClearQr = () => {
    setStartDistance(null);
    setDeltaDistance(null);
  };

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>WiFi Distance Tester</Text>

      <Text style={styles.text}>
        Permission: {permissionGranted ? "✅ granted" : "⛔ not granted"}
      </Text>

      <View style={styles.row}>
        <View style={styles.buttonWrapper}>
          <Button title="Read Once" onPress={readWifiInfo} />
        </View>
        <View style={styles.buttonWrapper}>
          <Button
            title={autoUpdate ? "Stop Auto Update" : "Start Auto Update"}
            onPress={() => setAutoUpdate((prev) => !prev)}
          />
        </View>
      </View>

      <Text style={styles.text}>
        Auto update: {autoUpdate ? "🟢 ON" : "⚪ OFF"}
      </Text>

      <Text style={styles.text}>
        Connected SSID: {ssid || "(not connected)"}
      </Text>
      <Text style={styles.text}>
        RSSI: {rssi !== null ? `${rssi} dBm` : "N/A"}
      </Text>
      <Text style={styles.text}>
        Distance to router:{" "}
        {distance !== null ? `${distance.toFixed(2)} m` : "N/A"}
      </Text>

      {/* QR anchor / “distance from QR” */}
      <View style={styles.qrSection}>
        <Text style={styles.qrTitle}>QR Start (anchor)</Text>
        <Text style={styles.text}>
          Stand at the QR and tap “Mark from QR” to set this as your starting
          distance.
        </Text>

        <View style={styles.row}>
          <View style={styles.buttonWrapper}>
            <Button title="Mark from QR" onPress={handleMarkFromQr} />
          </View>
          <View style={styles.buttonWrapper}>
            <Button title="Clear" onPress={handleClearQr} />
          </View>
        </View>

        <Text style={styles.text}>
          Start distance (when QR scanned):{" "}
          {startDistance !== null ? `${startDistance.toFixed(2)} m` : "N/A"}
        </Text>
        <Text style={styles.text}>
          Distance travelled from QR (1D):{" "}
          {deltaDistance !== null ? `${deltaDistance.toFixed(2)} m` : "N/A"}
        </Text>
      </View>

      {/* Generated QR code you can print / place */}
      <View style={styles.generatedQrSection}>
        <Text style={styles.qrTitle}>Generated QR Code</Text>
        <Text style={styles.text}>
          Screenshot and print this, then place it at your starting point.
        </Text>
        <View style={{ marginTop: 10 }}>
          <QRCode value={qrPayload} size={180} />
        </View>
      </View>

      <Text style={styles.note}>
        ⚠ Distances are VERY rough indoors. Walls, people, and router power
        affect it a lot. The “distance from QR” is based on change in distance
        to the router (1D), not full 3D tracking.
      </Text>
    </SafeAreaView>
  );
};

export default App;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "flex-start",
    alignItems: "center",
    padding: 16,
    backgroundColor: "#101018",
  },
  title: {
    fontSize: 24,
    marginBottom: 16,
    marginTop: 16,
    fontWeight: "600",
    color: "#fff",
  },
  text: {
    fontSize: 16,
    color: "#eee",
    marginTop: 4,
    textAlign: "center",
  },
  row: {
    flexDirection: "row",
    marginTop: 12,
    justifyContent: "center",
  },
  buttonWrapper: {
    marginHorizontal: 6,
    minWidth: 140,
  },
  qrSection: {
    marginTop: 24,
    width: "100%",
    alignItems: "center",
  },
  qrTitle: {
    fontSize: 18,
    color: "#fff",
    marginBottom: 4,
    fontWeight: "500",
  },
  generatedQrSection: {
    marginTop: 24,
    alignItems: "center",
  },
  note: {
    marginTop: 20,
    textAlign: "center",
    fontSize: 12,
    color: "#aaa",
    paddingHorizontal: 16,
  },
});
