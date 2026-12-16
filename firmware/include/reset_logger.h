#pragma once

#include <Arduino.h>
#include <Preferences.h>
#include <esp_system.h>
#include "cycle_timer.h"

#define RESET_NVS_NAMESPACE  "solar_rst"
#define RESET_NVS_KEY        "rst_log"
#define SURVIVAL_NVS_KEY     "surv_log"
#define ENERGY_NVS_KEY       "eng24h"
#define MAX_RESET_HISTORY    16
#define MAX_SURVIVAL_SAMPLES 48
#define ENERGY_24H_SLOTS     144

extern RTC_DATA_ATTR int64_t rtc_tz_offset_s;

struct ResetEvent {
    int64_t epoch_s;      // UTC epoch (from RTC if synced, else last NVS-persisted epoch)
    uint32_t boot_count;  // rtc_boot_count at boot (0 if RTC was wiped)
    uint8_t reason;       // esp_reset_reason_t
    uint8_t time_valid;   // 1 = RTC time was valid, 2 = NVS fallback epoch, 0 = unknown
    uint16_t reserved;
};

struct ResetLogState {
    uint32_t magic;
    uint32_t total_resets;
    uint32_t brownout_count;
    uint32_t panic_wdt_count;
    int64_t last_known_epoch_s;
    uint8_t head;
    uint8_t count;
    uint8_t survival_active; // 1 = recovering from brownout (Deep Sleep + Flash buffer until VBAT recovers)
    uint8_t reserved;
    ResetEvent events[MAX_RESET_HISTORY];
};

struct SurvivalSample {
    int64_t epoch_s;
    uint32_t uptime_s;
    int32_t solar_mv;
    int32_t lipo_mv;
    float temp_c;
    float power_mw;
    uint8_t time_valid;   // 1 = RTC, 2 = NVS-estimated, 0 = none
    uint8_t reserved[3];
};

struct SurvivalLogState {
    uint32_t magic;
    uint8_t head;
    uint8_t count;
    uint16_t reserved;
    SurvivalSample samples[MAX_SURVIVAL_SAMPLES];
};

struct Energy24hState {
    uint32_t magic;
    uint8_t head;
    uint8_t reserved[3];
    uint16_t slots_tenth_mwh[ENERGY_24H_SLOTS]; // 144 x 10-min slots in 0.1 mWh units (max 6553.5 mWh/slot)
};

class ResetLogger {
public:
    static const uint32_t MAGIC = 0x52535432;      // "RST2"
    static const uint32_t SURV_MAGIC = 0x53555231; // "SUR1"
    static const uint32_t ENG_MAGIC = 0x454E4731;  // "ENG1"

    static bool loadEnergy24h(Energy24hState &eng) {
        Preferences prefs;
        if (!prefs.begin(RESET_NVS_NAMESPACE, true)) {
            memset(&eng, 0, sizeof(eng));
            eng.magic = ENG_MAGIC;
            return false;
        }
        size_t len = prefs.getBytesLength(ENERGY_NVS_KEY);
        if (len != sizeof(Energy24hState)) {
            prefs.end();
            memset(&eng, 0, sizeof(eng));
            eng.magic = ENG_MAGIC;
            return false;
        }
        prefs.getBytes(ENERGY_NVS_KEY, &eng, sizeof(Energy24hState));
        prefs.end();
        if (eng.magic != ENG_MAGIC) {
            memset(&eng, 0, sizeof(eng));
            eng.magic = ENG_MAGIC;
            return false;
        }
        return true;
    }

    static void saveEnergy24h(const Energy24hState &eng) {
        Preferences prefs;
        if (prefs.begin(RESET_NVS_NAMESPACE, false)) {
            prefs.putBytes(ENERGY_NVS_KEY, &eng, sizeof(Energy24hState));
            prefs.end();
        }
    }

    static const char* reasonToString(esp_reset_reason_t r) {
        switch (r) {
            case ESP_RST_POWERON:   return "POWERON";
            case ESP_RST_EXT:       return "EXT_RST";
            case ESP_RST_SW:        return "SW_RESET";
            case ESP_RST_PANIC:     return "PANIC";
            case ESP_RST_INT_WDT:   return "INT_WDT";
            case ESP_RST_TASK_WDT:  return "TASK_WDT";
            case ESP_RST_WDT:       return "WDT";
            case ESP_RST_DEEPSLEEP: return "DEEPSLEEP";
            case ESP_RST_BROWNOUT:  return "BROWNOUT";
            case ESP_RST_SDIO:      return "SDIO";
            default:                return "UNKNOWN";
        }
    }

    static bool loadState(ResetLogState &state) {
        Preferences prefs;
        if (!prefs.begin(RESET_NVS_NAMESPACE, true)) {
            memset(&state, 0, sizeof(state));
            state.magic = MAGIC;
            return false;
        }
        size_t len = prefs.getBytesLength(RESET_NVS_KEY);
        if (len != sizeof(ResetLogState)) {
            prefs.end();
            memset(&state, 0, sizeof(state));
            state.magic = MAGIC;
            return false;
        }
        prefs.getBytes(RESET_NVS_KEY, &state, sizeof(ResetLogState));
        prefs.end();
        if (state.magic != MAGIC) {
            memset(&state, 0, sizeof(state));
            state.magic = MAGIC;
            return false;
        }
        return true;
    }

    static void saveState(const ResetLogState &state) {
        Preferences prefs;
        if (prefs.begin(RESET_NVS_NAMESPACE, false)) {
            prefs.putBytes(RESET_NVS_KEY, &state, sizeof(ResetLogState));
            prefs.end();
        }
    }

    static bool loadSurvivalState(SurvivalLogState &surv) {
        Preferences prefs;
        if (!prefs.begin(RESET_NVS_NAMESPACE, true)) {
            memset(&surv, 0, sizeof(surv));
            surv.magic = SURV_MAGIC;
            return false;
        }
        size_t len = prefs.getBytesLength(SURVIVAL_NVS_KEY);
        if (len != sizeof(SurvivalLogState)) {
            prefs.end();
            memset(&surv, 0, sizeof(surv));
            surv.magic = SURV_MAGIC;
            return false;
        }
        prefs.getBytes(SURVIVAL_NVS_KEY, &surv, sizeof(SurvivalLogState));
        prefs.end();
        if (surv.magic != SURV_MAGIC) {
            memset(&surv, 0, sizeof(surv));
            surv.magic = SURV_MAGIC;
            return false;
        }
        return true;
    }

    static void saveSurvivalState(const SurvivalLogState &surv) {
        Preferences prefs;
        if (prefs.begin(RESET_NVS_NAMESPACE, false)) {
            prefs.putBytes(SURVIVAL_NVS_KEY, &surv, sizeof(SurvivalLogState));
            prefs.end();
        }
    }

    static void clearSurvivalState(SurvivalLogState &surv) {
        memset(&surv, 0, sizeof(surv));
        surv.magic = SURV_MAGIC;
        saveSurvivalState(surv);
    }

    // Pop the oldest 'n' samples from the NVS survival ring buffer after HTTP 200
    static void popSurvivalSamples(SurvivalLogState &surv, uint8_t n) {
        if (n == 0 || surv.count == 0) return;
        if (n >= surv.count) {
            clearSurvivalState(surv);
            return;
        }
        surv.count -= n;
        saveSurvivalState(surv);
    }

    // Pop the newest 1 sample (used when current reading was pre-saved before Wi-Fi and just accepted)
    static void popNewestSurvivalSample(SurvivalLogState &surv) {
        if (surv.count == 0) return;
        surv.head = (uint8_t)((surv.head + MAX_SURVIVAL_SAMPLES - 1) % MAX_SURVIVAL_SAMPLES);
        surv.count--;
        saveSurvivalState(surv);
    }

    // Best-effort UTC epoch: exact RTC if synced, else NVS last_known_epoch_s + uptime
    static int64_t getBestUtcEpoch(const ResetLogState &state, uint8_t &outTimeValid) {
        if (rtc_time_synced) {
            outTimeValid = 1;
            return (int64_t)getRtcUptimeSeconds() + rtc_time_offset_s - rtc_tz_offset_s;
        }
        if (state.last_known_epoch_s > 0) {
            outTimeValid = 2;
            return state.last_known_epoch_s + (int64_t)getRtcUptimeSeconds();
        }
        outTimeValid = 0;
        return 0;
    }

    // Call early in setup() BEFORE Wi-Fi/upload. Ignores normal Deep Sleep wakes.
    static esp_reset_reason_t recordBootReset(ResetLogState &outState) {
        esp_reset_reason_t reason = esp_reset_reason();
        loadState(outState);

        if (reason == ESP_RST_DEEPSLEEP) {
            return reason;
        }

        outState.total_resets++;
        if (reason == ESP_RST_BROWNOUT) {
            outState.brownout_count++;
            outState.survival_active = 1;
        } else if (reason == ESP_RST_PANIC || reason == ESP_RST_INT_WDT ||
                   reason == ESP_RST_TASK_WDT || reason == ESP_RST_WDT) {
            outState.panic_wdt_count++;
        }

        ResetEvent ev;
        memset(&ev, 0, sizeof(ev));
        ev.reason = (uint8_t)reason;
        ev.boot_count = (uint32_t)rtc_boot_count;
        ev.epoch_s = getBestUtcEpoch(outState, ev.time_valid);

        outState.events[outState.head] = ev;
        outState.head = (outState.head + 1) % MAX_RESET_HISTORY;
        if (outState.count < MAX_RESET_HISTORY) {
            outState.count++;
        }

        saveState(outState);
        return reason;
    }

    // Store a measurement into the Flash survival ring buffer and advance NVS clock estimate
    static void pushSurvivalSample(ResetLogState &state, SurvivalLogState &surv,
                                   int32_t solarMv, int32_t lipoMv, float tempC, float powerMw,
                                   uint32_t nextSleepSec) {
        SurvivalSample s;
        memset(&s, 0, sizeof(s));
        s.epoch_s = getBestUtcEpoch(state, s.time_valid);
        s.uptime_s = (uint32_t)getRtcUptimeSeconds();
        s.solar_mv = solarMv;
        s.lipo_mv = lipoMv;
        s.temp_c = tempC;
        s.power_mw = powerMw;

        surv.samples[surv.head] = s;
        surv.head = (surv.head + 1) % MAX_SURVIVAL_SAMPLES;
        if (surv.count < MAX_SURVIVAL_SAMPLES) {
            surv.count++;
        }
        saveSurvivalState(surv);

        if (!rtc_time_synced && state.last_known_epoch_s > 0 && nextSleepSec > 0) {
            state.last_known_epoch_s += (int64_t)nextSleepSec;
            saveState(state);
        }
    }

    static void setSurvivalActive(ResetLogState &state, bool active) {
        uint8_t val = active ? 1 : 0;
        if (state.survival_active != val) {
            state.survival_active = val;
            saveState(state);
        }
    }

    // Persist last synced UTC epoch to NVS occasionally so brownouts still have an approximate timestamp
    static void updateLastKnownEpoch(ResetLogState &state, int64_t utcEpochS) {
        if (utcEpochS <= 0) return;
        if (utcEpochS - state.last_known_epoch_s >= 1800 || state.last_known_epoch_s == 0) {
            state.last_known_epoch_s = utcEpochS;
            saveState(state);
        }
    }

    static void printHistory(const ResetLogState &state, const SurvivalLogState &surv) {
        Serial.printf("[ResetLog] Total=%lu, Brownouts=%lu, Panic/WDT=%lu, Survival=%s, RstBuf=%u/%d, SurvBuf=%u/%d\n",
                      (unsigned long)state.total_resets,
                      (unsigned long)state.brownout_count,
                      (unsigned long)state.panic_wdt_count,
                      state.survival_active ? "ACTIVE" : "OFF",
                      state.count, MAX_RESET_HISTORY,
                      surv.count, MAX_SURVIVAL_SAMPLES);
        if (state.count > 0) {
            uint8_t startIdx = (uint8_t)((state.head + MAX_RESET_HISTORY - state.count) % MAX_RESET_HISTORY);
            for (uint8_t i = 0; i < state.count; i++) {
                uint8_t idx = (uint8_t)((startIdx + i) % MAX_RESET_HISTORY);
                const ResetEvent &ev = state.events[idx];
                const char *tSrc = (ev.time_valid == 1) ? "RTC" : (ev.time_valid == 2 ? "NVS" : "NONE");
                Serial.printf("  Rst#%u: %-9s | epoch=%lld (%s) | boot=%lu\n",
                              (unsigned)(i + 1),
                              reasonToString((esp_reset_reason_t)ev.reason),
                              (long long)ev.epoch_s, tSrc,
                              (unsigned long)ev.boot_count);
            }
        }
        if (surv.count > 0) {
            uint8_t startIdx = (uint8_t)((surv.head + MAX_SURVIVAL_SAMPLES - surv.count) % MAX_SURVIVAL_SAMPLES);
            for (uint8_t i = 0; i < surv.count; i++) {
                uint8_t idx = (uint8_t)((startIdx + i) % MAX_SURVIVAL_SAMPLES);
                const SurvivalSample &s = surv.samples[idx];
                const char *tSrc = (s.time_valid == 1) ? "RTC" : (s.time_valid == 2 ? "NVS" : "NONE");
                Serial.printf("  Surv#%u: epoch=%lld (%s) | Sol=%ldmV Bat=%ldmV T=%.1fC P=%.1fmW\n",
                              (unsigned)(i + 1), (long long)s.epoch_s, tSrc,
                              (long)s.solar_mv, (long)s.lipo_mv, s.temp_c, s.power_mw);
            }
        }
    }
};
