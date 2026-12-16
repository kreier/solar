# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.3.3] - 2026-12-17

### Fixed & Added
- **ESP32-S2 Battery Deep Sleep & Display Wake Fixes (`v1.3.3`)**:
  - **RTC `EXT0` Pull-Up & Touch Calibration Guard (`s2_display_sd.h`)**: Added `rtc_gpio_pullup_en(GPIO_NUM_0)` for `EXT0` Deep Sleep wake (fixing `10s display -> 1s sleep` false-wake loops), added a `touchRead()` settle delay + `>= 10000` baseline guard against post-OTA `0 (>1200)` calibrations, and increased touch margin to `+25%` to prevent USB-to-battery capacitance drift false wakes.
  - **Hardware VBAT USB Detection (`main.cpp`)**: Switched `isS2UsbPowered()` to check the onboard VBAT divider (`rtc_last_lipo_v > 4.30f`) when LiPo sensing is enabled (since `USBCDC::operator bool()` remains true after unplugging USB), so Mode 1/2 keeps the display **ON** while USB-powered and turns it **OFF** into `esp_deep_sleep_start(30)` within 30s of unplugging.
  - **300 ms Button Debounce**: Added a `300 ms` cooldown on `BOOT` / touch page advances and removed noisy 50 ms polling logs.
  - **NVS-Persisted 24h Energy (`reset_logger.h`, `main.cpp`)**: Stored the 144 × 10-minute energy slots (`eng24h`) in NVS Flash in `0.1 mWh` units and computed them from the 10-minute average power, preserving `Energy (24h)` across `RST`, OTA, and brownouts.
  - **NVS Clock Fallback Fix**: Added `+ getRtcUptimeSeconds()` to `getBestUtcEpoch()` when `!rtc_time_synced` so NVS-buffered samples advance monotonically even after an initial upload timeout.
- **Web Dashboard `v1.3.3`**: Bumped WebUI, Worker config, and firmware manifests (`docs/manifest*.json`) to `v1.3.3`.

## [1.3.2] - 2026-12-16

### Added & Fixed
- **Firmware `v1.3.2` (All Variants, ESP32-S2 Reliability & Persistence)**:
  - **NVS Flash Reset, Brownout & Survival Ring Buffers (`reset_logger.h`)**: Persists a 16-entry reset/brownout log (`rst_log`) and 48-entry measurement buffer (`surv_log`, ~8h of 10-minute intervals) in NVS Flash before Wi-Fi/upload so data survives `RST`, Deep Sleep, and brownouts. Automatically enters 10-minute Deep Sleep Survival Mode on `ESP_RST_BROWNOUT` until `VBAT >= 3.75 V` or `Solar >= 4.20 V`, with `last_known_epoch_s + uptime_s` clock fallback.
  - **Full NVS Backlog Drain**: Automatically drains all remaining NVS-buffered samples in compact `<= 4`-sample `batch_only` HTTPS POSTs while Wi-Fi is already connected (right after reset or reconnect).
  - **ESP32-S2 Mode 1 Stability & 8 MB QSPI PSRAM**: Enabled `-D BOARD_HAS_PSRAM` for `lilygo-t-display-s2`, moved Mode 1/2/3 rolling accumulators into `RTC_DATA_ATTR`, and replaced Light Sleep on ESP32-S2 with USB-aware active wait (`delay(50)` on USB) and `esp_deep_sleep_start(30)` on battery (with `ext0` `GPIO 0` + capacitive touch `GPIO 7` wakeup) to eliminate USB-OTG Light Sleep lockups.
  - **TLS POST Reliability**: Fixed `secClient.setTimeout(10)` (seconds), switched to `256`-byte chunked writes without blocking `flush()`, and trimmed per-POST metadata bloat.
  - **Diagnostics & Display**: Added 2-second TFT + Serial boot info screen (version, repo, PSRAM & Heap status), per-wake Mode 1 progress (`#X/20`, measurements, wake ms, seconds to upload), `BOOT`-button serial page printout, `RESETS` serial command, and per-upload `System Metrics` (`Heap`, `PSRAM`, `StackHWM`).
  - **Consistent Mode `0–3` Labels**: Aligned mode numbering and descriptions (`30s sample`, `Deep Sleep / USB-Active`) across firmware serial logs, Soft-AP portal, and Web UI.
- **Cloudflare Worker & Web Dashboard `v1.3.2`**:
  - Added `epoch_s` timestamp support and `batch_only` ingestion in `worker/src/db.ts` for exact NVS backlog recovery.
  - Updated WebUI & GitHub Pages (`docs/index.html`, manifests) to `v1.3.2` with aligned operational mode labels.

## [1.3.1] - 2026-12-15

### Fixed & Changed
- **Firmware `v1.3.1` (All Variants)**:
  - Fixed multi-packet HTTPS POST timeouts (`HTTP 0`) on ESP32-S2 by sending HTTP headers followed by `<= 512`-byte body chunks with `flush()`, removing duplicate `fullReq` heap allocation, and extending response wait timeout to `8000 ms` (normal `HTTP 200` uploads still exit immediately).
  - Fixed `OtaManager::checkForUpdate()` to free its `WiFiClientSecure` and `JsonDocument` before `performUpdate()` opens the download TLS connection, preventing `-1 connection refused` on no-PSRAM ESP32-S2.
  - Kept Mode 3 (`Monitor`) awake with USB CDC / Serial active (`waitLightSleepOrMonitor(30)`) instead of entering light sleep, and added verbose INA3221 CH1–CH3, raw ADC, heap, RTC buffer, and time-sync diagnostics.
  - Populated `readings.solar_v` / `readings.solar_mv` from INA3221 CH1 whenever INA3221 is present, even when the Solar ADC pin is deselected.
- **Web Dashboard `v1.3.1`**:
  - Updated Continuous Telemetry Timeline (`14 Days` and `1 Month`) to show horizontal day-only labels centered near `11:59 AM` instead of tilted timestamps.
  - Updated Uplink Latency Distribution (`14 Days`) to show horizontal day-only labels at `12:00` instead of tilted date+time labels.

## [1.3.0] - 2026-12-15

### Added & Changed
- **2-Minute Daytime Solar Collection (`06:00–18:00`)**:
  - Mode 0 (Low Power) wakes from Deep Sleep every 2 minutes during `06:00–18:00` to record solar voltage/power into RTC memory (and full telemetry every 10 minutes), uploading hourly; sleeps 10 minutes overnight.
  - Modes 1, 2, and 3 sample every 30 seconds, averaging 4 samples (2 minutes) for daytime solar telemetry and 20 samples (10 minutes) for full telemetry.
  - Worker `/api/data` returns `epoch_s` and `tz_offset_s` for zero-overhead local clock sync; `db.ts` handles `solar_only` batch records while preserving `lipo_mv` and `temp_c` continuity.
- **LilyGO T-Display ESP32-S2 v1.1 Support (`lilygo-t-display-s2`)**:
  - Added ST7789 135×240 display, microSD/TF-card boot inspection, onboard `VBAT` divider (`GPIO 9`), capacitive touch (`GPIO 7` + test pins) & `BOOT` (`GPIO 0`) wakeup/page cycling, and Soft-AP setup info screen.
  - Fixed ESP32-S2 TLS upload stalls (`WiFi.setSleep(false)` + single coalesced `secClient.write`) and URL-encoded `station_id` in OTA checks.
- **Web Dashboard `v1.3.0`**:
  - Added 24-hour min/max readouts to all 3 INA3221 channel boxes.
  - Added `14 Days` option to Continuous Telemetry Timeline and Uplink Latency Distribution (2 hours/bar), with mid-day day-only labels on the 1-week latency chart and horizontal 10:00 AM labels on the 1-week timeline.
  - Added **365-Day Telemetry Heatmap** (Solar Power / LiPo Battery / Temperature, Average / Maximum, auto-scaled min/max, "No data" / "Not yet" colors) and moved LiPo Battery Analytics below the timeline (expanded by default).
  - Updated 2.4 GHz RF & BLE Monitor with `7D` / `14D` / `28D` range selector showing both Wi-Fi and BLE history together, auto-sized heatmap containers, and light-mode tooltip/theme fixes.
  - Added `ESP32-S2` and `v1.3.0` to the Web Serial / Dual-OTA flasher.
- **Documentation**: Added Operational Modes & Daily Power Consumption (`mAh/day`) table to `README.md`.

## [1.2.2-canary] - 2026-12-14

### Changed
- **50.65-Second Continuous INA3221 Hardware Averaging (`v1.2.2-canary`)**:
  - Configured INA3221 register `0x00` to `0x7FFF` (`AVG=1024`, `VBUSCT=8.244 ms`, `VSHCT=8.244 ms`, continuous shunt & bus on CH1–CH3) in `firmware/include/ina3221_reader.h`.
  - Removed the blocking 10-cycle software polling loop in `Ina3221Reader::read()`, so the INA3221 autonomously averages over a ~50.65-second window while the ESP32 sleeps between 60-second Light Sleep samples in modes 1, 2, and 3.

## [1.2.1-canary] - 2026-12-14

### Changed
- **10-Cycle Averaging for INA3221 Current & Power Measurements (`v1.2.1-canary`)**:
  - Updated `Ina3221Reader::read()` in `firmware/include/ina3221_reader.h` to wait for the INA3221 Conversion Ready Flag (`CVRF`, bit 0 of register `0x0F`) across `10` consecutive 3-channel conversion cycles (~6.6 ms each) and average bus voltage, shunt current, and power across all 10 cycles.

## [1.2.0] - 2026-12-11

### Added & Changed
- **Bidirectional (Negative) INA3221 Current Measurement (`v1.2.0-canary`)**:
  - Removed the `< 0.0f` current clamp in `firmware/include/ina3221_reader.h` and refactored channel reads into `Ina3221Reader::readChannel()`, preserving signed shunt current (`mA`) and signed power (`mW = V * mA`) across CH1 (Solar), CH2 (Battery), and CH3 (Load), while computing CH3 load resistance using `fabsf(ch3_load_ma)`.
- **INA3221 CH2 (Battery) & CH3 (Load) Curves (`Web v1.2.0`)**:
  - Added conditional INA3221 metric toggles (`CH1 Solar (mA)`, `CH2 Bat (V)`, `CH2 Bat (mA)`, `CH3 Load (V)`, `CH3 Load (mA)`) to the 3-Day Diurnal Overlay when INA3221 telemetry is present.
  - Added INA3221 CH1/CH2/CH3 voltage and current curves (with a dedicated auto-scaled `Current (mA)` axis supporting negative values) to the Continuous Telemetry Timeline when INA3221 telemetry is present.
  - Updated Web UI to `Web v1.2.0` and Canary Firmware target to `1.2.0-canary`.

## [1.1.13] - 2026-12-04

### Fixed & Enhanced
- **Wi-Fi Fast-Connect Stale Cache Recovery**:
  - Added a 6-second fast-connect timeout when using cached `rtc_channel` and `rtc_bssid` in `connectToWiFi()`.
  - If fast-connect fails (e.g., AP rebooted onto a different channel or BSSID), `rtc_channel` and `rtc_bssid` are cleared and the node immediately falls back to a full-channel scan, preventing permanent offline lockups.
- **48-Slot RTC Rotating Buffer for Failed Uploads**:
  - Replaced the fixed 6-slot `rtc_samples` array with a 48-slot (8 hours at 10-minute intervals) ring buffer in RTC Slow Memory (`rtc_samples`, `rtc_sample_head`, `rtc_sample_count`).
  - Unsent measurements (both Low Power and Active/Verbose/Monitor modes) are retained when Wi-Fi or HTTP upload fails, and cleared only after HTTP `200`/`201`.
- **64-Bit Uptime & Accurate Batch Timestamps**:
  - Updated `getRtcUptimeSeconds()` to `uint64_t` and included `uptime_s` in each `BufferedSample` so `worker/src/db.ts` reconstructs exact historical timestamps using `(payload.uptime_s - sample.uptime_s)` in a single `D1.batch()` call.
- **Web UI Live `last seen` & Version Bump**:
  - Added a live-updating `last seen: X min/h ago` indicator next to `telemetry points recorded` in both `worker/src/frontend.ts` and `docs/index.html`.
  - Bumped `STABLE_VERSION = "1.1.13"` and `CANARY_VERSION = "1.1.13-canary"`.

## [1.1.12] - 2026-11-23

### Fixed & Enhanced
- **Solar Voltage Deadband Filter & 0.284V Offset Resolution**:
  - Resolved artificial `0.284` V nighttime reading on station `PHUMY` caused by the ESP32 SAR ADC factory polynomial curve offset (~142 mV on `analogReadMilliVolts()`) when scaled by the 2:1 voltage divider (`solarFactor = 2.0`).
  - Reinstated deadband threshold filter (`readings.raw_pin_solar == 0 || readings.pin_solar_mv <= 145`) in `adc_reader.h`, ensuring nighttime solar readings cleanly resolve to `0.00` V.
- **Temperature Sensor Multisampling & Register Inversion Fix**:
  - Restored 100x multisampling on temperature ADC channel (previously reduced to 50x in v1.1.0), significantly reducing noise and variance in temperature readings.
  - Reinstated classic ESP32 SAR ADC register initialization (`WRITE_PERI_REG(SENS_SAR_READ_CTRL2_REG, ...)` and `SET_PERI_REG_MASK(SENS_SAR_READ_CTRL2_REG, SENS_SAR2_DATA_INV)`) which prevents ADC inversion and data corruption following light/deep sleep cycles.
  - Retained factory-calibrated `analogReadMilliVolts(pinTemp)` scaling (`temp_c = pin_temp_mv * 0.1f` for 10 mV/°C analog sensors).
- **LiPo Battery Voltage Derivation & Database Cleanup**:
  - Documented LiPo derivation: sampled on GPIO 35 across a 10kΩ : 10kΩ voltage divider (2:1 ratio) with 100x multisampled `analogReadMilliVolts()`, multiplied by `lipoFactor` (2.0) to get battery millivolts, divided by 1000 for Volts.
  - Cleaned up historical D1 telemetry data for station `PHUMY` on November 21st between 11:32 and 13:41 (UTC 05:45 to 06:57), replacing 11 glitched `0.00` V LiPo readings with the surrounding midday average of `4209` mV (`4.209` V).
- **Configurable Ohmic Load & Solar Power Derivation**:
  - Added support for stations lacking an INA3221 current sensor (such as PHUMY with two 24Ω series resistors = 48Ω) to derive solar power via Ohm's Law ($P = V^2 / R$).
  - Preset default to 48.0Ω in `app_config.h` and NVS key `load_r`.
  - Added `static_load_ohm REAL DEFAULT 48.0` column in Cloudflare D1 `stations` table (`migrations/0005_static_load_and_uptime.sql`).
  - Added "Solar Ohmic Load (Ω)" setting to web dashboard Settings modal (`frontend.ts`, `docs/index.html`, `docs/404.html`) and backend API.
  - Stations automatically receive and persist updated ohmic load values during daily OTA checks.
- **Hardware RTC Actual Station Uptime Tracking**:
  - Implemented actual uptime tracking surviving deep sleep using `esp_rtc_get_time_us()` (which accesses the hardware 48-bit RTC slow counter across sleep cycles).
  - Added `uptime_s` field to station telemetry uploads (`api_client.h`), D1 database tables (`stations` and `measurements`), and worker ingestion layer.
  - Updated web dashboard header to display actual node uptime directly from transmitted station telemetry.
- **Unified Release v1.1.12 & Canary v1.1.12-canary**:
  - Bumped Cloudflare Worker environment `STABLE_VERSION = "1.1.12"` and `CANARY_VERSION = "1.1.12-canary"`.
  - Built, verified, and merged release binaries for ESP32, ESP32-S3, ESP32-C5, and ESP32-C6 in `docs/firmware/`.
  - Generated and published dual-mode installer manifests (`manifest-v1.1.12.json`, `manifest-v1.1.12-update.json`, `manifest-v1.1.12-canary.json`, `manifest-v1.1.12-canary-update.json`) and updated default manifests.

## [1.1.11-canary] - 2026-11-22

### Added & Enhanced
- **Firmware Serial Wi-Fi Congestion Visualizer (`1.1.11-canary`)**:
  - Implemented an ASCII/text bar graph rendered directly to the Serial console after each RF channel sweep (channels 1–13).
  - Visually scales congestion bars (`max_bar_width = 24`) relative to peak airtime across all channels, displays exact measured packet rates (`pkts/s`), and flags the most congested channel with `*`.
  - Upgraded build environments (`esp32dev`, `esp32s3`, `esp32c5`) to firmware version `1.1.11-canary`.
  - Generated and published dual-mode installer manifests (`manifest-v1.1.11-canary.json` and `manifest-v1.1.11-canary-update.json`) and compiled binaries (`esp32`, `esp32s3`, `esp32c5`).
- **RF Spectrum & Diurnal Heatmap Dual Timeline Alignment (`Web v1.1.11`)**:
  - **Upper Spectrum Analyzer (Past 24 Hours Rolling Window)**: The 13 Wi-Fi channels and BLE density grid (Group 0) now represents a continuous rolling 48-timeslot window for the past 24 hours, ending with the current 30-minute block on the far right (column 47). This completely eliminates artificial blank/future columns after midnight.
  - **Lower Diurnal Heatmaps (Calendar Day 0:00–24:00)**: The 7-day Wi-Fi and 7-day BLE diurnal heatmaps retain a calendar-aligned 0:00 to 24:00 X-axis, with the current day at the bottom (rows 20 and 27) progressing left-to-right as the day unfolds.
  - **Dedicated Dual X-Axes**: Positioned distinct time tick labels below row 13 for the rolling 24-hour spectrum (with "Now" marked at column 47) and below row 27 for the 0:00–24:00 diurnal trend.
  - **Cleaned Visual Presentation**: Removed the vertical dashed "NOW" indicator line and badge from the canvas to avoid confusion between the rolling and diurnal coordinate spaces.
- **Worker Edge Updates**:
  - Bumped Cloudflare Worker environment `CANARY_VERSION` and default fallbacks to `1.1.11-canary`.
  - Synchronized server-side rendered dashboard in `worker/src/frontend.ts` with static mirror in `docs/index.html` and `docs/404.html`.

## [1.1.10] - 2026-11-22

### Added & Enhanced
- **RF & BLE Environmental Activity Monitor (`Web v1.1.10`)**:
  - **Peak vs. Average Dual-Mode Visualization**: Added an interactive switch (`Peak` | `Average`) in the section header, allowing operators to toggle between peak activity (highest single scan) and average activity (mean across 30-minute blocks) for each cell across Wi-Fi channels (1–13) and BLE density.
  - **Dynamic KPI & Legend Mode Sync**: Automatically updates KPI cards (Busiest Channel, Wi-Fi Activity, BLE Devices, Cleanest Channel) and the gradient legend to reflect peak or average metrics, with preferences saved in `localStorage`.
  - **Future Slot Distinction & "NOW" Timeline Indicator**: Rendered future/upcoming 30-minute time slots distinctly from zero-activity slots, added a vertical dashed "NOW" marker line on the canvas with a badge, and updated tooltips to show `⏳ Future / Pending time slot` for slots past the current hour.
  - **Channel 13 Off-by-One Array Fix**: Corrected channel indexing where 13-element Wi-Fi channel arrays resulted in channel 13 being empty and channels 1–12 being shifted.
  - **Latest RF Scan Time in Header**: Displayed the exact timestamp of the most recent RF telemetry packet directly in the subtitle, providing instant feedback that measurements are actively being captured.

## [1.1.9-canary] - 2026-11-21

### Added & Enhanced
- **Web UI & Serial Terminal Enhancements (`Web v1.1.9`)**:
  - **Normal Reset vs. Bootloader Separation**: Separated **🔄 Reset Device** (standard hardware reset keeping IO0 pulled HIGH to boot installed firmware) from **⚡ Bootloader** (ROM Download Mode asserting IO0 LOW while pulsing EN).
  - **Download Logs Feature**: Added **📥 Download Logs** button to export accumulated console logs into a timestamped `.txt` file (`solar-<chip>-serial-logs-<timestamp>.txt`).
  - **Enlarged Terminal Display**: Expanded live console height to 380px with vertical drag-resizing (`resize: vertical`) and clean line spacing.
  - **Live Slot & Version Detection**: Automatically updates the active boot partition badge and firmware version badge upon detecting boot logs (`Loaded app from partition at offset...` and `Solar Telemetry Monitor v...`).
  - **Case-Insensitive Station Lookups**: Updated backend D1 queries to use `COLLATE NOCASE` for station IDs.
- **Wi-Fi Channels 1–13 Scanning (Vietnam Regulatory Domain)**:
  - Enabled channel range 1..13 by setting ESP-IDF `wifi_country_t` with country code `"VN"`, `schan = 1`, `nchan = 13`, and `policy = WIFI_COUNTRY_POLICY_MANUAL`.
- **Static Ohmic Load Solar Power Derivation**:
  - Added support for stations without INA3221 (such as PHUMY with two 24Ω resistors in series = 48Ω): derived solar power via Ohm's law ($P = V^2 / R$).
  - Preset to 48.0Ω default with dynamic configuration supported via NVS key `load_r` and the Soft-AP setup portal.

## [1.1.8-canary] - 2026-11-21

### Fixed & Enhanced
- **Multi-Manifest Web Firmware Installer (`Web v1.1.8`)**:
  - Implemented standalone versioned manifests (`manifest-v<version>.json` and `manifest-v<version>-update.json`) across all supported releases (1.0.2, 1.1.4, 1.1.5, 1.1.6-canary, 1.1.7-canary, 1.1.8-canary).
  - Resolved GitHub Pages static hosting limitations where dynamic query parameters (`?version=...`) were ignored by static CDNs, ensuring that selecting any version on either Cloudflare Worker or GitHub Pages loads the exact corresponding manifest and binaries.
  - Dynamically binds `<esp-web-install-button>` properties on click to guarantee instant reactivity when toggling between Clean Install and Update mode or changing versions.
- **ESP32 Core Dump Partition Integration**:
  - Added dedicated 64KB `coredump` partition (`0x10000` at `0x3F0000`) to `partitions/min_spiffs.csv` alongside a 128KB SPIFFS partition (`0x20000` at `0x3D0000`) and dual 1.9MB application slots (`app0`/`app1`).
  - Completely eliminates ESP-IDF bootloader panic warning `E (472) esp_core_dump_flash: No core dump partition found!`.
- **Non-Destructive Update Integrity Verification**:
  - Configured update manifests to explicitly flash the primary bootloader (`0x1000` for ESP32, `0x0000` for ESP32-S3/C5), partition table (`0x8000`), and `boot_app0` (`0xE000`) alongside the application image (`0x10000`).
  - Completely protects NVS (`0x9000`–`0xDFFF`), eliminating `flash read err, 1000` and `invalid header 0xffffffff` bootloop errors without erasing device credentials or calibration.

## [1.1.7-canary] - 2026-11-21

### Added & Enhanced
- **INA3221 Channel 2 Telemetry & Solar Power Standard Metric**:
  - Sample and ingest INA3221 Channel 2 (Battery/Aux: bus voltage, shunt current, power) alongside Channel 1 (Solar) and Channel 3 (Load).
  - Promoted Solar Power (`power_mw`) to a primary standard telemetry metric across all nodes (submits `0.00` if node is not equipped with INA3221).
  - Added live preview of INA3221 Channel 2 on the Soft-AP setup web portal (`192.168.4.1`).
  - Added dedicated Solar Power metric card to the top overview grid in Web UI (`Web v1.1.7`).
  - Integrated Solar Power into the **3-Day Diurnal Overlay (0:00–24:00)** with interactive toggle (`Solar Power`) and dynamic Y-axis auto-scaling (`computePowerMax`).
  - Integrated Solar Power into the **Continuous Telemetry Timeline (Last 3 Days)** with a dedicated right Y-axis (`y2`) and teal curve.
- **LiPo Battery Autonomy & Voltage Trends Reimplementation**:
  - Restored `#battery-analytics-card` with robust visibility logic so it is never hidden whenever valid battery readings are present.
  - Formatted 1-day, 7-day, and 30-day runtime estimates as clear, prominent numbers (e.g., `14.2 Days`, `∞ Days (Float)`).
  - Collapsible battery voltage trend graph: collapsed by default with an interactive `📈 Show Trend Graph` toggle button.
  - Added selectable multi-range buttons for **1 Day, 7 Days, 30 Days, and 365 Days** (1 Year).
  - Configured dynamic Y-axis min/max scaling tightly framed around LiPo operating ranges (floored at 3.0V baseline) and rich tooltips displaying exact millivolts and volts (`3.921 V (3921 mV)`).
- **Web Firmware Installer & OTA Ingestion**:
  - Added `v1.1.7-canary` to Web Serial Flasher and manifest catalogs (`manifest-canary.json`, `manifest-canary-update.json`).
  - Updated Cloudflare Worker OTA routing to serve `1.1.7-canary` binaries to canary-enrolled nodes.

## [1.1.6-canary] - 2026-11-21

### Fixed & Added
- **Permanent Fix for ESP32-S3 USB Update (`invalid header 0xffffffff`)**:
  - Identified root cause in ESP Web Tools: when a device does not implement Improv Serial, `new_install_prompt_erase: false` caused ESP Web Tools to execute a silent full chip erase without prompting, erasing the second-stage bootloader at `0x0000` on ESP32-S3 and leaving unwritten flash (`0xFFFFFFFF`).
  - Switched update manifests (`manifest-update.json` and `manifest-canary-update.json`) to `new_install_prompt_erase: true` so users are prompted to keep their flash data intact.
  - Added chip-specific bootloaders (`bootloader-${chip}.bin`) and partition tables (`partitions-${chip}.bin`) to all update manifests:
    - ESP32: bootloader at `0x1000`, partitions at `0x8000`, otadata at `0xe000`, application at `0x10000`.
    - ESP32-S3: bootloader at `0x0000`, partitions at `0x8000`, otadata at `0xe000`, application at `0x10000`.
    - ESP32-C5/C6: bootloader at `0x0000`, partitions at `0x8000`, otadata at `0xe000`, application at `0x10000`.
  - NVS storage (`0x9000` to `0xdfff`) remains completely untouched by all update parts, preserving all Wi-Fi credentials, tokens, and station settings.
- **Soft-AP Verbose Serial Diagnostics on Client Connection**:
  - Added Wi-Fi event handler in `portal_manager.h` capturing `ARDUINO_EVENT_WIFI_AP_STACONNECTED` and `ARDUINO_EVENT_WIFI_AP_STADISCONNECTED`.
  - Serial console immediately logs connection banners with the connected device's MAC address, AID, and active station count.
  - Root HTTP handler (`/`) captures client IP and incoming `User-Agent` string, outputting the client computer/device operating system and browser details to the serial console.
- **Renamed Soft-AP SSID to "Solar Phy My Hung"**:
  - Configuration access point SSID updated to `Solar Phy My Hung` with default password `12345678`.
- **Show/Hide Password Toggle Buttons**:
  - Added interactive `👁️ Show` / `🔒 Hide` buttons in the Soft-AP setup portal for Primary Wi-Fi Password, Backup Wi-Fi Password, and Cloudflare `MASTER_PHRASE`.
- **Canary Channel Bump**:
  - Bumped edge canary release channel to `v1.1.6-canary` on Cloudflare Worker (`solar.kreier.workers.dev`) and web installers.

## [1.1.5] - 2026-11-21

### Added & Changed
- **Immediate Telemetry & Firmware Verification on Reset**:
  - Waking from a cold reset triggers an immediate Wi-Fi connect and telemetry upload cycle (`isInitialCycle`), sending live sensor data to Cloudflare D1 edge storage without waiting for the 10-minute accumulation period.
  - Station executes an immediate OTA update check during the post-reset cycle, installing new firmware (or canary builds if opted in) right after reboot.
- **Mode 3 (Monitor Mode) Continuous Diagnostic Telemetry**:
  - Mode 3 outputs sensor readings, voltages, and conversion benchmarks over serial every 1 minute in addition to Mode 2 (Verbose).
- **Web Serial Flasher Invalid Header Fix (Dual 4MB Partitions & ESP32-S3)**:
  - Added `boot_app0.bin` at offset `0xe000` (`57344`) to update manifests (`manifest-update.json` and `manifest-canary-update.json`).
  - When flashing updates via Web Serial, `otadata` is pointed directly to `app0` (`0x10000`) while preserving NVS configuration, eliminating the `invalid header 0xffffff` boot loop on ESP32-S3 and other dual-partition setups.
- **Dynamic Chart Auto-Scaling**:
  - 3-Day Diurnal Overlay chart auto-scales solar voltage dynamically (5V baseline for standard nodes, ~7–8V for higher-voltage stations like S3).
  - Enclosure temperature Y-axis auto-scales relative to measured data across the 3-day window rather than using a static 75°C upper ceiling.
  - Continuous Telemetry Timeline (Last 3 Days) dual Y-axes also auto-scale dynamically for both voltage and temperature.
- **Web UI Header Uptime & Telemetry Metrics**:
  - Added station uptime calculation (in days and hours) and telemetry points counter displayed under station name and location in the header.
  - Web Firmware Installer dialog header badge dynamically displays the selected release channel and board (`v1.1.5 Stable`, `v1.1.5 Canary`).
  - Added responsive display for all three INA3221 channels (CH1 Solar, CH2 Battery/Aux, CH3 Load).
  - Refined RF heatmap spacing with distance between 13 channels and BLE, lowered 7-day overview headings by one line, and streamlined row labels to clean weekday names (`Sun`, `Mon`, `Tue`...).
- **Documentation & Releases**:
  - Linked ADR 0006 in `README.md` and updated `AGENTS.md`.
  - Published GitHub releases for v1.1.3, v1.1.4, and v1.1.5.

## [1.1.4] - 2026-11-21

### Added & Changed
- **Stable Firmware Release v1.1.4**:
  - Promoted tested features from canary to official stable channel for all edge nodes (ESP32 DevKit, ESP32-S3, and ESP32-C5/C6).
  - Nodes running v1.0.2 automatically detect and download v1.1.4 on their scheduled OTA cadence.
- **ESP32-S3 16MB Flash & Dual 4MB OTA Partition Architecture**:
  - Fully configured 16MB flash size parameters in PlatformIO (`board_upload.flash_size = 16MB`, `board_upload.maximum_size = 16777216`).
  - Partition layout: 4MB active application partition (`app0`), 4MB OTA update partition (`app1`), ~7.8MB SPIFFS/LittleFS filesystem partition (`spiffs`), and 64KB coredump partition.
  - Generates 16MB bootloader headers (`flash_size: 16MB`), eliminating ROM bootloader address-wrap failures.
- **Administrator Authentication for Web Settings**:
  - Secure login view embedded in Station Settings modal requiring `ADMIN_USERNAME` and `ADMIN_PASSWORD`.
  - Secure signed HMAC session tokens issued via `POST /api/auth/login` and verified by `worker/src/auth.ts`.
  - Protected backend routes: `/api/station/settings`, `/api/station/canary`, `/api/station/prune`, and `/api/station` (DELETE) require valid admin bearer tokens.
  - Interactive "Log Out" functionality and session expiration handling.
- **Web Dashboard Release v1.1.4**:
  - Deployed to Cloudflare Edge Worker SSR (`solar.kreier.workers.dev`) and static mirror on GitHub Pages.
  - Updated Web Serial installer manifests and direct firmware download matrices to v1.1.4.

## [1.1.3] - 2026-11-20

### Added & Changed
- **Dynamic Station Configuration & Remote Mode Switching**:
  - Operating mode (`power_mode`: 0 = Low Power, 1 = Active, 2 = Verbose, 3 = Monitor) and LiPo telemetry toggle (`enable_lipo`) stored persistently in Cloudflare D1 (`stations` table).
  - Deployed nodes query `/api/ota` on their scheduled cadence (daily in Mode 0; hourly in Modes 1–3) and automatically adopt server-assigned operating modes and telemetry settings, updating NVS without requiring a firmware re-flash.
- **Station Settings & Data Management UI Modal**:
  - Accessible via "⚙️ Settings" button in the web interface.
  - Interactive editing of station location, operating mode (0..3), Canary release channel toggle, and LiPo telemetry toggle.
  - **Prune Telemetry Data**: Purges historical telemetry measurements older than 2, 7, 14, or 30 days for selected stations using D1 indexed timestamp filters.
  - **Danger Zone / Delete Station**: Securely deletes stations and all associated telemetry records (`DELETE /api/station`).
- **Dynamic LiPo UI Adaptation**:
  - When LiPo telemetry is deactivated (`enable_lipo === 0` or battery voltage 0/null), the LiPo Battery KPI card, Battery Autonomy card, and Diurnal Overlay LiPo toggle button are automatically hidden from the web interface.
- **Hardware & Soft-AP Setup Presets**:
  - ESP32-S3 I2C default pin presets configured to SDA: GPIO8 and SCL: GPIO9 in `app_config.h`.
  - LiPo battery voltage collection disabled by default (`DEFAULT_ENABLE_LIPO = false`).
  - Soft-AP configuration portal pre-fills existing NVS settings and removes the `required` constraint on `MASTER_PHRASE` when reconfiguring provisioned devices.
- **Releases**:
  - **Firmware v1.1.3-canary** compiled and merged for ESP32 DevKit, ESP32-S3, and ESP32-C5/C6.
  - **Website v1.1.3** deployed to Cloudflare Workers SSR (`solar.kreier.workers.dev`) and GitHub Pages mirror.

## [1.1.2] - 2026-11-20

### Fixed & Added
- **Eliminated 8-Second Socket Idle Lag**:
  - Replaced blocking `Stream::readString()` in `api_client.h` with header `Content-Length` parsing and exact byte reading.
  - Active telemetry cycle latency slashed from ~9,200 ms to ~1,100 ms (an 88% reduction in active radio time).
- **Four Structured Station Operational Modes**:
  1. **Low Power (`mode 0`)**: Deep sleep (~10–15 µA), 10-minute ADC/INA3221 sampling to RTC Slow Memory (with ULP coprocessor state machine support), 1-hour Wi-Fi burst uploading all 6 buffered samples, 24-hour daily OTA checks.
  2. **Active (`mode 1`)**: Light sleep, 1-minute sensor sampling into SRAM buffers, 10-minute arithmetic averaging with D1 upload, hourly OTA checks.
  3. **Verbose (`mode 2`)**: Light sleep with 1-min sample / 10-min upload schedule, featuring real-time diagnostic UART serial logging every minute.
  4. **Monitor (`mode 3`)**: Light sleep with 1-min sampling, 10-min upload, and promiscuous 802.11 RF sniffer across channels 1..13 (and dual-band 5 GHz on ESP32-C5) with 1.0s dwell time per channel + concurrent BLE device density estimation.
- **Collapsible RF Monitor Heatmap**:
  - Interactive HTML5 canvas heatmap tracking Wi-Fi channels 1–13 and Bluetooth Low Energy activity.
  - 4 Selectable Color Schemes: **Inferno**, **Viridis**, **Turbo / Rainbow**, and **Amber / Solar**.
  - Dual View Modes: **Today (30-Minute Slots)** displaying peak activity in 48 intervals, and **7-Day Trend** displaying daily maximums.
  - High-DPI crisp rendering, interactive hover tooltips, visual gradient legend, and summary KPI grid (Busiest Channel, Peak Wi-Fi Activity, Max BLE Devices, Cleanest Channel).
- **Edge Execution & Telemetry Roundtrip Benchmarks**:
  - Renamed benchmark section to "Edge Execution & Telemetry Roundtrip Benchmarks".
  - Timeframe aggregations:
    - 1 Day: 24 hourly submissions (Low Power) or 144 submissions (Active/Verbose/Monitor).
    - 1 Week: 168 hourly slots, selecting the peak worst value each hour.
    - 1 Month: 30 daily averages.
- **Architectural Reference**:
  - Authored [ADR 0006](docs/adr/0006-four-tier-station-power-and-monitoring-modes.md) detailing the four-tier power and monitoring framework.
- **Firmware & Cloudflare Worker Releases**:
  - Released **Firmware v1.1.2-canary** for ESP32, ESP32-S3, and ESP32-C5/C6.
  - Deployed **Website v1.1.2** to Cloudflare Worker edge SSR (`solar.kreier.workers.dev`) and static mirror (`docs/index.html` and `docs/404.html`).


## [1.1.1] - 2026-11-20

### Fixed & Added
- **TLS Handshake Fix with SNI**:
  - Resolved `[API] TLS handshake to 104.21.95.177 failed` by passing hostname (`secClient.connect(host.c_str(), port)`) instead of raw IP, ensuring Server Name Indication (SNI) is delivered to Cloudflare edge proxy.
- **8-Stage Execution Latency Breakdown Output to Serial**:
  - Serial terminal now prints a dedicated formatted banner with all 8 execution stages:
    1. Sensor Measure (ADC eFuse / INA3221)
    2. Wi-Fi Connect (SSID, Channel, RSSI)
    3. IP Acquisition (DHCP / Static IP)
    4. DNS Lookup (Domain resolution)
    5. TCP 3-Way Handshake (Port 443)
    6. TLS Handshake (mbedTLS with SNI)
    7. HTTP POST Payload Transmission
    8. Edge Server Execution & Response
    (Plus Total Upload Phase and Total Active Cycle duration).
- **30-Second Balanced Mode Cadence**:
  - Adjusted Light Sleep duration from 10 minutes (600s) to 30 seconds in Balanced mode, publishing telemetry and benchmarks every 30 seconds.
- **Multi-Microcontroller Automatic OTA Updates**:
  - Upgraded canary release channel to `v1.1.1-canary` on Cloudflare Worker.
  - Automatic chip detection in `/api/ota` ensuring ESP32-S3 devices download `firmware-esp32s3-v1.1.1-canary.bin`.
  - Added raw GitHub fallback in worker download proxy for instant binary availability upon push.
- **Website v1.1.1 Release**:
  - Bumped dashboard header and footer to `Web v1.1.1`.
  - Updated web installer flasher options and manifests for `v1.1.1 Canary`.
  - Upgraded timing records normalization to extract all 8 latency stages from telemetry payloads and D1 database columns.

## [1.1.0] - 2026-11-20

### Added
- **Website v1.1.0 Release**:
  - Station dropdown streamlined to display clean station names.
  - Clean KPI cards: stripped redundant sub-information from Solar Panel, LiPo Battery, Temperature, and Active Cycle Time cards.
  - Granular Latency Breakdown: Execution benchmarks chart and summary cards now display 8 granular stages: Sensor Measure, Wi-Fi Connect, IP DHCP, DNS Lookup, TCP Handshake, TLS Handshake, POST & Server, and Total Active Time.
  - LiPo battery autonomy calculation refined for real station datasets without NaN/stuck status.
  - Bumped application and footer version badges to `Web v1.1.0`.

- **Firmware v1.1.0-canary Updated Capabilities**:
  - **Internal Temperature Sensor**: Added support for ESP32-S3 internal temperature sensor (`temperatureRead()`), defaulting to internal on ESP32-S3.
  - **Modern eFuse ADC Calibration**: Switched from manual SAR ADC formulas to factory-calibrated `analogReadMilliVolts()` / `adc_cali_raw_to_voltage()`.
  - **Custom Sensor Pins & Calibration Factors**:
    - Selectable input pins for Temperature, Solar Voltage, and LiPo Voltage.
    - Selectable conversion factors: standard `x2.0` (for 1:1 voltage dividers), standard `x0.1` (for 10 mV/°C analog temp), or custom user-specified multipliers.
    - Individual toggles to temporarily disable solar and/or LiPo measurements.
  - **INA3221 Bus Voltage Integration**: When INA3221 is enabled, Solar panel voltage is read directly from INA3221 Channel 1 bus voltage.
  - **Static IP Configuration**: Added optional static IP, gateway, subnet mask, and DNS server settings.
  - **Soft-AP Connection Tester**: Added a "Test Connection" button and `/test-wifi` endpoint in the Soft-AP captive portal to test Wi-Fi network connectivity before rebooting.
  - **Wi-Fi Fast Reconnect**: Removed `WiFi.persistent(false)`, caching BSSID and RF channel in RTC memory and NVS for faster association.
  - **Granular Latency Benchmarking**: Detailed breakdown into DNS lookup, TCP 3-way handshake, TLS handshake (with `setInsecure()` skipping certificate chain verification), HTTP POST transmission, and Cloudflare Worker server execution. Printed to Serial output and reported in telemetry JSON.
  - **Reliable ESP32-S3 Double Reset Detection**: Implemented `RTC_NOINIT_ATTR` with NVS timestamp fallback to ensure double-press on EN/RST button reliably launches Soft-AP setup across `ESP_RST_POWERON` hardware resets.

## [1.1.0-canary] - 2026-11-20

### Added
- **Multi-Microcontroller Board Support**:
  - **ESP32 (Standard 4MB Flash)**: Partition scheme using `min_spiffs.csv` (1.9MB app0, 1.9MB app1, 192KB SPIFFS) to accommodate expanded telemetry features.
  - **ESP32-S3 (16MB Flash)**: New partition scheme `s3_16mb.csv` with dual 4MB OTA application partitions and ~8MB LittleFS storage space.
  - **ESP32-C5 (Dual-Band 2.4/5GHz Wi-Fi 6)**: Added support for next-gen RISC-V SoC with Wi-Fi 6 high-efficiency connectivity.
- **Selectable Power & Energy Modes**:
  - **Minimal Energy Consumption (Mode 0)**:
    - Microcontroller enters true Deep Sleep (`esp_deep_sleep_start()`), consuming ~10–15 µA.
    - Wakes up every 10 minutes, samples ADC and INA3221 sensors in ~15 ms, and records readings into RTC Slow Memory (`RTC_DATA_ATTR`).
    - Connects to Wi-Fi and uploads telemetry **only once an hour** (every 6th cycle) in a single compact batch.
    - Wi-Fi Fast-Connect: Caches BSSID and RF Channel in RTC memory to bypass full scan, achieving sub-second association.
    - Daily OTA check: Runs firmware check once per day (every 144 cycles).
  - **Balanced Mode (Mode 1)**:
    - Measures every 10 minutes and performs immediate telemetry upload with fast BSSID reconnect.
- **INA3221 Precision Power Monitor (I2C 0x40)**:
  - Channel 1: Solar Panel Bus Voltage, Shunt Current (mA), and calculated Power (mW).
  - Channel 3: Connected Load Bus Voltage, Shunt Current (mA), calculated Power (mW), and Load Resistance (Ω).
  - Configurable I2C pins (SDA, SCL), I2C address, and shunt resistor (Ω) in Soft-AP portal and NVS.
- **Dedicated Battery Analytics & Calculated Autonomy**:
  - Dedicated interactive card with timeframes: 1 Day, 7 Days, 30 Days, and 3 Months (90 Days).
  - Calculated 24-hour runtime estimate (detects diurnal solar recharge / self-sustaining status vs discharge rate to 3.3V cutoff).
  - Calculated 7-day trend estimate and 30-day long-term autonomy estimate.
- **Multi-Timeframe Execution Cycle Benchmark Selector**:
  - Added timeframe selector to Node Execution Latency & Cycle Benchmarks: **Recent (30 Cycles)**, **1 Day** (24h active wake history), **1 Week** (hourly averaged stage durations), and **1 Month** (daily averaged latency trends).
  - Automatically calculates and updates mean sensor measurement, Wi-Fi connect, IP DHCP, upload time, and duty cycle efficiency for the chosen timeframe.
- **Canary Release Channel**:
  - Canary versioning (`v1.1.0-canary`) with per-station toggle in Soft-AP setup portal, NVS, and Cloudflare D1 edge database.
  - Stations on the canary channel automatically receive canary OTA updates; stable stations remain on production releases.
- **Web Serial Multi-Board Flasher**:
  - Web flasher modal now provides dropdowns for Board (ESP32, ESP32-S3, ESP32-C5), Channel (v1.0.2 Stable vs v1.1.0 Canary), and Mode (Clean Install vs Update Only).

## [1.0.2] - 2026-11-18

### Added
- **Enclosure Temperature Visual Adjustment**:
  - Extended chart y-axis limits to 10–75°C with dynamic headroom scaling, preventing diurnal temperature clipping when nodes operate inside sun-heated transparent enclosures (reaching 55–65°C+).
  - Dynamic status badge on temperature card ("High (Sun Enclosure)" / "Warm (Sun)" / "Nominal").
- **Explicit Website & Firmware Version Indicators**:
  - Prominently displays Website / UI version (`Web v1.0.2`) in header badge and footer.
  - Displays Node Firmware version (`Node FW v...`) dynamically in station header and footer.
  - Telemetry payload and registration protocol transmit `firmware_version` to Cloudflare D1.
- **Soft-AP Connection Stability & Auto-Reboot**:
  - Automatically pauses configuration timeout while any client device is connected (`WiFi.softAPgetStationNum() > 0`), ensuring users are never disconnected while filling out configuration forms.
  - Automatically reboots ESP32 node 1 second after submitting configuration via the `/save` endpoint.
  - Password-protected Soft-AP Wi-Fi network (`12345678`), clearly printed to the serial interface at boot.
- **Daily Automatic OTA Firmware Check**:
  - Firmware executes an automatic check for newer releases once per day (every 144 cycles / 24 hours, plus on cycle #1).
  - Added serial command `OTA` to trigger an immediate Over-The-Air update check on demand.

## [1.0.1] - 2026-11-18

### Added
- **Double Reset Detection (Soft-AP Configuration)**:
  - Added double reset button detection within a 2-second window using RTC memory (`DoubleResetDetector`), allowing LOLIN32 boards lacking a dedicated boot button to trigger configuration mode.
  - Added Soft-AP setup portal on `192.168.4.1` with a 120-second countdown timer.
  - Interactive setup UI with live ADC readings for local temperature, solar panel voltage, and LiPo battery voltage.
  - Web form for configuring Station Name, Location, primary & backup Wi-Fi credentials, `MASTER_PHRASE`, worker URL, and hardware pins framework (`pin_temp`, `pin_solar`, `pin_lipo`).
- **Standard OTA & Core Dump Partition Table**:
  - Replaced `min_spiffs.csv` with standard ESP32 dual OTA partition layout (`partitions/default.csv`) containing an explicit `coredump` partition (`0x10000` / 64KB at `0x3F0000`).
  - Completely resolves `E (434) esp_core_dump_flash: No core dump partition found!`.
- **Cloudflare Account Migration & Verification**:
  - Bound and migrated `solar-db` to primary `kreier` Cloudflare account (`545c9b44c3df46e24d2ae837aebfa7b6`).
  - Deployed worker to `https://solar.kreier.workers.dev` and verified live D1 ingestion with `MASTER_PHRASE`.
  - Updated Web Serial installer manifests and pre-built binaries to v1.0.1.

## [1.0.0] - 2026-11-18

### Added
- **ESP32 Firmware**:
  - Implemented 100x multisampled analog sensing on Pin 32 (temperature), Pin 34 (solar voltage), Pin 35 (LiPo battery voltage).
  - Implemented empirical ADC non-linearity calibration formulas with zero-offset protection for nighttime readings.
  - Implemented 10-minute light sleep power management with clean Wi-Fi radio power-down.
  - Implemented execution cycle stage timing benchmark (startup, measure, Wi-Fi connection, DHCP IP acquisition, TLS upload, and HTTP 200 confirmation).
  - Implemented prior-cycle RTC benchmark handoff, including the previous cycle's full benchmark in the subsequent upload payload.
  - Implemented zero-trust station onboarding using `MASTER_PHRASE` bootstrap secret and automated token storage in NVS.
  - Prepared partition table (`min_spiffs.csv`) with dual 1.9MB OTA application partitions (`app0` / `app1`) and 192KB SPIFFS.
  - Prepared automated Over-The-Air (OTA) firmware upgrade mechanism via `OtaManager`.
  - Added dual PlatformIO and Arduino IDE project structure.
- **Cloudflare Worker & D1 Ingestion**:
  - Edge ingestion Worker at `https://solar.kreier.workers.dev`.
  - Cloudflare D1 SQL schema and migrations for `stations` and `measurements`.
  - Endpoints: `POST /api/register`, `POST /api/data`, `GET /api/ota`, `GET /api/stations`, `GET /api/history`.
  - Bearer token authentication and per-device isolation.
  - OTA update proxy with GitHub Releases and Cloudflare R2 streaming fallbacks.
- **Web UI & Dashboard**:
  - Multi-day overlay chart comparing 0:00 to 24:00 diurnal curves across the last 3 days for Solar Voltage, LiPo Battery Voltage, and Temperature.
  - Continuous 72-hour chronological telemetry timeline.
  - Interactive cycle latency breakdown charts and stage benchmark indicators.
  - In-browser Web Serial firmware installer powered by ESP Web Tools on both Cloudflare Worker and GitHub Pages.
  - Dual flashing modes: Full Firmware with device erase (`manifest.json` flashing bootloader, partitions, boot_app0, and app), and Update Only (`manifest-update.json` preserving NVS Wi-Fi credentials and device token).
  - Responsive dark-theme dashboard served via Worker SSR and static GitHub Pages mirror.
- **Repository & Agentic Architecture**:
  - `AGENTS.md` specifying AI agent operational guidance, architecture diagrams, and hardware protocols.
  - Architecture Decision Records (`docs/adr/0001` through `0005`) and ADR index.
  - GitHub Actions workflows for automated GitHub Pages deployment (`deploy-pages.yml`) and PlatformIO CI build verification (`build-firmware.yml`).
