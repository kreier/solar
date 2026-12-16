#include <Arduino.h>
#include <WiFi.h>
#include "adc_reader.h"
#include "ina3221_reader.h"
#include "cycle_timer.h"
#include "app_config.h"
#include "api_client.h"
#include "ota_manager.h"
#include "sleep_manager.h"
#include "double_reset.h"
#include "portal_manager.h"
#include "monitor_manager.h"
#include "reset_logger.h"
#ifdef BOARD_LILYGO_T_DISPLAY_S2
#include "s2_display_sd.h"
#endif

#ifndef FIRMWARE_VERSION
#define FIRMWARE_VERSION "1.3.3"
#endif

#ifndef TARGET_BOARD
#define TARGET_BOARD "ESP32"
#endif

#define MAX_RTC_SAMPLES 48 // 8 hours of 10-minute samples in RTC Slow Memory

// RTC Memory Preserved across Deep Sleep
RTC_DATA_ATTR CycleBenchmark rtc_prev_cycle = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, false};
RTC_DATA_ATTR int rtc_boot_count = 0;
RTC_DATA_ATTR int rtc_upload_count = 0;
RTC_DATA_ATTR bool rtc_time_synced = false;
RTC_DATA_ATTR int64_t rtc_time_offset_s = 0;
RTC_DATA_ATTR int64_t rtc_tz_offset_s = 0;
RTC_DATA_ATTR uint8_t rtc_mode0_slot = 0;
RTC_DATA_ATTR BufferedSample rtc_samples[MAX_RTC_SAMPLES];
RTC_DATA_ATTR uint8_t rtc_sample_head = 0;
RTC_DATA_ATTR uint8_t rtc_sample_count = 0;
RTC_DATA_ATTR uint8_t rtc_bssid[6] = {0};
RTC_DATA_ATTR int32_t rtc_channel = 0;

// 10-minute rolling accumulator (20 x 30s samples) for Active (1), Verbose (2), and Monitor (3) modes
// Stored in RTC Slow Memory so Deep Sleep cycles on ESP32-S2 preserve the rolling average.
RTC_DATA_ATTR uint8_t active_sample_count = 0;
RTC_DATA_ATTR float active_temp_sum = 0.0f;
RTC_DATA_ATTR int32_t active_solar_sum = 0;
RTC_DATA_ATTR int32_t active_lipo_sum = 0;
RTC_DATA_ATTR float active_ch1_v_sum = 0.0f;
RTC_DATA_ATTR float active_ch1_ma_sum = 0.0f;
RTC_DATA_ATTR float active_ch1_mw_sum = 0.0f;
RTC_DATA_ATTR float active_ch2_v_sum = 0.0f;
RTC_DATA_ATTR float active_ch2_ma_sum = 0.0f;
RTC_DATA_ATTR float active_ch2_mw_sum = 0.0f;
RTC_DATA_ATTR float active_ch3_v_sum = 0.0f;
RTC_DATA_ATTR float active_ch3_ma_sum = 0.0f;
RTC_DATA_ATTR float active_ch3_mw_sum = 0.0f;
RTC_DATA_ATTR float active_ch3_res_sum = 0.0f;

// 2-minute solar accumulator (4 x 30s samples) for daytime (06:00-18:00) high-res solar logging
RTC_DATA_ATTR uint8_t solar_2m_count = 0;
RTC_DATA_ATTR int32_t solar_2m_mv_sum = 0;
RTC_DATA_ATTR float solar_2m_mw_sum = 0.0f;

static inline int getLocalHour() {
    if (!rtc_time_synced) return -1;
    int64_t localSec = (int64_t)getRtcUptimeSeconds() + rtc_time_offset_s;
    int64_t secOfDay = localSec % 86400LL;
    if (secOfDay < 0) secOfDay += 86400LL;
    return (int)(secOfDay / 3600LL);
}

static inline bool isDaytimeSolarWindow() {
    int h = getLocalHour();
    return (h >= 6 && h < 18); // 6:00 AM to 18:00 (6:00 PM)
}

static inline float computeSolarPowerMw(const AdcReadings &r, const Ina3221Readings &inaData, float staticLoadOhm) {
    if (inaData.present) {
        return inaData.ch1_solar_mw;
    } else if (staticLoadOhm > 0.0f && r.solar_v > 0.0f) {
        return (r.solar_v * r.solar_v / staticLoadOhm) * 1000.0f;
    }
    return 0.0f;
}

AdcReader adc;
Ina3221Reader ina;
AppConfigManager configMgr;
SolarConfig config;
CycleTimer timer;
DoubleResetDetector drd(3500); // 3.5-second double reset window for reliable manual portal entry
ResetLogState g_resetLog;
SurvivalLogState g_survivalLog;
esp_reset_reason_t g_bootResetReason = ESP_RST_UNKNOWN;

#ifdef BOARD_LILYGO_T_DISPLAY_S2
S2DisplaySdManager s2Mgr;
Energy24hState g_energy24h;
RTC_DATA_ATTR uint8_t rtc_s2_page = 0;
RTC_DATA_ATTR uint32_t rtc_s2_touch_threshold = 0;
RTC_DATA_ATTR uint32_t rtc_s2_touch_thresholds[5] = {0};
RTC_DATA_ATTR float rtc_last_solar_v = 0.0f;
RTC_DATA_ATTR float rtc_last_power_mw = 0.0f;
RTC_DATA_ATTR float rtc_last_lipo_v = 0.0f;

static inline bool isS2UsbPowered() {
    // On LilyGO T-Display S2, USBCDC::operator bool() stays true after unplugging USB (no VBUS-sense ISR).
    // Onboard VBAT divider reliably reads ~4.75-4.86V on USB vs <=4.25V on 1S LiPo battery.
    if (config.enable_lipo && rtc_last_lipo_v > 0.1f) {
        return (rtc_last_lipo_v > 4.30f);
    }
    return (bool)Serial;
}

static inline float getEnergy24hMwh() {
    uint32_t sumTenth = 0;
    for (int i = 0; i < ENERGY_24H_SLOTS; i++) sumTenth += g_energy24h.slots_tenth_mwh[i];
    return sumTenth / 10.0f;
}

static inline void recordEnergySlot(float powerMw, uint32_t durationSec, bool persistToNvs = true) {
    float mwh = powerMw * ((float)durationSec / 3600.0f);
    uint32_t tenth = (uint32_t)(mwh * 10.0f + 0.5f);
    if (tenth > 65535) tenth = 65535;
    g_energy24h.slots_tenth_mwh[g_energy24h.head] = (uint16_t)tenth;
    g_energy24h.head = (g_energy24h.head + 1) % ENERGY_24H_SLOTS;
    if (persistToNvs) {
        ResetLogger::saveEnergy24h(g_energy24h);
    }
}

static void handleS2TouchWakeScreen() {
    s2Mgr.setBacklight(true);
    s2Mgr.renderPage(rtc_s2_page, rtc_last_solar_v, rtc_last_power_mw, rtc_last_lipo_v, getEnergy24hMwh(), config.power_mode);
    s2Mgr.printPageToSerial(rtc_s2_page, rtc_last_solar_v, rtc_last_power_mw, rtc_last_lipo_v, getEnergy24hMwh(), config.power_mode);

    unsigned long lastInteractionMs = millis();
    unsigned long lastPressMs = millis();
    bool prevTouch = true; // Finger/button may still be active at wake
    while (millis() - lastInteractionMs < 10000) {
        bool touched = s2Mgr.isTouchActive(rtc_s2_touch_threshold, rtc_s2_touch_thresholds);
        if (touched && !prevTouch && (millis() - lastPressMs >= 300)) {
            rtc_s2_page = (rtc_s2_page + 1) % S2_PAGE_COUNT;
            s2Mgr.renderPage(rtc_s2_page, rtc_last_solar_v, rtc_last_power_mw, rtc_last_lipo_v, getEnergy24hMwh(), config.power_mode);
            s2Mgr.printPageToSerial(rtc_s2_page, rtc_last_solar_v, rtc_last_power_mw, rtc_last_lipo_v, getEnergy24hMwh(), config.power_mode);
            lastInteractionMs = millis();
            lastPressMs = millis();
        }
        prevTouch = touched;
        delay(50);
    }
    s2Mgr.setBacklight(false);
}
#endif

// Forward declarations
bool connectToWiFi();
void checkSerialConfiguration();

void setup() {
    Serial.begin(115200);
    delay(150);

    Serial.println();
    Serial.println(F("=================================================="));
    Serial.printf("   Solar Telemetry Monitor v%s (%s)\n", FIRMWARE_VERSION, TARGET_BOARD);
    Serial.printf("   Heap: %lu B | PSRAM: %lu B\n",
                  (unsigned long)ESP.getFreeHeap(), (unsigned long)ESP.getPsramSize());
    Serial.println(F("=================================================="));

    // Persist reset/brownout history to Flash immediately before Wi-Fi or heavy loads
    g_bootResetReason = ResetLogger::recordBootReset(g_resetLog);
    ResetLogger::loadSurvivalState(g_survivalLog);
    if (g_bootResetReason != ESP_RST_DEEPSLEEP) {
        Serial.printf("[Reset] Reason: %s (%d) | Brownouts: %lu | Panic/WDT: %lu | Survival: %s\n",
                      ResetLogger::reasonToString(g_bootResetReason), (int)g_bootResetReason,
                      (unsigned long)g_resetLog.brownout_count,
                      (unsigned long)g_resetLog.panic_wdt_count,
                      g_resetLog.survival_active ? "ACTIVE" : "OFF");
    }

    adc.begin();
    configMgr.loadConfig(config);

    if (config.has_ina3221) {
        bool inaOk = ina.begin(config.pin_sda, config.pin_scl, config.ina_addr, config.ina_r_shunt);
        if (inaOk) {
            Serial.printf("[INA3221] Initialized on SDA:%d SCL:%d (0x%02X, Shunt: %.3f Ohm)\n",
                          config.pin_sda, config.pin_scl, config.ina_addr, config.ina_r_shunt);
        } else {
            Serial.println(F("[INA3221] Device not found on I2C bus"));
        }
    }

#ifdef BOARD_LILYGO_T_DISPLAY_S2
    ResetLogger::loadEnergy24h(g_energy24h);
    esp_sleep_wakeup_cause_t wakeCause = esp_sleep_get_wakeup_cause();
    if (wakeCause == ESP_SLEEP_WAKEUP_UNDEFINED) {
        s2Mgr.inspectTfCard();
        rtc_s2_touch_threshold = s2Mgr.calibrateTouchThreshold(rtc_s2_touch_thresholds);
    } else if (rtc_s2_touch_threshold < 10000) {
        rtc_s2_touch_threshold = s2Mgr.calibrateTouchThreshold(rtc_s2_touch_thresholds);
    }
    bool alwaysOn = (config.power_mode >= 2 || isS2UsbPowered()) && !g_resetLog.survival_active;
    s2Mgr.initDisplay(alwaysOn);
    if (wakeCause == ESP_SLEEP_WAKEUP_UNDEFINED && !g_resetLog.survival_active) {
        s2Mgr.renderBootInfo(FIRMWARE_VERSION, TARGET_BOARD, config.station_id, config.power_mode);
        delay(2000);
        if (!alwaysOn) {
            s2Mgr.setBacklight(false);
        }
        // Print boot info to Serial after 2s TFT splash (gives USB-OTG time to enumerate)
        Serial.println(F("=================================================="));
        Serial.printf("   Solar Telemetry Monitor v%s (%s)\n", FIRMWARE_VERSION, TARGET_BOARD);
        Serial.println(F("   Repo: https://github.com/kreier/solar"));
        Serial.printf("   Station: %s | Mode: %u | Reset: %s (Brownouts: %lu)\n",
                      config.station_id, config.power_mode,
                      ResetLogger::reasonToString(g_bootResetReason),
                      (unsigned long)g_resetLog.brownout_count);
        Serial.printf("   PSRAM: %s (%lu B / %.1f MB, free %lu B)\n",
                      psramFound() ? "FOUND" : "NOT FOUND",
                      (unsigned long)ESP.getPsramSize(),
                      ESP.getPsramSize() / (1024.0f * 1024.0f),
                      (unsigned long)ESP.getFreePsram());
        Serial.printf("   Heap: free=%lu B (min=%lu B) | NVSBuf=%u/%d\n",
                      (unsigned long)ESP.getFreeHeap(), (unsigned long)ESP.getMinFreeHeap(),
                      g_survivalLog.count, MAX_SURVIVAL_SAMPLES);
        Serial.println(F("=================================================="));
    }
    if ((wakeCause == ESP_SLEEP_WAKEUP_TOUCHPAD || wakeCause == ESP_SLEEP_WAKEUP_EXT0 || wakeCause == ESP_SLEEP_WAKEUP_GPIO) && !alwaysOn) {
        handleS2TouchWakeScreen();
        s2Mgr.enableTouchWakeup(rtc_s2_touch_threshold);
        if (config.power_mode == 0) {
            SleepManager::enterDeepSleep(isDaytimeSolarWindow() ? 120 : 600);
        } else if (config.power_mode <= 2 && !isS2UsbPowered()) {
            SleepManager::enterDeepSleep(30);
        }
    }
#endif

    // Check for Double Reset
    bool isDoubleReset = drd.detect();

    // If double reset pressed OR Wi-Fi is completely unconfigured, launch Soft-AP Setup Portal
    if (isDoubleReset || !config.is_configured || strlen(config.wifi_ssid) == 0) {
        if (isDoubleReset) {
            Serial.println(F("[Boot] Double reset detected: Launching Soft-AP configuration portal..."));
        } else {
            Serial.println(F("[Boot] Wi-Fi not configured: Launching Soft-AP configuration portal..."));
        }
#ifdef BOARD_LILYGO_T_DISPLAY_S2
        s2Mgr.renderPortalInfo("Solar Phy My Hung", "12345678", "192.168.4.1");
#endif
        PortalManager::runPortal(config, configMgr, adc, ina, 120);
    }
}

bool connectToWiFi() {
    if (strlen(config.wifi_ssid) == 0) {
        Serial.println(F("[WiFi] No SSID configured, skipping connection"));
        return false;
    }

    timer.markWifiConnectStart();
    Serial.printf("[WiFi] Connecting to '%s'...\n", config.wifi_ssid);

    WiFi.mode(WIFI_STA);
    WiFi.setSleep(false); // Prevent modem sleep from stalling TLS writes on ESP32-S2

    // Set regulatory domain to allow channels 1..13 (Vietnam / Worldwide)
    wifi_country_t country = {
        .cc = "VN",
        .schan = 1,
        .nchan = 13,
        .max_tx_power = 20,
        .policy = WIFI_COUNTRY_POLICY_MANUAL
    };
    esp_wifi_set_country(&country);

    // Apply fixed IP if configured
    if (config.use_static_ip && strlen(config.static_ip) > 0) {
        IPAddress ip, gw, sn, dns;
        if (ip.fromString(config.static_ip) && gw.fromString(config.static_gateway) && sn.fromString(config.static_subnet)) {
            dns.fromString(strlen(config.static_dns) > 0 ? config.static_dns : "1.1.1.1");
            WiFi.config(ip, gw, sn, dns);
            Serial.printf("[WiFi] Static IP configured: %s (GW: %s)\n", config.static_ip, config.static_gateway);
        }
    }

    // Fast Connection Optimization: Use cached BSSID and Channel from RTC memory
    bool usedCachedBssid = false;
    if (rtc_channel > 0 && rtc_bssid[0] != 0) {
        usedCachedBssid = true;
        Serial.printf("[WiFi] Fast-connect with cached BSSID (%02X:%02X:%02X:%02X:%02X:%02X, CH %ld)\n",
                      rtc_bssid[0], rtc_bssid[1], rtc_bssid[2], rtc_bssid[3], rtc_bssid[4], rtc_bssid[5], (long)rtc_channel);
        WiFi.begin(config.wifi_ssid, config.wifi_pass, rtc_channel, rtc_bssid, true);
    } else {
        WiFi.begin(config.wifi_ssid, config.wifi_pass);
    }

    unsigned long connectTimeoutMs = usedCachedBssid ? 6000 : 12000;
    unsigned long startMs = millis();
    while (WiFi.status() != WL_CONNECTED && (millis() - startMs) < connectTimeoutMs) {
        delay(150);
        Serial.print('.');
    }
    Serial.println();

    // If fast-connect with cached BSSID/channel failed, clear stale cache and fall back to full-channel scan
    if (WiFi.status() != WL_CONNECTED && usedCachedBssid) {
        Serial.println(F("[WiFi] Fast-connect failed; clearing cached BSSID/channel and falling back to full scan..."));
        rtc_channel = 0;
        memset(rtc_bssid, 0, sizeof(rtc_bssid));
        WiFi.disconnect(true);
        delay(50);
        WiFi.begin(config.wifi_ssid, config.wifi_pass);

        startMs = millis();
        while (WiFi.status() != WL_CONNECTED && (millis() - startMs) < 12000) {
            delay(150);
            Serial.print('.');
        }
        Serial.println();
    }

    if (WiFi.status() == WL_CONNECTED) {
        timer.markWifiConnected();
        Serial.printf("[WiFi] Connected! Waiting for IP...\n");

        unsigned long ipStartMs = millis();
        while (WiFi.localIP() == INADDR_NONE && (millis() - ipStartMs) < 4000) {
            delay(50);
        }
        timer.markIpObtained();

        // Save active Channel and BSSID for next wake-up cycle
        rtc_channel = WiFi.channel();
        const uint8_t *currBssid = WiFi.BSSID();
        if (currBssid) {
            memcpy(rtc_bssid, currBssid, 6);
        }

        Serial.printf("[WiFi] IP acquired: %s (RSSI: %d dBm, Channel: %ld)\n",
                      WiFi.localIP().toString().c_str(), WiFi.RSSI(), (long)rtc_channel);
        return true;
    }

    // Try backup network if primary fails
    if (strlen(config.backup_ssid) > 0) {
        Serial.printf("[WiFi] Primary failed. Trying backup '%s'...\n", config.backup_ssid);
        WiFi.disconnect();
        WiFi.begin(config.backup_ssid, config.backup_pass);

        startMs = millis();
        while (WiFi.status() != WL_CONNECTED && (millis() - startMs) < 12000) {
            delay(150);
            Serial.print('.');
        }
        Serial.println();

        if (WiFi.status() == WL_CONNECTED) {
            timer.markWifiConnected();
            while (WiFi.localIP() == INADDR_NONE && (millis() - startMs) < 4000) {
                delay(50);
            }
            timer.markIpObtained();
            Serial.printf("[WiFi] Backup connected! IP: %s\n", WiFi.localIP().toString().c_str());
            return true;
        }
    }

    Serial.println(F("[WiFi] Connection timed out."));
    return false;
}

void checkSerialConfiguration() {
    if (Serial.available()) {
        String line = Serial.readStringUntil('\n');
        line.trim();
        if (line.startsWith("SET ")) {
            int idx;
            if ((idx = line.indexOf("SSID=")) != -1) {
                int endIdx = line.indexOf(' ', idx);
                String val = (endIdx == -1) ? line.substring(idx + 5) : line.substring(idx + 5, endIdx);
                strlcpy(config.wifi_ssid, val.c_str(), sizeof(config.wifi_ssid));
            }
            if ((idx = line.indexOf("PASS=")) != -1) {
                int endIdx = line.indexOf(' ', idx);
                String val = (endIdx == -1) ? line.substring(idx + 5) : line.substring(idx + 5, endIdx);
                strlcpy(config.wifi_pass, val.c_str(), sizeof(config.wifi_pass));
            }
            if ((idx = line.indexOf("STATION=")) != -1) {
                int endIdx = line.indexOf(' ', idx);
                String val = (endIdx == -1) ? line.substring(idx + 8) : line.substring(idx + 8, endIdx);
                strlcpy(config.station_id, val.c_str(), sizeof(config.station_id));
            }
            if ((idx = line.indexOf("LOCATION=")) != -1) {
                int endIdx = line.indexOf(' ', idx);
                String val = (endIdx == -1) ? line.substring(idx + 9) : line.substring(idx + 9, endIdx);
                strlcpy(config.location, val.c_str(), sizeof(config.location));
            }
            if ((idx = line.indexOf("MASTER=")) != -1) {
                int endIdx = line.indexOf(' ', idx);
                String val = (endIdx == -1) ? line.substring(idx + 7) : line.substring(idx + 7, endIdx);
                strlcpy(config.master_phrase, val.c_str(), sizeof(config.master_phrase));
            }
            if ((idx = line.indexOf("POWER_MODE=")) != -1) {
                int endIdx = line.indexOf(' ', idx);
                String val = (endIdx == -1) ? line.substring(idx + 11) : line.substring(idx + 11, endIdx);
                config.power_mode = val.toInt();
            }
            if ((idx = line.indexOf("CANARY=")) != -1) {
                int endIdx = line.indexOf(' ', idx);
                String val = (endIdx == -1) ? line.substring(idx + 7) : line.substring(idx + 7, endIdx);
                config.is_canary = (val.toInt() != 0);
            }
            config.is_configured = true;
            configMgr.saveConfig(config);
            Serial.println(F("[Config] Configuration updated and saved to NVS."));
        } else if (line.equalsIgnoreCase("PORTAL")) {
            Serial.println(F("[Config] Launching Soft-AP configuration portal via serial command..."));
#ifdef BOARD_LILYGO_T_DISPLAY_S2
            s2Mgr.renderPortalInfo("Solar Phy My Hung", "12345678", "192.168.4.1");
#endif
            PortalManager::runPortal(config, configMgr, adc, ina, 120);
        } else if (line.equalsIgnoreCase("OTA")) {
            Serial.println(F("[OTA] Manual OTA update check requested via serial..."));
            OtaManager::checkForUpdate(config, configMgr, FIRMWARE_VERSION);
        } else if (line.equalsIgnoreCase("STATUS")) {
            Serial.printf("[Status] Station: %s, PowerMode: %d, Canary: %d, SSID: %s, HasToken: %d, Brownouts: %lu\n",
                          config.station_id, config.power_mode, config.is_canary, config.wifi_ssid,
                          configMgr.hasDeviceToken(), (unsigned long)g_resetLog.brownout_count);
        } else if (line.equalsIgnoreCase("RESETS")) {
            ResetLogger::printHistory(g_resetLog, g_survivalLog);
        }
    }
}

BufferedSample buildBufferedSample(uint32_t bootCount, const AdcReadings &r, const Ina3221Readings &inaData, float staticLoadOhm) {
    BufferedSample s;
    memset(&s, 0, sizeof(s));
    s.boot_count = bootCount;
    s.uptime_s = getRtcUptimeSeconds();
    s.solar_mv = r.solar_mv;
    s.lipo_mv = r.lipo_mv;
    s.temp_c = r.temp_c;
    s.power_mw = computeSolarPowerMw(r, inaData, staticLoadOhm);
    s.has_ina = inaData.present;
    s.solar_only = false;
    if (inaData.present) {
        s.ch1_solar_v = inaData.ch1_solar_v;
        s.ch1_solar_ma = inaData.ch1_solar_ma;
        s.ch1_solar_mw = inaData.ch1_solar_mw;
        s.ch2_bat_v = inaData.ch2_bat_v;
        s.ch2_bat_ma = inaData.ch2_bat_ma;
        s.ch2_bat_mw = inaData.ch2_bat_mw;
        s.ch3_load_v = inaData.ch3_load_v;
        s.ch3_load_ma = inaData.ch3_load_ma;
        s.ch3_load_mw = inaData.ch3_load_mw;
        s.ch3_load_res_ohm = inaData.ch3_load_res_ohm;
    }
    return s;
}

BufferedSample buildSolarOnlySample(uint32_t bootCount, int solarMv, float powerMw) {
    BufferedSample s;
    memset(&s, 0, sizeof(s));
    s.boot_count = bootCount;
    s.uptime_s = getRtcUptimeSeconds();
    s.solar_mv = solarMv;
    s.power_mw = powerMw;
    s.solar_only = true;
    return s;
}

void pushRtcSample(const BufferedSample &sample) {
    rtc_samples[rtc_sample_head] = sample;
    rtc_sample_head = (rtc_sample_head + 1) % MAX_RTC_SAMPLES;
    if (rtc_sample_count < MAX_RTC_SAMPLES) {
        rtc_sample_count++;
    }
}

void clearRtcSamples() {
    rtc_sample_head = 0;
    rtc_sample_count = 0;
}

void waitLightSleepOrMonitor(uint32_t seconds) {
#if defined(CONFIG_IDF_TARGET_ESP32S2) || defined(BOARD_LILYGO_T_DISPLAY_S2)
    bool usbActive = isS2UsbPowered();
    if (config.power_mode == 3 || usbActive) {
        Serial.printf("[Power] %s: Keeping USB/Serial active for %u seconds...\n",
                      (config.power_mode == 3) ? "Monitor" : "USB-Active", (unsigned)seconds);
#else
    if (config.power_mode == 3) {
        Serial.printf("[Power] Monitor: Keeping USB/Serial active for %u seconds...\n", (unsigned)seconds);
#endif
        unsigned long startMs = millis();
        unsigned long durationMs = (unsigned long)seconds * 1000UL;
#ifdef BOARD_LILYGO_T_DISPLAY_S2
        bool prevTouch = s2Mgr.isTouchActive(rtc_s2_touch_threshold, rtc_s2_touch_thresholds);
        unsigned long lastPressMs = 0;
#endif
        while (millis() - startMs < durationMs) {
            checkSerialConfiguration();
#ifdef BOARD_LILYGO_T_DISPLAY_S2
            bool touched = s2Mgr.isTouchActive(rtc_s2_touch_threshold, rtc_s2_touch_thresholds);
            if (touched && !prevTouch && (millis() - lastPressMs >= 300)) {
                rtc_s2_page = (rtc_s2_page + 1) % S2_PAGE_COUNT;
                s2Mgr.setBacklight(true);
                s2Mgr.renderPage(rtc_s2_page, rtc_last_solar_v, rtc_last_power_mw, rtc_last_lipo_v, getEnergy24hMwh(), config.power_mode);
                s2Mgr.printPageToSerial(rtc_s2_page, rtc_last_solar_v, rtc_last_power_mw, rtc_last_lipo_v, getEnergy24hMwh(), config.power_mode);
                lastPressMs = millis();
            }
            prevTouch = touched;
#endif
            delay(50);
        }
        return;
    }

#ifdef BOARD_LILYGO_T_DISPLAY_S2
    if (config.power_mode <= 1) {
        s2Mgr.setBacklight(false);
    }
    // On ESP32-S2 battery operation, Deep Sleep avoids Light Sleep USB-OTG/clock lockups while RTC_DATA_ATTR preserves accumulators.
    s2Mgr.enableTouchWakeup(rtc_s2_touch_threshold);
    timer.finalizeAndSaveForNextCycle();
    SleepManager::enterDeepSleep(seconds);
#else
    SleepManager::enterLightSleep(seconds);
#endif
}

void runCycle() {
    timer.startCycle();

    const char *modeNames[] = {
        "0. Low Power (Deep Sleep, 2m day / 10m night, 1h upload, 24h OTA)",
        "1. Active (Deep Sleep / USB-Active, 30s sample, 10m avg upload, 1h OTA)",
        "2. Verbose (Active + 30s serial diagnostics)",
        "3. Monitor (Active + 2.4GHz RF & BLE scan)"
    };
    const char *modeStr = (config.power_mode <= 3) ? modeNames[config.power_mode] : "Custom";

    bool isInitialCycle = (timer.getBootCount() == 1 || rtc_upload_count == 0);
    bool isVerbose = (config.power_mode == 2 || config.power_mode == 3 || config.power_mode == 0 || active_sample_count == 0 || isInitialCycle);

    if (isVerbose) {
        Serial.println(F("\n--------------------------------------------------"));
        Serial.printf("[Cycle #%d] Starting measurement cycle (Mode: %s%s)\n",
                      timer.getBootCount(), modeStr, isInitialCycle ? " - Reset Initial" : "");
        Serial.println(F("--------------------------------------------------"));
    }

    // 1. Measure ADC sensors with modern adc_cali_raw_to_voltage and configurable factors
#ifdef BOARD_LILYGO_T_DISPLAY_S2
    s2Mgr.enablePeripheralPower(); // Ensure GPIO14 is HIGH for VBAT divider on GPIO9
#endif
    timer.markMeasureStart();
    AdcReadings readings = adc.readSensors(
        config.pin_temp, config.pin_solar, config.pin_lipo,
        config.temp_source, config.enable_solar, config.enable_lipo,
        config.cal_temp_factor, config.cal_solar_factor, config.cal_lipo_factor
    );

    // Read INA3221 if enabled (CH1 is Solar Panel by default when present)
    Ina3221Readings inaData;
    memset(&inaData, 0, sizeof(inaData));
    if (config.has_ina3221) {
        inaData = ina.read();
        if (inaData.present) {
            readings.solar_v = inaData.ch1_solar_v;
            readings.solar_mv = static_cast<int>(inaData.ch1_solar_v * 1000.0f);
        }
    }
    timer.markMeasureEnd();

#ifdef BOARD_LILYGO_T_DISPLAY_S2
    {
        float pwrMw = computeSolarPowerMw(readings, inaData, config.static_load_ohm);
        rtc_last_solar_v = readings.solar_v;
        rtc_last_power_mw = pwrMw;
        rtc_last_lipo_v = readings.lipo_v;

        // Record energy slot in Mode 0 on every wake (Mode 1/2/3 records from 10-min average below)
        if (config.power_mode == 0) {
            recordEnergySlot(pwrMw, isDaytimeSolarWindow() ? 120 : 600, true);
        }

        if ((config.power_mode >= 2 || isS2UsbPowered()) && !g_resetLog.survival_active) {
            s2Mgr.setBacklight(true);
            s2Mgr.renderPage(rtc_s2_page, rtc_last_solar_v, rtc_last_power_mw, rtc_last_lipo_v, getEnergy24hMwh(), config.power_mode);
        } else {
            s2Mgr.setBacklight(false);
        }
    }
#endif

    if (isVerbose) {
        Serial.printf("[Sensors] Local Temp:  %.1f °C (%d mV) [%s]\n",
                      readings.temp_c, readings.temp_mv, config.temp_source == 1 ? "Internal Sensor" : "External Pin");
        if (config.has_ina3221 && inaData.present) {
            Serial.printf("[Sensors] Solar Panel: %.2f V (%d mV) [INA3221 CH1]\n",
                          readings.solar_v, readings.solar_mv);
        } else if (config.enable_solar) {
            Serial.printf("[Sensors] Solar Panel: %.2f V (%d mV) [ADC Pin]\n",
                          readings.solar_v, readings.solar_mv);
        } else {
            Serial.println(F("[Sensors] Solar Panel: Disabled in configuration"));
        }
        if (config.enable_lipo) {
            Serial.printf("[Sensors] LiPo Battery:%.2f V (%d mV) [Factor x%.2f]\n",
                          readings.lipo_v, readings.lipo_mv, config.cal_lipo_factor);
        } else {
            Serial.println(F("[Sensors] LiPo Battery:Disabled in configuration"));
        }
        if (inaData.present) {
            Serial.printf("[INA3221] CH1 Solar:   %.3f V, %.2f mA, %.2f mW\n",
                          inaData.ch1_solar_v, inaData.ch1_solar_ma, inaData.ch1_solar_mw);
            Serial.printf("[INA3221] CH2 Battery: %.3f V, %.2f mA, %.2f mW\n",
                          inaData.ch2_bat_v, inaData.ch2_bat_ma, inaData.ch2_bat_mw);
            Serial.printf("[INA3221] CH3 Load:    %.3f V, %.2f mA, %.2f mW (Res: %.1f Ohm)\n",
                          inaData.ch3_load_v, inaData.ch3_load_ma, inaData.ch3_load_mw, inaData.ch3_load_res_ohm);
        } else if (config.has_ina3221) {
            Serial.println(F("[INA3221] Enabled in config, but no reading (not detected on I2C)"));
        }
        if (config.power_mode == 3) {
            Serial.printf("[Diag] Raw ADC: Temp=%d (%dmV), Solar=%d (%dmV), LiPo=%d (%dmV)\n",
                          readings.raw_pin_temp, readings.pin_temp_mv,
                          readings.raw_pin_solar, readings.pin_solar_mv,
                          readings.raw_pin_lipo, readings.pin_lipo_mv);
            Serial.printf("[Diag] Heap: free=%lu B (min=%lu B), RTC buf=%u/%d, TimeSync=%s (hr=%d), Uptime=%llu s\n",
                          (unsigned long)ESP.getFreeHeap(), (unsigned long)ESP.getMinFreeHeap(),
                          rtc_sample_count, MAX_RTC_SAMPLES,
                          rtc_time_synced ? "YES" : "NO", getLocalHour(),
                          (unsigned long long)getRtcUptimeSeconds());
        }
        Serial.printf("[Benchmark] Measure duration: %lu ms\n", (unsigned long)timer.getMeasureDuration());
    }

    // Check serial configuration commands
    checkSerialConfiguration();

    // Brownout / Low-Battery Survival Mode: avoid Wi-Fi TX bursts until VBAT >= 3.75V or solar >= 4.20V
    if (g_resetLog.survival_active) {
        bool canAttemptUpload = (!config.enable_lipo) || (readings.lipo_mv >= 3750) || (readings.solar_mv >= 4200);
        if (!canAttemptUpload) {
            float pwrMw = computeSolarPowerMw(readings, inaData, config.static_load_ohm);
            const uint32_t survSleepSec = 600;
            ResetLogger::pushSurvivalSample(g_resetLog, g_survivalLog,
                                            readings.solar_mv, readings.lipo_mv,
                                            readings.temp_c, pwrMw, survSleepSec);
            Serial.printf("[Survival] Battery low (%dmV < 3750mV, Sol: %dmV). Saved to Flash (%u/%d). Deep sleeping 10m...\n",
                          readings.lipo_mv, readings.solar_mv,
                          g_survivalLog.count, MAX_SURVIVAL_SAMPLES);
            timer.finalizeAndSaveForNextCycle();
#ifdef BOARD_LILYGO_T_DISPLAY_S2
            s2Mgr.setBacklight(false);
            s2Mgr.enableTouchWakeup(rtc_s2_touch_threshold);
#endif
            SleepManager::enterDeepSleep(survSleepSec);
            return;
        }
        Serial.printf("[Survival] Power recovered (Bat: %dmV, Sol: %dmV). Attempting upload (%u Flash samples)...\n",
                      readings.lipo_mv, readings.solar_mv, g_survivalLog.count);
    }

    // 2. Power Saving & Operating Mode Decision
    // ==========================================
    bool daytime = isDaytimeSolarWindow();

    // Category 1: Low Power Mode (Deep Sleep, 1h batch upload, 24h OTA)
    // Daytime (06:00-18:00): wakes every 2m (120s) for solar V/P, full sample every 10m (30 slots/hr)
    // Nighttime (18:00-06:00): wakes every 10m (600s) for full sample (6 slots/hr)
    if (config.power_mode == 0) {
        if (!isInitialCycle) {
            if (daytime) {
                if (rtc_mode0_slot < 29) {
                    if ((rtc_mode0_slot % 5) == 0) {
                        BufferedSample curSample = buildBufferedSample(timer.getBootCount(), readings, inaData, config.static_load_ohm);
                        pushRtcSample(curSample);
                    } else {
                        float curPowerMw = computeSolarPowerMw(readings, inaData, config.static_load_ohm);
                        BufferedSample solarSample = buildSolarOnlySample(timer.getBootCount(), readings.solar_mv, curPowerMw);
                        pushRtcSample(solarSample);
                    }
                    rtc_mode0_slot++;
                    Serial.printf("[Power] Low Power (Day): Slot #%d/30 recorded in RTC (%s). Entering DEEP SLEEP (2m)...\n",
                                  rtc_mode0_slot, ((rtc_mode0_slot - 1) % 5 == 0) ? "Full" : "Solar-only");
                    timer.finalizeAndSaveForNextCycle();
#ifdef BOARD_LILYGO_T_DISPLAY_S2
                    s2Mgr.setBacklight(false);
                    s2Mgr.enableTouchWakeup(rtc_s2_touch_threshold);
#endif
                    SleepManager::enterDeepSleep(120);
                    return;
                }
                rtc_mode0_slot = 0;
            } else {
                rtc_mode0_slot = 0;
                if (rtc_sample_count < 5) {
                    BufferedSample curSample = buildBufferedSample(timer.getBootCount(), readings, inaData, config.static_load_ohm);
                    pushRtcSample(curSample);
                    Serial.printf("[Power] Low Power (Night): Sample #%d/6 recorded in RTC buffer. Entering DEEP SLEEP (10m)...\n", rtc_sample_count);
                    timer.finalizeAndSaveForNextCycle();
#ifdef BOARD_LILYGO_T_DISPLAY_S2
                    s2Mgr.setBacklight(false);
                    s2Mgr.enableTouchWakeup(rtc_s2_touch_threshold);
#endif
                    SleepManager::enterDeepSleep(600);
                    return;
                }
            }
        }

        if (isInitialCycle) {
            rtc_mode0_slot = 0;
            Serial.println(F("[Power] Low Power: Initial reset cycle, transmitting immediate telemetry..."));
        } else {
            Serial.printf("[Power] Low Power: Initiating batch upload (%d buffered + current sample)...\n", rtc_sample_count);
        }
    }

    // Categories 2, 3, 4: Active (1), Verbose (2), Monitor (3)
    // 30-second measurements: 4 samples = 2-minute solar average (stored during 06:00-18:00),
    // 20 samples = 10-minute full average
    else {
        active_sample_count++;
        active_temp_sum += readings.temp_c;
        active_solar_sum += readings.solar_mv;
        active_lipo_sum += readings.lipo_mv;
        if (inaData.present) {
            active_ch1_v_sum += inaData.ch1_solar_v;
            active_ch1_ma_sum += inaData.ch1_solar_ma;
            active_ch1_mw_sum += inaData.ch1_solar_mw;
            active_ch2_v_sum += inaData.ch2_bat_v;
            active_ch2_ma_sum += inaData.ch2_bat_ma;
            active_ch2_mw_sum += inaData.ch2_bat_mw;
            active_ch3_v_sum += inaData.ch3_load_v;
            active_ch3_ma_sum += inaData.ch3_load_ma;
            active_ch3_mw_sum += inaData.ch3_load_mw;
            active_ch3_res_sum += inaData.ch3_load_res_ohm;
        }

        float curPowerMw = computeSolarPowerMw(readings, inaData, config.static_load_ohm);
        solar_2m_count++;
        solar_2m_mv_sum += readings.solar_mv;
        solar_2m_mw_sum += curPowerMw;

        if (solar_2m_count >= 4) {
            int avgSolarMv = solar_2m_mv_sum / solar_2m_count;
            float avgPowerMw = solar_2m_mw_sum / (float)solar_2m_count;
            solar_2m_count = 0;
            solar_2m_mv_sum = 0;
            solar_2m_mw_sum = 0.0f;

            if (daytime && active_sample_count < 20 && !isInitialCycle) {
                BufferedSample solarSample = buildSolarOnlySample(timer.getBootCount(), avgSolarMv, avgPowerMw);
                pushRtcSample(solarSample);
                if (config.power_mode == 2 || config.power_mode == 3) {
                    Serial.printf("[Power] %s: 2-min solar average buffered (Sol: %dmV, Pwr: %.1fmW)\n",
                                  (config.power_mode == 3) ? "Monitor" : "Verbose", avgSolarMv, avgPowerMw);
                }
            }
        }

        // If fewer than 20 samples (10 minutes not reached) and not initial cycle or survival recovery, return to Light Sleep
        if (active_sample_count < 20 && !isInitialCycle && !g_resetLog.survival_active) {
            uint32_t secsLeft = (uint32_t)(20 - active_sample_count) * 30U;
            if (config.power_mode == 2 || config.power_mode == 3) {
                Serial.printf("[Power] %s: Sample #%d/20 recorded (Temp: %.1fC, Sol: %dmV, Bat: %dmV, Pwr: %.1fmW, %us left). %s\n",
                              (config.power_mode == 3) ? "Monitor" : "Verbose",
                              active_sample_count, readings.temp_c, readings.solar_mv, readings.lipo_mv, curPowerMw,
                              (unsigned)secsLeft,
                              (config.power_mode == 3) ? "Waiting 30s (USB active)..." : "Sleeping 30s...");
            } else {
                Serial.printf("[Mode 1] #%d/20 | T=%.1fC Sol=%.2fV Bat=%.3fV P=%.1fmW | wake=%lums | %us to upload\n",
                              active_sample_count, readings.temp_c, readings.solar_v, readings.lipo_v, curPowerMw,
                              (unsigned long)timer.getTotalActiveDuration(), (unsigned)secsLeft);
            }
            timer.finalizeAndSaveForNextCycle();
            waitLightSleepOrMonitor(30);
            return;
        }

        // 20 samples reached (or initial reset cycle): calculate 10-minute average
        if (isInitialCycle) {
            Serial.println(F("[Power] Post-reset initial cycle: Submitting current telemetry immediately..."));
        } else {
            Serial.printf("[Power] %s: 10-minute average computed (%d samples). Initiating telemetry upload...\n",
                          modeStr, active_sample_count);
        }

        readings.temp_c = active_temp_sum / (float)active_sample_count;
        readings.temp_mv = static_cast<int>(readings.temp_c * 10.0f);
        readings.solar_mv = active_solar_sum / active_sample_count;
        readings.solar_v = readings.solar_mv / 1000.0f;
        readings.lipo_mv = active_lipo_sum / active_sample_count;
        readings.lipo_v = readings.lipo_mv / 1000.0f;

        if (inaData.present) {
            inaData.ch1_solar_v = active_ch1_v_sum / (float)active_sample_count;
            inaData.ch1_solar_ma = active_ch1_ma_sum / (float)active_sample_count;
            inaData.ch1_solar_mw = active_ch1_mw_sum / (float)active_sample_count;
            inaData.ch2_bat_v = active_ch2_v_sum / (float)active_sample_count;
            inaData.ch2_bat_ma = active_ch2_ma_sum / (float)active_sample_count;
            inaData.ch2_bat_mw = active_ch2_mw_sum / (float)active_sample_count;
            inaData.ch3_load_v = active_ch3_v_sum / (float)active_sample_count;
            inaData.ch3_load_ma = active_ch3_ma_sum / (float)active_sample_count;
            inaData.ch3_load_mw = active_ch3_mw_sum / (float)active_sample_count;
            inaData.ch3_load_res_ohm = active_ch3_res_sum / (float)active_sample_count;
            if (config.power_mode == 3 && !isInitialCycle) {
                Serial.printf("[INA3221 10m Avg] CH1 Solar: %.3f V, %.2f mA, %.2f mW | CH2 Bat: %.3f V, %.2f mA, %.2f mW | CH3 Load: %.3f V, %.2f mA, %.2f mW (%.1f Ohm)\n",
                              inaData.ch1_solar_v, inaData.ch1_solar_ma, inaData.ch1_solar_mw,
                              inaData.ch2_bat_v, inaData.ch2_bat_ma, inaData.ch2_bat_mw,
                              inaData.ch3_load_v, inaData.ch3_load_ma, inaData.ch3_load_mw, inaData.ch3_load_res_ohm);
            }
        }

        // Reset accumulators
        active_sample_count = 0;
        active_temp_sum = 0.0f;
        active_solar_sum = 0;
        active_lipo_sum = 0;
        active_ch1_v_sum = 0.0f;
        active_ch1_ma_sum = 0.0f;
        active_ch1_mw_sum = 0.0f;
        active_ch2_v_sum = 0.0f;
        active_ch2_ma_sum = 0.0f;
        active_ch2_mw_sum = 0.0f;
        active_ch3_v_sum = 0.0f;
        active_ch3_ma_sum = 0.0f;
        active_ch3_mw_sum = 0.0f;
        active_ch3_res_sum = 0.0f;
        solar_2m_count = 0;
        solar_2m_mv_sum = 0;
        solar_2m_mw_sum = 0.0f;
    }

    // Category 4 (Monitor Mode): Run Wi-Fi Channel Occupancy & BLE Scan
    MonitorMetrics monitorMetrics;
    memset(&monitorMetrics, 0, sizeof(monitorMetrics));
    if (config.power_mode == 3) {
        monitorMetrics = MonitorManager::performScan(13);
    }

    // Persist completed 10-minute interval to NVS Flash BEFORE Wi-Fi/upload so it survives RST or brownout
    bool savedCurrentToNvs = false;
    if (!isInitialCycle && !g_resetLog.survival_active) {
        float pwrMw = computeSolarPowerMw(readings, inaData, config.static_load_ohm);
#ifdef BOARD_LILYGO_T_DISPLAY_S2
        if (config.power_mode != 0) {
            recordEnergySlot(pwrMw, 600, true);
        }
#endif
        ResetLogger::pushSurvivalSample(g_resetLog, g_survivalLog,
                                        readings.solar_mv, readings.lipo_mv,
                                        readings.temp_c, pwrMw, 0);
        savedCurrentToNvs = true;
    }

    // 3. Wi-Fi Connection Phase
    bool online = connectToWiFi();
    bool uploadOk = false;

    if (online) {
        // Zero-Trust Provisioning
        if (!configMgr.hasDeviceToken()) {
            Serial.println(F("[Auth] No device token in NVS. Initiating station registration..."));
            if (strlen(config.master_phrase) > 0) {
                String newToken;
                bool ok = ApiClient::registerStation(config.worker_url, config.station_id,
                                                    config.location, config.master_phrase,
                                                    config.is_canary, newToken);
                if (ok && newToken.length() > 0) {
                    configMgr.saveDeviceToken(newToken);
                    configMgr.eraseMasterPhrase(config);
                }
            } else {
                Serial.println(F("[Auth] WARNING: MASTER_PHRASE is empty. Set it via portal or serial."));
            }
        }

        // Telemetry Upload
        if (configMgr.hasDeviceToken()) {
            String token = configMgr.getDeviceToken();
            uint8_t olderNvsCount = savedCurrentToNvs
                ? (g_survivalLog.count > 0 ? (uint8_t)(g_survivalLog.count - 1) : 0)
                : g_survivalLog.count;
            uint8_t maxNvsToSend = (olderNvsCount < 3) ? olderNvsCount : 3;
            uint8_t nvsSent = 0;

            uploadOk = ApiClient::uploadTelemetry(
                config.worker_url, token, config, readings, inaData, timer,
                (rtc_sample_count > 0) ? rtc_samples : nullptr,
                rtc_sample_count,
                (config.power_mode == 3) ? &monitorMetrics : nullptr,
                rtc_sample_head, MAX_RTC_SAMPLES,
                &g_resetLog,
                &g_survivalLog,
                maxNvsToSend,
                &nvsSent
            );

            if (uploadOk) {
                clearRtcSamples();
                if (savedCurrentToNvs) {
                    ResetLogger::popNewestSurvivalSample(g_survivalLog);
                }
                if (nvsSent > 0) {
                    ResetLogger::popSurvivalSamples(g_survivalLog, nvsSent);
                }
                if (g_survivalLog.count > 0) {
                    Serial.printf("[NVS-Drain] Draining %u remaining buffered samples from Flash...\n", g_survivalLog.count);
                    ApiClient::drainNvsSamples(config.worker_url, token, config, g_survivalLog);
                }
                if (g_resetLog.survival_active) {
                    ResetLogger::setSurvivalActive(g_resetLog, false);
                    Serial.println(F("[Survival] Recovery upload succeeded; exiting brownout survival mode."));
                }
            }

            // OTA Check: Immediately after reset, daily in Low Power (every 24 uploads = 24h), hourly in Active/Verbose/Monitor (every 6 uploads = 60m)
            rtc_upload_count++;
            bool doOta = isInitialCycle ||
                (config.power_mode == 0
                    ? ((rtc_upload_count % 24) == 1)
                    : ((rtc_upload_count % 6) == 1));

            if (doOta) {
                Serial.printf("[OTA] Checking for firmware update (Upload #%d, Initial: %d)...\n",
                              rtc_upload_count, isInitialCycle ? 1 : 0);
                OtaManager::checkForUpdate(config, configMgr, FIRMWARE_VERSION);
            }
        } else {
            Serial.println(F("[Auth] Station not registered yet, skipping telemetry upload"));
        }
    }

    // Preserve unsent measurement if offline or upload failed
    if (!uploadOk) {
        if (g_resetLog.survival_active) {
            float pwrMw = computeSolarPowerMw(readings, inaData, config.static_load_ohm);
            const uint32_t survSleepSec = 600;
            ResetLogger::pushSurvivalSample(g_resetLog, g_survivalLog,
                                            readings.solar_mv, readings.lipo_mv,
                                            readings.temp_c, pwrMw, survSleepSec);
            Serial.printf("[Survival] Upload failed; sample saved to Flash (%u/%d). Deep sleeping 10m...\n",
                          g_survivalLog.count, MAX_SURVIVAL_SAMPLES);
            timer.finalizeAndSaveForNextCycle();
#ifdef BOARD_LILYGO_T_DISPLAY_S2
            s2Mgr.setBacklight(false);
            s2Mgr.enableTouchWakeup(rtc_s2_touch_threshold);
#endif
            SleepManager::enterDeepSleep(survSleepSec);
            return;
        }
        if (savedCurrentToNvs) {
            Serial.printf("[Buffer] Upload not completed; sample retained in NVS Flash (%u/%d slots used)\n",
                          g_survivalLog.count, MAX_SURVIVAL_SAMPLES);
        } else {
            BufferedSample failedSample = buildBufferedSample(timer.getBootCount(), readings, inaData, config.static_load_ohm);
            pushRtcSample(failedSample);
            Serial.printf("[Buffer] Upload not completed; sample retained in RTC rotating buffer (%d/%d slots used)\n",
                          rtc_sample_count, MAX_RTC_SAMPLES);
        }
    }

    timer.finalizeAndSaveForNextCycle();

    // 4. Enter Sleep (or active wait in Mode 3 Monitor)
    if (config.power_mode == 0) {
#ifdef BOARD_LILYGO_T_DISPLAY_S2
        s2Mgr.setBacklight(false);
        s2Mgr.enableTouchWakeup(rtc_s2_touch_threshold);
#endif
        uint32_t sleepSec = isDaytimeSolarWindow() ? 120 : 600;
        Serial.printf("[Power] Entering DEEP SLEEP for %u seconds...\n", (unsigned)sleepSec);
        SleepManager::enterDeepSleep(sleepSec);
    } else {
        waitLightSleepOrMonitor(30);
    }
}

void loop() {
    runCycle();
}
