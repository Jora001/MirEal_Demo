// MirEal IoT sensor — ESP32 + SCT-013 (current) + ZMPT101B (voltage)
// Measures current and voltage and sends them to the server as JSON:
//   POST /api/readings  {"id":"DEMO","current_a":8.7,"voltage_v":229.5,"power_on":true}
//
// Library: EmonLib (Arduino IDE → Library Manager → "EmonLib")
// Wiring:
//   SCT-013 → burden resistor + 1.65 V bias → GPIO34
//   ZMPT101B OUT → GPIO35  (VCC → 3.3 V, GND → GND)
// ⚠ The ZMPT101B connects to 230 V mains. Only work with the mains switched off and all connections insulated.

#include <WiFi.h>
#include <HTTPClient.h>
#define ADC_BITS 12       // the ESP32 ADC is 12-bit (for EmonLib)
#include "EmonLib.h"

// ── Settings ──
const char* WIFI_SSID   = "YOUR_WIFI";
const char* WIFI_PASS   = "YOUR_PASSWORD";
const char* SERVER_URL  = "http://192.168.1.10:3000/api/readings"; // IP of the computer running server.js
const char* TRANSFORMER = "DEMO";                                   // id from src/transformers.js
const char* API_KEY     = "";                                       // same as the server GRIDEYE_SENSOR_KEY (empty if not set)
const unsigned long SEND_EVERY_MS = 5000;                           // for a real installation use 60000 (1 minute)

const int CT_PIN = 34;
const int VT_PIN = 35;
// Calibration (adjust with a multimeter)
const float CT_CAL = 111.1;   // SCT-013-000 + 18 Ω burden resistor
const float VT_CAL = 234.26;
const float PHASE_CAL = 1.7;

EnergyMonitor emon;

void connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("WiFi");
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) { delay(250); Serial.print("."); }
  Serial.println(WiFi.status() == WL_CONNECTED ? " OK " + WiFi.localIP().toString() : " failed");
}

void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  emon.current(CT_PIN, CT_CAL);
  emon.voltage(VT_PIN, VT_CAL, PHASE_CAL);
  connectWifi();
}

void loop() {
  static unsigned long last = 0;
  if (millis() - last < SEND_EVERY_MS) return;
  last = millis();

  emon.calcVI(20, 2000);           // 20 half-cycles, 2 s timeout
  float amps  = emon.Irms;
  float volts = emon.Vrms;
  bool powerOn = volts > 100;      // below 100 V means no power
  if (amps < 0.15) amps = 0;       // noise filter

  Serial.printf("I=%.2f A  U=%.1f V  %s\n", amps, volts, powerOn ? "on" : "OFF");

  connectWifi();
  if (WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  http.begin(SERVER_URL);
  http.addHeader("Content-Type", "application/json");
  if (API_KEY[0]) http.addHeader("X-API-Key", API_KEY);
  String body = String("{\"id\":\"") + TRANSFORMER + "\",\"current_a\":" + String(amps, 2) +
                ",\"voltage_v\":" + String(volts, 1) + ",\"power_on\":" + (powerOn ? "true" : "false") + "}";
  int code = http.POST(body);
  Serial.printf("→ %d %s\n", code, http.getString().c_str());
  http.end();
}
