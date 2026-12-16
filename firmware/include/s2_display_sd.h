#pragma once

#ifdef BOARD_LILYGO_T_DISPLAY_S2

#include <Arduino.h>
#include <SPI.h>
#include <SD.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ST7789.h>
#include <esp_sleep.h>
#include <driver/rtc_io.h>

// LilyGO T-Display ESP32-S2 v1.1 (TTGO T8 ESP32-S2 v1.1) Hardware Pins
#define S2_PIN_POWER_ON  14   // Peripheral power rail (HIGH = enables TFT & TF card on battery)
#define S2_TFT_BL        33   // LCD Backlight
#define S2_TFT_CS        34
#define S2_TFT_MOSI      35
#define S2_TFT_SCLK      36
#define S2_TFT_DC        37
#define S2_TFT_RST       38

#define S2_SD_CS         10
#define S2_SD_MOSI       11
#define S2_SD_SCK        12
#define S2_SD_MISO       13

// Capacitive Touch Pins for testing (GPIO 7 primary wakeup, plus 1, 2, 3, 8) and onboard BOOT button (GPIO 0)
#define S2_TOUCH_PIN     7
#define S2_BTN_PIN       0

static const uint8_t S2_TEST_TOUCH_PINS[] = { 1, 2, 3, 7, 8 };
static const uint8_t S2_TEST_TOUCH_COUNT = sizeof(S2_TEST_TOUCH_PINS) / sizeof(S2_TEST_TOUCH_PINS[0]);

enum S2DisplayPage : uint8_t {
    S2_PAGE_SOLAR_V = 0,
    S2_PAGE_SOLAR_P = 1,
    S2_PAGE_LIPO_V  = 2,
    S2_PAGE_ENERGY  = 3,
    S2_PAGE_COUNT   = 4
};

class S2DisplaySdManager {
private:
    SPIClass _tftSpi{FSPI};
    SPIClass _sdSpi{HSPI};
    Adafruit_ST7789 _tft{&_tftSpi, S2_TFT_CS, S2_TFT_DC, S2_TFT_RST};
    bool _tftInitialized = false;
    bool _displayActive = false;

public:
    void enablePeripheralPower() {
        pinMode(S2_PIN_POWER_ON, OUTPUT);
        digitalWrite(S2_PIN_POWER_ON, HIGH);
        delay(20);
    }

    void initDisplay(bool turnOnBacklight) {
        enablePeripheralPower();
        pinMode(S2_TFT_BL, OUTPUT);
        digitalWrite(S2_TFT_BL, LOW);

        _tftSpi.begin(S2_TFT_SCLK, -1, S2_TFT_MOSI, S2_TFT_CS);
        _tft.init(135, 240);
        _tft.setRotation(1); // 240x135 landscape
        _tft.fillScreen(ST77XX_BLACK);
        _tftInitialized = true;

        setBacklight(turnOnBacklight);
    }

    void setBacklight(bool on) {
        pinMode(S2_TFT_BL, OUTPUT);
        digitalWrite(S2_TFT_BL, on ? HIGH : LOW);
        _displayActive = on;
    }

    bool isDisplayActive() const {
        return _displayActive;
    }

    void renderPage(uint8_t page, float solarV, float powerMw, float lipoV, float energy24hMwh, uint8_t powerMode) {
        if (!_tftInitialized) return;

        _tft.fillScreen(ST77XX_BLACK);

        // Header bar
        _tft.fillRect(0, 0, 240, 24, 0x18E3); // Dark slate
        _tft.setTextSize(1);
        _tft.setTextColor(ST77XX_CYAN);
        _tft.setCursor(6, 8);
        _tft.printf("SOLAR S2  M%u", powerMode);

        // Page indicator dots
        for (uint8_t i = 0; i < S2_PAGE_COUNT; i++) {
            uint16_t col = (i == page) ? ST77XX_YELLOW : 0x528A;
            _tft.fillCircle(196 + i * 11, 12, 3, col);
        }

        // Page title
        _tft.setTextSize(2);
        _tft.setCursor(10, 36);
        switch (page % S2_PAGE_COUNT) {
            case S2_PAGE_SOLAR_V:
                _tft.setTextColor(ST77XX_YELLOW);
                _tft.print("Solar Voltage");
                _tft.setTextSize(3);
                _tft.setTextColor(ST77XX_WHITE);
                _tft.setCursor(10, 70);
                _tft.printf("%.2f V", solarV);
                break;

            case S2_PAGE_SOLAR_P:
                _tft.setTextColor(ST77XX_ORANGE);
                _tft.print("Solar Power");
                _tft.setTextSize(3);
                _tft.setTextColor(ST77XX_WHITE);
                _tft.setCursor(10, 70);
                if (powerMw >= 1000.0f) {
                    _tft.printf("%.2f W", powerMw / 1000.0f);
                } else {
                    _tft.printf("%.1f mW", powerMw);
                }
                break;

            case S2_PAGE_LIPO_V:
                _tft.setTextColor(ST77XX_GREEN);
                _tft.print("LiPo Voltage");
                _tft.setTextSize(3);
                _tft.setTextColor(ST77XX_WHITE);
                _tft.setCursor(10, 70);
                _tft.printf("%.3f V", lipoV);
                break;

            case S2_PAGE_ENERGY:
                _tft.setTextColor(ST77XX_CYAN);
                _tft.print("Energy (24h)");
                _tft.setTextSize(3);
                _tft.setTextColor(ST77XX_WHITE);
                _tft.setCursor(10, 70);
                if (energy24hMwh >= 1000.0f) {
                    _tft.printf("%.2f Wh", energy24hMwh / 1000.0f);
                } else {
                    _tft.printf("%.1f mWh", energy24hMwh);
                }
                break;
        }

        // Footer hint
        _tft.setTextSize(1);
        _tft.setTextColor(0x8410);
        _tft.setCursor(10, 118);
        _tft.printf("Touch GPIO%d: next view", S2_TOUCH_PIN);
    }

    void printPageToSerial(uint8_t page, float solarV, float powerMw, float lipoV, float energy24hMwh, uint8_t powerMode) {
        const char *pageNames[] = { "Solar Voltage", "Solar Power", "LiPo Voltage", "Energy (24h)" };
        uint8_t idx = page % S2_PAGE_COUNT;
        Serial.printf("[Display] Page %u/%u (%s) | M%u | Sol=%.2fV P=%.1fmW Bat=%.3fV E24h=%.1fmWh\n",
                      (unsigned)(idx + 1), (unsigned)S2_PAGE_COUNT, pageNames[idx],
                      powerMode, solarV, powerMw, lipoV, energy24hMwh);
    }

    void renderPortalInfo(const char *apSsid, const char *apPass, const char *apIp = "192.168.4.1") {
        if (!_tftInitialized) return;
        setBacklight(true);
        _tft.fillScreen(ST77XX_BLACK);

        _tft.fillRect(0, 0, 240, 24, 0x03EF); // Teal header
        _tft.setTextSize(1);
        _tft.setTextColor(ST77XX_WHITE);
        _tft.setCursor(8, 8);
        _tft.print("SETUP PORTAL (SOFT-AP)");

        _tft.setTextSize(1);
        _tft.setTextColor(0x8410);
        _tft.setCursor(10, 34);
        _tft.print("Wi-Fi SSID:");
        _tft.setTextSize(2);
        _tft.setTextColor(ST77XX_YELLOW);
        _tft.setCursor(10, 46);
        _tft.print(apSsid);

        _tft.setTextSize(1);
        _tft.setTextColor(0x8410);
        _tft.setCursor(10, 72);
        _tft.print("Password:");
        _tft.setTextSize(2);
        _tft.setTextColor(ST77XX_GREEN);
        _tft.setCursor(10, 84);
        _tft.print(apPass);

        _tft.setTextSize(1);
        _tft.setTextColor(ST77XX_CYAN);
        _tft.setCursor(10, 114);
        _tft.printf("Open http://%s", apIp);
    }

    void renderBootInfo(const char *fwVersion, const char *boardName, const char *stationId, uint8_t powerMode) {
        if (!_tftInitialized) return;
        setBacklight(true);
        _tft.fillScreen(ST77XX_BLACK);

        _tft.fillRect(0, 0, 240, 24, 0x18E3); // Dark slate header
        _tft.setTextSize(1);
        _tft.setTextColor(ST77XX_CYAN);
        _tft.setCursor(8, 8);
        _tft.print("SOLAR TELEMETRY MONITOR");

        _tft.setTextSize(2);
        _tft.setTextColor(ST77XX_YELLOW);
        _tft.setCursor(10, 32);
        _tft.printf("v%s (%s)", fwVersion, boardName);

        _tft.setTextSize(1);
        _tft.setTextColor(ST77XX_WHITE);
        _tft.setCursor(10, 58);
        _tft.print("github.com/kreier/solar");

        _tft.setTextColor(ST77XX_GREEN);
        _tft.setCursor(10, 78);
        _tft.printf("Station: %s", stationId);

        _tft.setTextColor(0x8410);
        _tft.setCursor(10, 96);
        _tft.printf("Mode: %u | solar.kreier.workers.dev", powerMode);

        _tft.setTextColor(ST77XX_CYAN);
        _tft.setCursor(10, 116);
        _tft.print("Booting & syncing telemetry...");
    }

    // Calibrate capacitive touch baseline on all test pins (GPIO 1, 2, 3, 7, 8)
    uint32_t calibrateTouchThreshold(uint32_t thresholdsOut[5] = nullptr) {
        pinMode(S2_BTN_PIN, INPUT_PULLUP);
        // Dummy read + short settle delay so touch FSM is ready after SW_RESET / OTA
        (void)touchRead(S2_TOUCH_PIN);
        delay(20);

        uint32_t primaryThresh = 0;
        Serial.print(F("[Touch] Baselines:"));
        for (uint8_t p = 0; p < S2_TEST_TOUCH_COUNT; p++) {
            uint8_t pin = S2_TEST_TOUCH_PINS[p];
            uint32_t sum = 0;
            for (int i = 0; i < 8; i++) {
                sum += touchRead(pin);
                delay(4);
            }
            uint32_t baseline = sum / 8;
            // Guard against invalid 0 readings right after SW_RESET (real S2 baseline is > 100,000)
            uint32_t thresh = 0;
            if (baseline >= 10000) {
                uint32_t delta = max((uint32_t)5000, baseline / 4); // +25% margin to prevent USB->battery drift false wakes
                thresh = baseline + delta;
            }
            if (thresholdsOut) thresholdsOut[p] = thresh;
            if (pin == S2_TOUCH_PIN) primaryThresh = thresh;
            Serial.printf(" GPIO%u=%lu(>%lu)", pin, (unsigned long)baseline, (unsigned long)thresh);
        }
        Serial.println();
        return primaryThresh;
    }

    bool isTouchActive(uint32_t primaryThreshold, const uint32_t thresholds[5] = nullptr) {
        if (digitalRead(S2_BTN_PIN) == LOW) {
            return true;
        }
        for (uint8_t p = 0; p < S2_TEST_TOUCH_COUNT; p++) {
            uint8_t pin = S2_TEST_TOUCH_PINS[p];
            uint32_t thresh = thresholds ? thresholds[p] : (pin == S2_TOUCH_PIN ? primaryThreshold : 0);
            if (thresh >= 10000) {
                uint32_t val = touchRead(pin);
                if (val > thresh) {
                    return true;
                }
            }
        }
        return false;
    }

    void enableTouchWakeup(uint32_t threshold) {
        pinMode(S2_BTN_PIN, INPUT_PULLUP);
        if (threshold >= 10000) {
            touchSleepWakeUpEnable(S2_TOUCH_PIN, threshold);
        }
        // Keep GPIO0 pulled up in the RTC domain during Deep Sleep so EXT0 doesn't float LOW
        rtc_gpio_init((gpio_num_t)S2_BTN_PIN);
        rtc_gpio_set_direction((gpio_num_t)S2_BTN_PIN, RTC_GPIO_MODE_INPUT_ONLY);
        rtc_gpio_pullup_en((gpio_num_t)S2_BTN_PIN);
        rtc_gpio_pulldown_dis((gpio_num_t)S2_BTN_PIN);
        esp_sleep_enable_ext0_wakeup((gpio_num_t)S2_BTN_PIN, 0);
    }

    // Read TF / MicroSD card after boot and print summary
    void inspectTfCard() {
        enablePeripheralPower();
        _sdSpi.begin(S2_SD_SCK, S2_SD_MISO, S2_SD_MOSI, S2_SD_CS);

        Serial.println(F("--------------------------------------------------"));
        Serial.println(F("[TF-Card] Checking microSD slot..."));
        if (!SD.begin(S2_SD_CS, _sdSpi)) {
            Serial.println(F("[TF-Card] No TF card detected or mount failed."));
            Serial.println(F("--------------------------------------------------"));
            return;
        }

        uint8_t cardType = SD.cardType();
        if (cardType == CARD_NONE) {
            Serial.println(F("[TF-Card] No TF card attached."));
            SD.end();
            Serial.println(F("--------------------------------------------------"));
            return;
        }

        const char *typeStr = "UNKNOWN";
        if (cardType == CARD_MMC) typeStr = "MMC";
        else if (cardType == CARD_SD) typeStr = "SDSC";
        else if (cardType == CARD_SDHC) typeStr = "SDHC";

        uint64_t totalBytes = SD.totalBytes();
        uint64_t usedBytes = SD.usedBytes();
        uint64_t freeBytes = (totalBytes >= usedBytes) ? (totalBytes - usedBytes) : 0;

        uint32_t fileCount = 0;
        uint32_t dirCount = 0;
        countEntries(SD, "/", fileCount, dirCount, 0);

        Serial.printf("[TF-Card] Type: %s | Size: %.2f MB | Free: %.2f MB | Used: %.2f MB\n",
                      typeStr,
                      totalBytes / (1024.0 * 1024.0),
                      freeBytes / (1024.0 * 1024.0),
                      usedBytes / (1024.0 * 1024.0));
        Serial.printf("[TF-Card] Files: %lu | Directories: %lu\n",
                      (unsigned long)fileCount, (unsigned long)dirCount);
        Serial.println(F("--------------------------------------------------"));

        SD.end();
    }

private:
    void countEntries(fs::FS &fs, const char *path, uint32_t &files, uint32_t &dirs, uint8_t depth) {
        if (depth > 4) return; // Guard against deep recursion
        File root = fs.open(path);
        if (!root || !root.isDirectory()) return;

        File entry = root.openNextFile();
        while (entry) {
            if (entry.isDirectory()) {
                dirs++;
                String subPath = String(path);
                if (!subPath.endsWith("/")) subPath += "/";
                subPath += entry.name();
                countEntries(fs, subPath.c_str(), files, dirs, depth + 1);
            } else {
                files++;
            }
            entry.close();
            entry = root.openNextFile();
        }
        root.close();
    }
};

#endif // BOARD_LILYGO_T_DISPLAY_S2
